/**
 * The day sheet and the booking form (slice S2, TT01).
 *
 * Errors land on the field the API contract names: a chair clash is
 * `CHAIR_DOUBLE_BOOKED` against `time`, so it is shown under the time
 * picker; a departed doctor is `DOCTOR_NOT_BOOKABLE` against `doctorId`,
 * shown under the doctor select. Anything whose field this form does not
 * have becomes a form-level alert carrying the code.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  TimePicker,
  Typography,
} from 'antd'
import type { TableProps } from 'antd'
import dayjs from 'dayjs'
import type { Dayjs } from 'dayjs'
import { useState } from 'react'

import type { ApiError } from '../../shared/api/client'
import { usePeople } from '../../shared/desk/api'
import { applyFieldError, fieldIn } from '../../shared/forms/fieldErrors'
import { useT, type Translate, type Worded } from '../../shared/i18n/messages'
import { peopleApi } from '../people/api'
import {
  schedulingApi,
  type AppointmentChange,
  type BookedAppointment,
  type ChangeMode,
  type DaySheetEntry,
} from './api'
import { schedulingMessages } from './messages'

type SchedulingText = typeof schedulingMessages.en
type T = Translate<SchedulingText>

const { Title, Paragraph } = Typography

const releasesChair = (mode: ChangeMode, row: DaySheetEntry): boolean =>
  mode !== 'late-arrival' && row.chairId !== null

interface ChangeValues {
  // Distinct names from the booking form's fields: AntD derives DOM ids
  // from field names, and two same-named fields on one page collide.
  chDate?: Dayjs
  chTime?: Dayjs
  chChairId?: string
  chReason?: string
  chCapacityChecked?: boolean
  chCapacityCheckedBy?: string
}

/** API error `field` → modal field name. */
const CHANGE_FIELD_FOR: Record<string, keyof ChangeValues> = {
  date: 'chDate',
  time: 'chTime',
  chairId: 'chChairId',
  reason: 'chReason',
  capacityChecked: 'chCapacityChecked',
  capacityCheckedBy: 'chCapacityCheckedBy',
}

interface BookValues {
  personId: string
  doctorId: string
  chairId?: string
  assistantId?: string
  date: Dayjs
  time: Dayjs
  durationMinutes: number
  type: string
  notes?: string
}

const BOOK_FIELDS: ReadonlyArray<keyof BookValues> = [
  'personId',
  'doctorId',
  'chairId',
  'assistantId',
  'date',
  'time',
  'durationMinutes',
  'type',
  'notes',
]

function staffLabel(
  t: T,
  person: { fullName: string; employmentStatus: string; bookable: boolean },
): string {
  return person.bookable
    ? person.fullName
    : `${person.fullName} (${t.value('employment', person.employmentStatus)})`
}

function chairLabel(t: T, chair: { code: string; status: string; bookable: boolean }): string {
  return chair.bookable ? chair.code : `${chair.code} (${t.value('chair', chair.status)})`
}

