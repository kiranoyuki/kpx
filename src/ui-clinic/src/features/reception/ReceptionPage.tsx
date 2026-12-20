/**
 * The reception desk (slice S7, TT02): open a visit when a patient arrives,
 * and the queue board every open visit sits on, oldest arrival first.
 *
 * The board polls, so a visit opened at another desk appears without a
 * reload. Times on it are the clinic wall times the API worded; nothing here
 * converts a time (`conventions.md` §4). "Today" is the API's too.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Form, Input, Radio, Select, Space, Table, Tag, Typography } from 'antd'
import type { TableProps } from 'antd'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import type { ApiError } from '../../shared/api/client'
import { applyFieldError, errorText, fieldIn } from '../../shared/forms/fieldErrors'
import { Actor } from '../../shared/components/Actor'
import { useT, type Translate, type Worded } from '../../shared/i18n/messages'
import { peopleApi, type Patient, type RegisterPatientBody } from '../people/api'
import { schedulingApi } from '../scheduling/api'
import { receptionApi, VISIT_PATHS, type OpenedVisit, type QueueEntry, type QueueReadiness } from './api'
import { receptionMessages } from './messages'
import { StaffChangeDialogs, StaffChangeLine, type StaffChangeTarget } from './StaffChangeDialogs'
import { WaitDialogs, type WaitTarget } from './WaitDialogs'

type ReceptionText = typeof receptionMessages.en
type T = Translate<ReceptionText>

const { Title, Paragraph, Text } = Typography

/** A visit still waiting for the chair can be sent there (S8.3). */
const BEFORE_CHAIR = new Set(['Waiting', 'InConsult', 'ReadyForChair'])

/** How often the board asks again: a live board without a push channel. */
const QUEUE_POLL_MS = 10_000

interface OpenValues {
  arrival: 'Booked' | 'WalkIn'
  personId: string
  appointmentId?: string
  reason: string
  path?: string
  waitingArea?: string
  notes?: string
}

const OPEN_FIELDS: ReadonlyArray<keyof OpenValues> = [
  'personId', 'appointmentId', 'reason', 'path', 'waitingArea', 'notes',
]

const blankToNull = (value: string | undefined): string | null =>
  value === undefined || value.trim() === '' ? null : value.trim()

/**
 * The booked chair's check (S8.1), shown with the waits: a Blocked chair is a
 * wait the desk can explain — what, who, and when — though the assistant owns it.
 */
function ChairBadge({ t, readiness }: { t: T; readiness: QueueReadiness }) {
  const color = readiness.status === 'Ready' ? 'green' : readiness.status === 'Blocked' ? 'orange' : 'blue'
  return (
    <div>
      <Tag color={color}>{t('chair.badge', { status: t.value('readiness', readiness.status) })}</Tag>
      {readiness.status === 'Blocked' && (
        <>
          <br />
          <Text type="secondary">
            {readiness.blockerReason}
            {readiness.blockerOwner === null ? '' : ` · ${t('queue.blockingOwner', { owner: readiness.blockerOwner })}`}
            {readiness.expectedReady === null ? '' : ` · ${t('queue.blockingUntil', { time: readiness.expectedReady.time })}`}
          </Text>
        </>
      )}
    </div>
  )
}

