/**
 * Attendance (slice S18). Everyone sees their own month; someone on an hourly
 * wage clocks in and out here. The manager and accountant also see the
 * timesheets: any hourly staff member's month, a shift logged from paper, and
 * a correction of an unpaid one. The API decides every rule; this page shows
 * its answer on the field it names.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Col, DatePicker, Form, Input, InputNumber, Modal, Row, Select, Space, Table, Tag, TimePicker, Typography } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { useState } from 'react'

import { useCanUse } from '../../shared/api/access'
import type { ApiError } from '../../shared/api/client'
import { applyFieldError, errorText, fieldIn } from '../../shared/forms/fieldErrors'
import { useT, type Worded } from '../../shared/i18n/messages'
import { attendanceApi, hours, type Shift } from './api'
import { attendanceMessages, type AttendanceText } from './messages'

const { Title, Paragraph, Text } = Typography
type Notice = Worded<AttendanceText> | undefined

export function AttendancePage() {
  const t = useT(attendanceMessages)
  const payroll = useCanUse('payroll')
  return (
    <>
      <Title level={2}>{t('title')}</Title>
      <MyAttendance />
      {payroll === true && <Timesheets />}
    </>
  )
}

function ShiftTable({ shifts, onCorrect }: { shifts: Shift[]; onCorrect?: (s: Shift) => void }) {
  const t = useT(attendanceMessages)
  return (
    <Table<Shift>
      rowKey="id"
      size="small"
      dataSource={shifts}
      pagination={false}
      locale={{ emptyText: t('empty') }}
      columns={[
        { title: t('col.date'), dataIndex: 'date' },
        { title: t('col.in'), dataIndex: 'clockIn' },
        { title: t('col.out'), render: (_, s) => s.clockOut ?? <Tag color="orange">{t('open')}</Tag> },
        { title: t('col.total'), render: (_, s) => (s.totalMinutes === null ? '—' : hours(s.totalMinutes)) },
        { title: t('col.notes'), render: (_, s) => <>{s.paid && <Tag color="green">{t('paid')}</Tag>}{s.notes}</> },
        ...(onCorrect === undefined ? [] : [{
          title: t('col.actions'),
          render: (_: unknown, s: Shift) => s.paid ? null : (
            <Button size="small" aria-label={t('correct.aria', { date: s.date, time: s.clockIn })} onClick={() => onCorrect(s)}>{t('correct.button')}</Button>
          ),
        }]),
      ]}
    />
  )
}

function MyAttendance() {
  const t = useT(attendanceMessages)
  const queryClient = useQueryClient()
  const [notice, setNotice] = useState<Notice>()
  const mine = useQuery({ queryKey: ['attendance', 'me'], queryFn: () => attendanceApi.mine() })
  const after = (n: Notice) => async () => {
    setNotice(n)
    await queryClient.invalidateQueries({ queryKey: ['attendance'] })
  }
  const clockIn = useMutation<Shift, ApiError>({
    mutationFn: attendanceApi.clockIn,
    onSuccess: (s) => after({ text: (tr) => tr('clockedIn', { time: s.clockIn }) })(),
  })
  const clockOut = useMutation<Shift, ApiError>({
    mutationFn: attendanceApi.clockOut,
    onSuccess: (s) => after({ text: (tr) => tr('clockedOut', { time: s.clockOut ?? '', hours: hours(s.totalMinutes ?? 0) }) })(),
  })
  const failed = clockIn.error ?? clockOut.error
  const data = mine.data

  return (
    <Card title={t('mine.title')} loading={mine.isLoading} style={{ marginBottom: 24 }}>
      {data !== undefined && !data.hourly && <Alert type="info" showIcon title={t('mine.monthly')} />}
      {data?.hourly === true && (
        <Space direction="vertical" style={{ width: '100%' }}>
          <Space size="large" wrap>
            <Text strong data-testid="clock-state">
              {data.open === null ? t('mine.closed') : t('mine.open', { date: data.open.date, time: data.open.clockIn })}
            </Text>
            {data.open === null
              ? <Button type="primary" loading={clockIn.isPending} onClick={() => { clockOut.reset(); clockIn.mutate() }}>{t('clockIn')}</Button>
              : <Button type="primary" danger loading={clockOut.isPending} onClick={() => { clockIn.reset(); clockOut.mutate() }}>{t('clockOut')}</Button>}
          </Space>
          {failed !== null && <Alert type="error" showIcon title={errorText(failed)} />}
          {notice !== undefined && failed === null && <Alert type="success" showIcon title={notice.text(t)} />}
          <ShiftTable shifts={data.shifts} />
          <Text type="secondary">{t('monthTotal', { hours: hours(data.totalMinutes) })}</Text>
        </Space>
      )}
    </Card>
  )
}

function Timesheets() {
  const t = useT(attendanceMessages)
  const [staffId, setStaffId] = useState<string | undefined>()
  const [month, setMonth] = useState<Dayjs>(dayjs())
  const [editing, setEditing] = useState<{ shift?: Shift } | undefined>()
  const [notice, setNotice] = useState<Notice>()
  const staff = useQuery({ queryKey: ['attendance', 'hourly-staff'], queryFn: attendanceApi.hourlyStaff })
  const chosen = staffId ?? staff.data?.staff[0]?.id
  const name = staff.data?.staff.find((s) => s.id === chosen)?.name ?? ''
  const sheet = useQuery({
    queryKey: ['attendance', chosen, month.format('YYYY-MM')],
    queryFn: () => attendanceApi.ofStaff(chosen ?? '', month.format('YYYY-MM')),
    enabled: chosen !== undefined,
  })

  return (
    <Card title={t('sheets.title')}>
      <Paragraph type="secondary">{t('sheets.intro')}</Paragraph>
      <Space wrap style={{ marginBottom: 16 }}>
        <Select aria-label={t('sheets.staff')} style={{ width: 240 }} value={chosen} onChange={setStaffId}
          options={(staff.data?.staff ?? []).map((s) => ({ value: s.id, label: s.name }))} />
        <DatePicker aria-label={t('month')} picker="month" format="YYYY-MM" value={month} allowClear={false} onChange={(d: Dayjs | null) => { if (d !== null) setMonth(d) }} />
        <Button type="primary" disabled={chosen === undefined} onClick={() => { setNotice(undefined); setEditing({}) }}>{t('log.button')}</Button>
      </Space>
      {notice !== undefined && <Alert type="success" showIcon closable title={notice.text(t)} onClose={() => setNotice(undefined)} style={{ marginBottom: 12 }} />}
      <ShiftTable shifts={sheet.data?.shifts ?? []} onCorrect={(shift) => { setNotice(undefined); setEditing({ shift }) }} />
      {sheet.data !== undefined && <Text type="secondary">{t('monthTotal', { hours: hours(sheet.data.totalMinutes) })}</Text>}
      {editing !== undefined && chosen !== undefined && (
        <ShiftModal staffId={chosen} name={name} shift={editing.shift} onClose={() => setEditing(undefined)} onDone={setNotice} />
      )}
    </Card>
  )
}

interface ShiftValues { date: Dayjs; clockIn: Dayjs; clockOut?: Dayjs; totalMinutes?: number | null; notes?: string; reason?: string }
const FIELDS = ['date', 'clockIn', 'clockOut', 'totalMinutes', 'notes', 'reason'] as const

/** Log a shift (no `shift`) or correct one. */
function ShiftModal({ staffId, name, shift, onClose, onDone }: { staffId: string; name: string; shift: Shift | undefined; onClose: () => void; onDone: (n: Notice) => void }) {
  const t = useT(attendanceMessages)
  const queryClient = useQueryClient()
  const [form] = Form.useForm<ShiftValues>()
  const save = useMutation<Shift, ApiError, ShiftValues>({
    mutationFn: (v) => {
      const times = {
        date: v.date.format('YYYY-MM-DD'), clockIn: v.clockIn.format('HH:mm'), clockOut: v.clockOut?.format('HH:mm') ?? '',
        ...(v.totalMinutes == null ? {} : { totalMinutes: v.totalMinutes }),
      }
      return shift === undefined
        ? attendanceApi.log({ ...times, staffId, ...(v.notes ? { notes: v.notes } : {}) })
        : attendanceApi.correct(shift.id, { ...times, reason: v.reason ?? '' })
    },
    onSuccess: async (s) => {
      onDone(shift === undefined
        ? { text: (tr) => tr('log.done', { date: s.date, from: s.clockIn, to: s.clockOut ?? '', name }) }
        : { text: (tr) => tr('correct.done', { date: s.date }) })
      onClose()
      await queryClient.invalidateQueries({ queryKey: ['attendance'] })
    },
    onError: (error) => applyFieldError(form, error, fieldIn(FIELDS)),
  })
  const required = [{ required: true, message: t('required') }]

  return (
    <Modal open title={shift === undefined ? t('log.title', { name }) : t('correct.title', { date: shift.date })}
      okText={t('save')} confirmLoading={save.isPending} onOk={() => form.submit()} onCancel={onClose} destroyOnHidden>
      <Form<ShiftValues> form={form} layout="vertical" onFinish={(v) => save.mutate(v)}
        initialValues={shift === undefined ? { date: dayjs() } : {
          date: dayjs(shift.date), clockIn: dayjs(`${shift.date}T${shift.clockIn}`),
          ...(shift.clockOut === null ? {} : { clockOut: dayjs(`${shift.date}T${shift.clockOut}`) }),
        }}>
        <Row gutter={12}>
          <Col span={10}><Form.Item label={t('field.date')} name="date" rules={required}><DatePicker aria-label={t('field.date')} format="YYYY-MM-DD" style={{ width: '100%' }} /></Form.Item></Col>
          <Col span={7}><Form.Item label={t('field.in')} name="clockIn" rules={required}><TimePicker aria-label={t('field.in')} format="HH:mm" style={{ width: '100%' }} /></Form.Item></Col>
          <Col span={7}><Form.Item label={t('field.out')} name="clockOut" rules={required}><TimePicker aria-label={t('field.out')} format="HH:mm" style={{ width: '100%' }} /></Form.Item></Col>
        </Row>
        <Form.Item label={t('field.total')} name="totalMinutes"><InputNumber aria-label={t('field.total')} min={1} style={{ width: 200 }} /></Form.Item>
        {shift === undefined
          ? <Form.Item label={t('field.notes')} name="notes"><Input aria-label={t('field.notes')} maxLength={500} /></Form.Item>
          : <Form.Item label={t('field.reason')} name="reason" rules={[{ required: true, whitespace: true, message: t('required') }]}><Input.TextArea aria-label={t('field.reason')} rows={2} maxLength={500} /></Form.Item>}
      </Form>
      {save.isError && fieldIn(FIELDS)(save.error.field ?? '') === undefined && <Alert type="error" showIcon title={errorText(save.error)} />}
    </Modal>
  )
}