export function AppointmentsPage() {
  const people = usePeople()
  const queryClient = useQueryClient()
  const t = useT(schedulingMessages)
  const [form] = Form.useForm<BookValues>()
  const [sheetDate, setSheetDate] = useState<string>(() => dayjs().format('YYYY-MM-DD'))
  const [bookedNotice, setBookedNotice] = useState<Worded<SchedulingText> | undefined>(undefined)
  const [formError, setFormError] = useState<string | undefined>(undefined)

  const patients = useQuery({
    queryKey: ['patients', 'booking-options'],
    queryFn: () => peopleApi.patients(''),
  })

  const options = useQuery({
    queryKey: ['scheduling-options'],
    queryFn: () => schedulingApi.options(),
  })

  const daySheet = useQuery({
    queryKey: ['day-sheet', sheetDate],
    queryFn: () => schedulingApi.daySheet(sheetDate),
  })

  const book = useMutation<BookedAppointment, ApiError, BookValues>({
    mutationFn: (values) =>
      schedulingApi.book({
        personId: values.personId,
        doctorId: values.doctorId,
        chairId: values.chairId ?? null,
        assistantId: values.assistantId ?? null,
        // Clinic-local wall time as picked; the API stores it as written.
        date: values.date.format('YYYY-MM-DD'),
        time: values.time.format('HH:mm'),
        durationMinutes: values.durationMinutes,
        type: values.type,
        notes: values.notes?.trim() ? values.notes.trim() : null,
      }),
    onSuccess: (appointment, values) => {
      setFormError(undefined)
      // The booking response carries ids, not labels; name the doctor and
      // chair from what was just submitted (via the options already loaded).
      const doctor = (options.data?.doctors ?? []).find((d) => d.id === values.doctorId)
      const chair = (options.data?.chairs ?? []).find((c) => c.id === values.chairId)
      const booked = {
        id: appointment.id,
        time: appointment.time,
        doctor: doctor?.fullName ?? values.doctorId,
      }
      setBookedNotice({
        text: (tr) =>
          chair === undefined
            ? tr('book.done', booked)
            : tr('book.doneInChair', { ...booked, chair: chair.code }),
      })
      form.resetFields()
      // Show the booked day, so the new row is on the sheet in front of us.
      setSheetDate(appointment.scheduledAt.slice(0, 10))
      void queryClient.invalidateQueries({ queryKey: ['day-sheet'] })
    },
    onError: (error) => {
      // Chair clash → `time` → the time picker; anything else is form-level.
      setFormError(applyFieldError(form, error, fieldIn(BOOK_FIELDS)) ? undefined : `${error.code}: ${error.message}`)
    },
  })

  // ---- S3: appointment changes -------------------------------------------
  const [changeForm] = Form.useForm<ChangeValues>()
  const [changeTarget, setChangeTarget] = useState<{ mode: ChangeMode; row: DaySheetEntry } | null>(null)
  const [changeError, setChangeError] = useState<string | undefined>(undefined)
  const [changeNotice, setChangeNotice] = useState<Worded<SchedulingText> | undefined>(undefined)
  const [historyId, setHistoryId] = useState<string | null>(null)

  const history = useQuery({
    queryKey: ['appointment-changes', historyId],
    queryFn: () => schedulingApi.changes(historyId as string),
    enabled: historyId !== null,
  })

  const openChange = (mode: ChangeMode, row: DaySheetEntry) => {
    setChangeError(undefined)
    setChangeTarget({ mode, row })
    changeForm.resetFields()
    changeForm.setFieldsValue({
      chDate: dayjs(row.scheduledAt.slice(0, 10)),
      chTime: dayjs(`2026-01-01T${row.time}`),
      chChairId: row.chairId ?? undefined,
      chCapacityChecked: false,
    })
  }

  const applyChange = useMutation<unknown, ApiError, ChangeValues>({
    mutationFn: (values) => {
      const row = (changeTarget as { row: DaySheetEntry }).row
      const expected = {
        expectedScheduledAt: row.scheduledAt,
        expectedChairId: row.chairId,
      }
      const reason = values.chReason?.trim() ? values.chReason.trim() : null
      const mode = (changeTarget as { mode: ChangeMode }).mode
      const body =
        mode === 'reschedule'
          ? { date: values.chDate?.format('YYYY-MM-DD'), time: values.chTime?.format('HH:mm'), chairId: values.chChairId ?? row.chairId, reason, ...expected }
          : mode === 'cancel'
            ? { reason: values.chReason, ...expected }
            : mode === 'late-arrival'
              ? {
                  date: values.chDate?.format('YYYY-MM-DD'), time: values.chTime?.format('HH:mm'),
                  capacityChecked: values.chCapacityChecked ?? false,
                  capacityCheckedBy: values.chCapacityCheckedBy ?? null, reason, ...expected,
                }
              : mode === 'chair-change'
                ? { chairId: values.chChairId, reason, ...expected }
                : { reason, ...expected }
      return schedulingApi.change(row.id, mode, body)
    },
    onSuccess: () => {
      const { mode, row } = changeTarget as { mode: ChangeMode; row: DaySheetEntry }
      const released = releasesChair(mode, row)
      setChangeNotice({
        text: (tr) => {
          const done = { change: tr(`mode.${mode}`), id: row.id }
          return released ? tr('change.doneReleased', done) : tr('change.done', done)
        },
      })
      setChangeTarget(null)
      setChangeError(undefined)
      void queryClient.invalidateQueries({ queryKey: ['day-sheet'] })
      void queryClient.invalidateQueries({ queryKey: ['appointment-changes'] })
    },
    onError: (error) => {
      const text = `${error.code}: ${error.message}`
      // Refusals without a modal field (e.g. APPOINTMENT_CHANGE_STALE) stay
      // visible in the open dialog with their code.
      setChangeError(applyFieldError(changeForm, error, (f) => CHANGE_FIELD_FOR[f], text) ? undefined : text)
    },
  })

  const columns: TableProps<DaySheetEntry>['columns'] = [
    { title: t('field.id'), dataIndex: 'id', key: 'id' },
    { title: t('field.time'), dataIndex: 'time', key: 'time' },
    { title: t('field.patient'), dataIndex: 'personName', key: 'personName' },
    { title: t('field.doctor'), dataIndex: 'doctorName', key: 'doctorName' },
    {
      title: t('field.chair'),
      dataIndex: 'chairCode',
      key: 'chairCode',
      render: (value: string | null) => value ?? t('sheet.unassigned'),
    },
    { title: t('field.durationShort'), dataIndex: 'durationMinutes', key: 'durationMinutes' },
    {
      title: t('field.type'),
      dataIndex: 'type',
      key: 'type',
      render: (value: string) => t.value('type', value),
    },
    {
      title: t('field.status'),
      dataIndex: 'status',
      key: 'status',
      render: (value: string) => (
        <Tag color={value === 'Scheduled' || value === 'Confirmed' ? 'green' : 'default'}>
          {t.value('status', value)}
        </Tag>
      ),
    },
    {
      title: t('field.actions'),
      key: 'actions',
      render: (_value: unknown, row: DaySheetEntry) => (
        <Space size="small" wrap>
          <Button size="small" onClick={() => openChange('reschedule', row)}>{t('mode.reschedule')}</Button>
          <Button size="small" onClick={() => openChange('cancel', row)}>{t('mode.cancel')}</Button>
          <Button size="small" onClick={() => openChange('late-arrival', row)}>{t('mode.late-arrival')}</Button>
          <Button size="small" onClick={() => openChange('chair-change', row)}>{t('mode.chair-change')}</Button>
          <Button size="small" onClick={() => openChange('no-show', row)}>{t('mode.no-show')}</Button>
          <Button size="small" onClick={() => setHistoryId(row.id)}>{t('action.history')}</Button>
        </Space>
      ),
    },
  ]

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Title level={2}>{t('title')}</Title>
        <Paragraph>{t('intro')}</Paragraph>
      </div>

      <Card>
        <Title level={4} style={{ marginTop: 0 }}>
          {t('book.title')}
        </Title>
        <Form<BookValues>
          form={form}
          layout="vertical"
          initialValues={{ durationMinutes: 30, type: 'Consultation' }}
          onFinish={(values) => {
            book.mutate(values)
          }}
          style={{ maxWidth: 900 }}
        >
          <Space size="middle" align="start" wrap>
            <Form.Item
              label={t('field.patient')}
              name="personId"
              rules={[{ required: true, message: t('rule.patient') }]}
              style={{ minWidth: 220 }}
            >
              <Select
                placeholder={t('placeholder.patient')}
                showSearch
                optionFilterProp="label"
                loading={patients.isFetching}
                options={(patients.data?.patients ?? []).map((patient) => ({
                  value: patient.id,
                  label: patient.fullName,
                }))}
              />
            </Form.Item>
            <Form.Item
              label={t('field.doctor')}
              name="doctorId"
              rules={[{ required: true, message: t('rule.doctor') }]}
              style={{ minWidth: 220 }}
            >
              <Select
                placeholder={t('placeholder.doctor')}
                showSearch
                optionFilterProp="label"
                loading={options.isFetching}
                options={(options.data?.doctors ?? []).map((doctor) => ({
                  value: doctor.id,
                  label: staffLabel(t, doctor),
                }))}
              />
            </Form.Item>
            <Form.Item label={t('field.chair')} name="chairId" style={{ minWidth: 200 }}>
              <Select
                placeholder={t('placeholder.chair')}
                allowClear
                showSearch
                optionFilterProp="label"
                loading={options.isFetching}
                options={(options.data?.chairs ?? []).map((chair) => ({
                  value: chair.id,
                  label: chairLabel(t, chair),
                }))}
              />
            </Form.Item>
            <Form.Item label={t('field.assistant')} name="assistantId" style={{ minWidth: 200 }}>
              <Select
                placeholder={t('placeholder.assistant')}
                allowClear
                showSearch
                optionFilterProp="label"
                loading={options.isFetching}
                options={(options.data?.assistants ?? []).map((assistant) => ({
                  value: assistant.id,
                  label: staffLabel(t, assistant),
                }))}
              />
            </Form.Item>
          </Space>
          <Space size="middle" align="start" wrap>
            <Form.Item
              label={t('field.date')}
              name="date"
              rules={[{ required: true, message: t('rule.date') }]}
              style={{ minWidth: 180 }}
            >
              <DatePicker format="YYYY-MM-DD" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              label={t('field.time')}
              name="time"
              rules={[{ required: true, message: t('rule.time') }]}
              style={{ minWidth: 140 }}
            >
              <TimePicker format="HH:mm" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              label={t('field.duration')}
              name="durationMinutes"
              rules={[{ required: true, message: t('rule.duration') }]}
              style={{ minWidth: 150 }}
            >
              <InputNumber min={1} max={1440} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item label={t('field.type')} name="type" style={{ minWidth: 170 }}>
              <Select
                options={(['Consultation', 'Procedure', 'Followup'] as const).map((type) => ({
                  value: type,
                  label: t(`type.${type}`),
                }))}
              />
            </Form.Item>
            <Form.Item label={t('field.notes')} name="notes" style={{ minWidth: 220 }}>
              <Input placeholder={t('placeholder.notes')} autoComplete="off" />
            </Form.Item>
            <Form.Item label=" ">
              <Button type="primary" htmlType="submit" loading={book.isPending}>
                {t('book.submit')}
              </Button>
            </Form.Item>
          </Space>
        </Form>
        {bookedNotice !== undefined && (
          <Alert type="success" showIcon message={bookedNotice.text(t)} />
        )}
        {formError !== undefined && <Alert type="error" showIcon message={formError} />}
      </Card>

      <Card>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Space size="middle" align="center" wrap>
            <Title level={4} style={{ margin: 0 }}>
              {t('sheet.title')}
            </Title>
            <DatePicker
              aria-label={t('sheet.date')}
              format="YYYY-MM-DD"
              value={dayjs(sheetDate)}
              onChange={(value) => {
                if (value !== null) setSheetDate(value.format('YYYY-MM-DD'))
              }}
            />
          </Space>
          {daySheet.isError && (
            <Alert type="error" showIcon message={daySheet.error.message} />
          )}
          <Table<DaySheetEntry>
            rowKey="id"
            columns={columns}
            dataSource={daySheet.data?.appointments ?? []}
            loading={daySheet.isFetching}
            pagination={{ pageSize: 20, showSizeChanger: false }}
            locale={{ emptyText: t('sheet.empty') }}
          />
        </Space>
      </Card>

      {changeNotice !== undefined && (
        <Alert type="success" showIcon message={changeNotice.text(t)} />
      )}

      <Modal
        title={
          changeTarget === null ? '' : `${t(`mode.${changeTarget.mode}`)} — ${changeTarget.row.id}`
        }
        open={changeTarget !== null}
        onCancel={() => setChangeTarget(null)}
        onOk={() => changeForm.submit()}
        confirmLoading={applyChange.isPending}
        okText={t('change.ok')}
      >
        <Form<ChangeValues>
          form={changeForm}
          layout="vertical"
          onFinish={(values) => applyChange.mutate(values)}
        >
          {(changeTarget?.mode === 'reschedule' || changeTarget?.mode === 'late-arrival') && (
            <Space size="middle" align="start" wrap>
              <Form.Item label={t('change.newDate')} name="chDate" rules={[{ required: true, message: t('change.ruleNewDate') }]}>
                <DatePicker format="YYYY-MM-DD" style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item label={t('change.newTime')} name="chTime" rules={[{ required: true, message: t('change.ruleNewTime') }]}>
                <TimePicker format="HH:mm" style={{ width: '100%' }} />
              </Form.Item>
            </Space>
          )}
          {(changeTarget?.mode === 'reschedule' || changeTarget?.mode === 'chair-change') && (
            <Form.Item label={t('field.chair')} name="chChairId" rules={[{ required: true, message: t('change.ruleChair') }]}>
              <Select
                placeholder={t('placeholder.chair')}
                showSearch
                optionFilterProp="label"
                loading={options.isFetching}
                options={(options.data?.chairs ?? []).map((chair) => ({
                  value: chair.id,
                  label: chairLabel(t, chair),
                }))}
              />
            </Form.Item>
          )}
          {changeTarget?.mode === 'late-arrival' && (
            <>
              <Form.Item label={t('change.capacityChecked')} name="chCapacityChecked" valuePropName="checked">
                <Checkbox>{t('change.capacityCheckbox')}</Checkbox>
              </Form.Item>
              <Form.Item label={t('change.checkedBy')} name="chCapacityCheckedBy">
                <Select
                  placeholder={t('change.checkedByPlaceholder')}
                  showSearch
                  optionFilterProp="label"
                  options={people.filter((p) => p.working).map((p) => ({ value: p.userId, label: p.name }))}
                />
              </Form.Item>
            </>
          )}
          <Form.Item
            label={t('change.reason')}
            name="chReason"
            rules={
              changeTarget?.mode === 'cancel'
                ? [{ required: true, message: t('change.ruleReason') }]
                : []
            }
          >
            <Input placeholder={t('change.reason')} autoComplete="off" />
          </Form.Item>
        </Form>
        {changeError !== undefined && (
          <Alert type="error" showIcon message={changeError} />
        )}
        <Paragraph>
          {changeTarget !== null && releasesChair(changeTarget.mode, changeTarget.row)
            ? t('change.releasesChair')
            : t('change.keepsChair')}
        </Paragraph>
      </Modal>

      <Drawer
        title={historyId === null ? t('history.title') : t('history.titleFor', { id: historyId })}
        open={historyId !== null}
        onClose={() => setHistoryId(null)}
        size="large"
      >
        {history.isError && (
          <Alert type="error" showIcon message={history.error.message} />
        )}
        <Table<AppointmentChange>
          rowKey="id"
          pagination={false}
          loading={history.isFetching}
          dataSource={history.data?.changes ?? []}
          locale={{ emptyText: t('history.empty') }}
          columns={[
            {
              title: t('history.type'),
              dataIndex: 'changeType',
              key: 'changeType',
              render: (v: string) => t.value('change', v),
            },
            {
              title: t('history.fromTo'),
              key: 'fromTo',
              render: (_v: unknown, c: AppointmentChange) => (
                <span>
                  {c.previousScheduledAt ?? '—'}
                  {c.previousChairCode ? ` / ${c.previousChairCode}` : ''}
                  {' → '}
                  {c.newScheduledAt ?? '—'}
                  {c.newChairCode ? ` / ${c.newChairCode}` : ''}
                  {c.chairReleased ? t('history.chairReleased') : ''}
                </span>
              ),
            },
            { title: t('history.reason'), dataIndex: 'reason', key: 'reason', render: (v: string | null) => v ?? '—' },
            {
              title: t('history.who'),
              key: 'who',
              render: (_v: unknown, c: AppointmentChange) => (
                <span>
                  {c.changedByName} · {c.changedAt}
                  {c.capacityCheckedByName
                    ? t('history.capacityBy', { name: c.capacityCheckedByName })
                    : ''}
                </span>
              ),
            },
          ]}
        />
      </Drawer>
    </Space>
  )
}