function queueColumns(
  t: T,
  today: string | undefined,
  onWait: (target: WaitTarget) => void,
  onSend: (entry: QueueEntry) => void,
  staff: {
    onTarget: (target: StaffChangeTarget) => void
    onDone: (notice: Worded<ReceptionText>) => void
    onError: (text: string) => void
  },
): TableProps<QueueEntry>['columns'] {
  return [
    { title: t('queue.position'), dataIndex: 'position', key: 'position', width: 56 },
    {
      title: t('queue.arrived'),
      key: 'arrived',
      // A visit still open from an earlier day shows its date, so it stands out.
      render: (_v: unknown, e: QueueEntry) =>
        e.arrived.date === today ? e.arrived.time : `${e.arrived.date} ${e.arrived.time}`,
    },
    {
      title: t('queue.patient'),
      key: 'patient',
      render: (_v: unknown, e: QueueEntry) => (
        <Space direction="vertical" size={0}>
          <span>{e.patient} <Text type="secondary">{e.phone}</Text></span>
          <Actor>{t('queue.checkedInBy', { name: e.checkedInBy })}</Actor>
        </Space>
      ),
    },
    {
      title: t('queue.source'),
      key: 'source',
      render: (_v: unknown, e: QueueEntry) => (
        <span>
          <Tag color={e.source === 'Booked' ? 'blue' : 'purple'}>{t.value('source', e.source)}</Tag>
          {e.chair === null ? '' : e.chair}
        </span>
      ),
    },
    {
      title: t('queue.path'),
      dataIndex: 'path',
      key: 'path',
      render: (v: string | null) => (v === null ? '—' : t.value('path', v)),
    },
    { title: t('queue.waitingArea'), dataIndex: 'waitingArea', key: 'waitingArea', render: (v: string | null) => v ?? '—' },
    {
      title: t('queue.status'),
      dataIndex: 'status',
      key: 'status',
      render: (_v: unknown, e: QueueEntry) => (
        <span>
          <Tag>{t.value('status', e.status)}</Tag>
          {e.toChair !== null && (
            <Text type="secondary">
              {t('chair.sentTo', { to: e.toChair.to ?? t.value('role', e.toChair.toRole ?? ''), time: e.toChair.sent.time })}
            </Text>
          )}
        </span>
      ),
    },
    {
      title: t('queue.blocking'),
      key: 'blocking',
      // Every open wait, the blocker first-in-line; each can be cleared here.
      render: (_v: unknown, e: QueueEntry) =>
        e.waits.length === 0 && e.chairReadiness === null && e.staffChanges.length === 0 ? (
          t('queue.notBlocked')
        ) : (
          <Space direction="vertical" size={4}>
            {e.staffChanges.map((c) => (
              <StaffChangeLine
                key={c.id} t={t} entry={e} change={c}
                onDecline={staff.onTarget} onDone={staff.onDone} onError={staff.onError}
              />
            ))}
            {e.chairReadiness !== null && <ChairBadge t={t} readiness={e.chairReadiness} />}
            {e.waits.map((w) => (
              <div key={w.id}>
                <Tag color={w.blocksChair ? 'orange' : 'default'}>{t.value('wait', w.reason)}</Tag>
                <Button size="small" type="link" onClick={() => onWait({ kind: 'resolve', entry: e, wait: w })}>
                  {t('wait.resolve')}
                </Button>
                <br />
                <Text type="secondary">
                  {t('queue.blockingOwner', { owner: w.owner })}
                  {w.expectedReady === null ? '' : ` · ${t('queue.blockingUntil', { time: w.expectedReady.time })}`}
                  {w.blocksChair ? '' : ` · ${t('wait.notBlocking')}`}
                </Text>
                {w.detail !== null && (
                  <>
                    <br />
                    <Text type="secondary" italic>{w.detail}</Text>
                  </>
                )}
              </div>
            ))}
          </Space>
        ),
    },
    {
      title: t('queue.actions'),
      key: 'actions',
      render: (_v: unknown, e: QueueEntry) => (
        <Space direction="vertical" size={4}>
          {BEFORE_CHAIR.has(e.status) && e.toChair === null && (
            <Button size="small" type="primary" ghost onClick={() => onSend(e)}>
              {t('chair.send')}
            </Button>
          )}
          <Button size="small" onClick={() => onWait({ kind: 'add', entry: e })}>
            {t('wait.add')}
          </Button>
          <Button size="small" onClick={() => onWait({ kind: 'newIssue', entry: e })}>
            {t('issue.add')}
          </Button>
          <Button size="small" onClick={() => staff.onTarget({ kind: 'request', entry: e })}>
            {t('staff.open')}
          </Button>
          <Link to={`/collect/${encodeURIComponent(e.visitId)}`}>
            <Button size="small">{t('collect.open')}</Button>
          </Link>
          {e.status === 'Checkout' && (
            <Link to={`/checkout/${encodeURIComponent(e.visitId)}`}>
              <Button size="small" type="primary">{t('checkout.open')}</Button>
            </Link>
          )}
        </Space>
      ),
    },
  ]
}

export function ReceptionPage() {
  const queryClient = useQueryClient()
  const t = useT(receptionMessages)
  const [form] = Form.useForm<OpenValues>()
  const [registerForm] = Form.useForm<RegisterPatientBody>()
  const [notice, setNotice] = useState<Worded<ReceptionText> | undefined>(undefined)
  const [formError, setFormError] = useState<string | undefined>(undefined)
  const [registerError, setRegisterError] = useState<string | undefined>(undefined)
  const [waitTarget, setWaitTarget] = useState<WaitTarget | null>(null)
  const [boardNotice, setBoardNotice] = useState<Worded<ReceptionText> | undefined>(undefined)
  const [boardError, setBoardError] = useState<string | undefined>(undefined)
  const [staffTarget, setStaffTarget] = useState<StaffChangeTarget | null>(null)
  const boardDone = (done: Worded<ReceptionText>) => {
    setStaffTarget(null)
    setBoardError(undefined)
    setBoardNotice(done)
    void queryClient.invalidateQueries({ queryKey: ['visit-queue'] })
  }
  const arrival = Form.useWatch('arrival', form)
  const personId = Form.useWatch('personId', form)

  const board = useQuery({
    queryKey: ['visit-queue'],
    queryFn: () => receptionApi.queue(),
    refetchInterval: QUEUE_POLL_MS,
  })
  const today = board.data?.today

  const patients = useQuery({
    queryKey: ['patients', 'reception'],
    queryFn: () => peopleApi.patients(''),
  })

  const daySheet = useQuery({
    queryKey: ['day-sheet', today],
    queryFn: () => schedulingApi.daySheet(today as string),
    enabled: today !== undefined && arrival === 'Booked',
  })
  const appointments = (daySheet.data?.appointments ?? []).filter((a) => a.personId === personId)

  const openVisit = useMutation<OpenedVisit, ApiError, OpenValues>({
    mutationFn: (values) =>
      receptionApi.openVisit({
        personId: values.personId,
        appointmentId: values.arrival === 'Booked' ? (values.appointmentId ?? null) : null,
        reason: values.reason.trim(),
        path: values.path ?? null,
        waitingArea: blankToNull(values.waitingArea),
        notes: blankToNull(values.notes),
      }),
    onSuccess: async (visit) => {
      setFormError(undefined)
      form.resetFields()
      const fresh = await queryClient.fetchQuery({ queryKey: ['visit-queue'], queryFn: () => receptionApi.queue() })
      const entry = fresh.queue.find((e) => e.visitId === visit.id)
      if (entry !== undefined) {
        setNotice({ text: (tr) => tr('open.done', { patient: entry.patient, position: entry.position }) })
      }
    },
    onError: (error) => {
      setNotice(undefined)
      setFormError(applyFieldError(form, error, fieldIn(OPEN_FIELDS), errorText(error)) ? undefined : errorText(error))
    },
  })

  // Reception hands the patient over; an assistant accepts on the Chairs page.
  const send = useMutation<unknown, ApiError, QueueEntry>({
    mutationFn: (entry) => receptionApi.sendToChair(entry.visitId, null),
    onSuccess: (_r, entry) => {
      setBoardError(undefined)
      setBoardNotice({ text: (tr) => tr('chair.sent', { patient: entry.patient }) })
      void queryClient.invalidateQueries({ queryKey: ['visit-queue'] })
    },
    onError: (error) => {
      setBoardNotice(undefined)
      setBoardError(errorText(error))
    },
  })

  const register = useMutation<Patient, ApiError, RegisterPatientBody>({
    mutationFn: (values) => peopleApi.register({ fullName: values.fullName, phone: values.phone }),
    onSuccess: async (patient) => {
      setRegisterError(undefined)
      registerForm.resetFields()
      await queryClient.invalidateQueries({ queryKey: ['patients'] })
      form.setFieldsValue({ personId: patient.id, arrival: 'WalkIn' })
      setNotice({ text: (tr) => tr('open.registered', { patient: patient.fullName }) })
    },
    onError: (error) => setRegisterError(errorText(error)),
  })

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Title level={2}>{t('title')}</Title>
        <Paragraph>{t('intro')}</Paragraph>
      </div>

      <Card>
        <Title level={4} style={{ marginTop: 0 }}>
          {t('open.title')}
        </Title>
        <Form<OpenValues>
          form={form}
          layout="vertical"
          initialValues={{ arrival: 'WalkIn' }}
          onFinish={(values) => openVisit.mutate(values)}
          style={{ maxWidth: 960 }}
        >
          <Space size="middle" align="start" wrap>
            <Form.Item label={t('field.arrival')} name="arrival">
              <Radio.Group
                optionType="button"
                options={[
                  { value: 'WalkIn', label: t('open.walkIn') },
                  { value: 'Booked', label: t('open.booked') },
                ]}
                onChange={() => form.setFieldValue('appointmentId', undefined)}
              />
            </Form.Item>
            <Form.Item
              label={t('field.patient')}
              name="personId"
              rules={[{ required: true, message: t('rule.patient') }]}
              style={{ minWidth: 280 }}
            >
              <Select
                placeholder={t('placeholder.patient')}
                showSearch
                optionFilterProp="label"
                loading={patients.isFetching}
                onChange={() => form.setFieldValue('appointmentId', undefined)}
                options={(patients.data?.patients ?? []).map((p) => ({
                  value: p.id,
                  label: `${p.fullName} · ${p.phone}`,
                }))}
              />
            </Form.Item>
            {arrival === 'Booked' && (
              <Form.Item
                label={t('field.appointment')}
                name="appointmentId"
                rules={[{ required: true, message: t('rule.appointment') }]}
                style={{ minWidth: 260 }}
              >
                <Select
                  loading={daySheet.isFetching}
                  notFoundContent={t('open.noAppointments')}
                  options={appointments.map((a) => ({
                    value: a.id,
                    label: `${a.time} · ${a.chairCode ?? '—'} · ${a.doctorName} · ${t.value('appt', a.status)}`,
                  }))}
                />
              </Form.Item>
            )}
          </Space>
          <Space size="middle" align="start" wrap>
            <Form.Item
              label={t('field.reason')}
              name="reason"
              rules={[{ required: true, whitespace: true, message: t('rule.reason') }]}
              style={{ minWidth: 320 }}
            >
              <Input autoComplete="off" />
            </Form.Item>
            <Form.Item label={t('field.path')} name="path" style={{ minWidth: 180 }}>
              <Select
                allowClear
                placeholder={t('placeholder.path')}
                options={VISIT_PATHS.map((p) => ({ value: p, label: t.value('path', p) }))}
              />
            </Form.Item>
            <Form.Item label={t('field.waitingArea')} name="waitingArea" style={{ minWidth: 180 }}>
              <Input placeholder={t('placeholder.waitingArea')} autoComplete="off" />
            </Form.Item>
            <Form.Item label={t('field.notes')} name="notes" style={{ minWidth: 220 }}>
              <Input autoComplete="off" />
            </Form.Item>
            <Form.Item label=" ">
              <Button type="primary" htmlType="submit" loading={openVisit.isPending}>
                {t('open.submit')}
              </Button>
            </Form.Item>
          </Space>
        </Form>

        <Paragraph type="secondary" style={{ marginBottom: 8 }}>
          {t('open.newPatient')}
        </Paragraph>
        <Form<RegisterPatientBody>
          form={registerForm}
          layout="inline"
          onFinish={(values) => register.mutate(values)}
        >
          <Form.Item name="fullName" rules={[{ required: true, whitespace: true, message: t('rule.fullName') }]}>
            <Input placeholder={t('field.fullName')} aria-label={t('field.fullName')} autoComplete="off" />
          </Form.Item>
          <Form.Item name="phone" rules={[{ required: true, whitespace: true, message: t('rule.phone') }]}>
            <Input placeholder={t('field.phone')} aria-label={t('field.phone')} autoComplete="off" />
          </Form.Item>
          <Form.Item>
            <Button htmlType="submit" loading={register.isPending}>
              {t('open.register')}
            </Button>
          </Form.Item>
        </Form>
        {registerError !== undefined && <Alert type="error" showIcon message={registerError} style={{ marginTop: 8 }} />}

        {notice !== undefined && <Alert type="success" showIcon message={notice.text(t)} style={{ marginTop: 16 }} />}
        {formError !== undefined && <Alert type="error" showIcon message={formError} style={{ marginTop: 16 }} />}
      </Card>

      <Card>
        <Title level={4} style={{ marginTop: 0 }}>
          {t('queue.title')}
        </Title>
        {board.isError && <Alert type="error" showIcon message={board.error.message} />}
        {boardError !== undefined && <Alert type="error" showIcon message={boardError} style={{ marginBottom: 16 }} />}
        {boardNotice !== undefined && (
          <Alert type="success" showIcon message={boardNotice.text(t)} style={{ marginBottom: 16 }} />
        )}
        <Table<QueueEntry>
          rowKey="visitId"
          columns={queueColumns(t, today, setWaitTarget, (e) => send.mutate(e), {
            onTarget: setStaffTarget,
            onDone: boardDone,
            onError: (text) => {
              setBoardNotice(undefined)
              setBoardError(text)
            },
          })}
          dataSource={board.data?.queue ?? []}
          loading={board.isLoading}
          pagination={false}
          locale={{ emptyText: t('queue.empty') }}
        />
      </Card>

      <StaffChangeDialogs t={t} target={staffTarget} onClose={() => setStaffTarget(null)} onDone={boardDone} />

      <WaitDialogs
        t={t}
        target={waitTarget}
        onClose={() => setWaitTarget(null)}
        onDone={(notice) => {
          setWaitTarget(null)
          setBoardError(undefined)
          setBoardNotice(notice)
          void queryClient.invalidateQueries({ queryKey: ['visit-queue'] })
        }}
      />
    </Space>
  )
}
