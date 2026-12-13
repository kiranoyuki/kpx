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

import { ApiError, apiFetch } from '../api/client'
import { SEED_STAFF } from '../api/actingUser'

const { Title, Paragraph } = Typography

interface Patient {
  id: string
  fullName: string
}

interface DaySheetEntry {
  id: string
  personId: string
  personName: string
  doctorId: string
  doctorName: string
  chairId: string | null
  chairCode: string | null
  scheduledAt: string
  time: string
  durationMinutes: number
  type: string
  status: string
}

interface SchedulingOptions {
  chairs: Array<{ id: string; code: string; status: string; bookable: boolean }>
  doctors: Array<{ id: string; fullName: string; employmentStatus: string; bookable: boolean }>
  assistants: Array<{ id: string; fullName: string; employmentStatus: string; bookable: boolean }>
}

interface BookedAppointment {
  id: string
  scheduledAt: string
  date: string
  time: string
}

interface AppointmentChange {
  id: string
  changeType: string
  previousScheduledAt: string | null
  newScheduledAt: string | null
  previousChairCode: string | null
  newChairCode: string | null
  reason: string | null
  chairReleased: boolean
  capacityChecked: boolean | null
  capacityCheckedByName: string | null
  changedByName: string
  changedAt: string
}

type ChangeMode = 'reschedule' | 'cancel' | 'late-arrival' | 'chair-change' | 'no-show'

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

type FormField =
  | 'personId'
  | 'doctorId'
  | 'chairId'
  | 'assistantId'
  | 'date'
  | 'time'
  | 'durationMinutes'
  | 'type'
  | 'notes'

const FORM_FIELDS: readonly FormField[] = [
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

function formField(field: string | undefined): FormField | undefined {
  return field !== undefined && (FORM_FIELDS as readonly string[]).includes(field)
    ? (field as FormField)
    : undefined
}

function staffLabel(person: { fullName: string; employmentStatus: string; bookable: boolean }): string {
  return person.bookable ? person.fullName : `${person.fullName} (${person.employmentStatus})`
}

export function AppointmentsPage() {
  const queryClient = useQueryClient()
  const [form] = Form.useForm<BookValues>()
  const [sheetDate, setSheetDate] = useState<string>(() => dayjs().format('YYYY-MM-DD'))
  const [bookedNotice, setBookedNotice] = useState<string | undefined>(undefined)
  const [formError, setFormError] = useState<string | undefined>(undefined)

  const patients = useQuery({
    queryKey: ['patients', 'booking-options'],
    queryFn: () => apiFetch<{ patients: Patient[] }>('/api/clinic/patients?q='),
  })

  const options = useQuery({
    queryKey: ['scheduling-options'],
    queryFn: () => apiFetch<SchedulingOptions>('/api/clinic/scheduling-options'),
  })

  const daySheet = useQuery({
    queryKey: ['day-sheet', sheetDate],
    queryFn: () =>
      apiFetch<{ appointments: DaySheetEntry[] }>(
        `/api/clinic/day-sheet?date=${encodeURIComponent(sheetDate)}`,
      ),
  })

  const book = useMutation<BookedAppointment, ApiError, BookValues>({
    mutationFn: (values) =>
      apiFetch<BookedAppointment>('/api/clinic/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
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
      }),
    onSuccess: (appointment, values) => {
      setFormError(undefined)
      // The booking response carries ids, not labels; name the doctor and
      // chair from what was just submitted (via the options already loaded).
      const doctor = (options.data?.doctors ?? []).find((d) => d.id === values.doctorId)
      const chair = (options.data?.chairs ?? []).find((c) => c.id === values.chairId)
      setBookedNotice(
        `Booked ${appointment.id} — ${appointment.time} with ${doctor?.fullName ?? values.doctorId}` +
          (chair === undefined ? '' : ` in ${chair.code}`),
      )
      form.resetFields()
      // Show the booked day, so the new row is on the sheet in front of us.
      setSheetDate(appointment.scheduledAt.slice(0, 10))
      void queryClient.invalidateQueries({ queryKey: ['day-sheet'] })
    },
    onError: (error) => {
      const field = formField(error.field)
      if (field !== undefined) {
        // The contract's `field` is what makes the message land on the input
        // that caused it: chair clash → time → the time picker.
        setFormError(undefined)
        form.setFields([{ name: field, errors: [error.message] }])
        return
      }
      setFormError(`${error.code}: ${error.message}`)
    },
  })

  // ---- S3: appointment changes -------------------------------------------
  const [changeForm] = Form.useForm<ChangeValues>()
  const [changeTarget, setChangeTarget] = useState<{ mode: ChangeMode; row: DaySheetEntry } | null>(null)
  const [changeError, setChangeError] = useState<string | undefined>(undefined)
  const [changeNotice, setChangeNotice] = useState<string | undefined>(undefined)
  const [historyId, setHistoryId] = useState<string | null>(null)

  const history = useQuery({
    queryKey: ['appointment-changes', historyId],
    queryFn: () =>
      apiFetch<{ changes: AppointmentChange[] }>(
        `/api/clinic/appointments/${historyId as string}/changes`,
      ),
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
      const base = `/api/clinic/appointments/${row.id}`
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
      return apiFetch(`${base}/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    },
    onSuccess: () => {
      const { mode, row } = changeTarget as { mode: ChangeMode; row: DaySheetEntry }
      setChangeNotice(
        releasesChair(mode, row)
          ? `Recorded ${mode} for ${row.id} — old chair released; the day sheet shows the slot free.`
          : `Recorded ${mode} for ${row.id}.`,
      )
      setChangeTarget(null)
      setChangeError(undefined)
      void queryClient.invalidateQueries({ queryKey: ['day-sheet'] })
      void queryClient.invalidateQueries({ queryKey: ['appointment-changes'] })
    },
    onError: (error) => {
      const field = error.field === undefined ? undefined : CHANGE_FIELD_FOR[error.field]
      if (field !== undefined) {
        setChangeError(undefined)
        changeForm.setFields([{ name: field, errors: [`${error.code}: ${error.message}`] }])
        return
      }
      // Refusals without a modal field (e.g. APPOINTMENT_CHANGE_STALE) stay
      // visible in the open dialog with their code.
      setChangeError(`${error.code}: ${error.message}`)
    },
  })

  const columns: TableProps<DaySheetEntry>['columns'] = [
    { title: 'ID', dataIndex: 'id', key: 'id' },
    { title: 'Time', dataIndex: 'time', key: 'time' },
    { title: 'Patient', dataIndex: 'personName', key: 'personName' },
    { title: 'Doctor', dataIndex: 'doctorName', key: 'doctorName' },
    {
      title: 'Chair',
      dataIndex: 'chairCode',
      key: 'chairCode',
      render: (value: string | null) => value ?? '— unassigned —',
    },
    { title: 'Duration (min)', dataIndex: 'durationMinutes', key: 'durationMinutes' },
    { title: 'Type', dataIndex: 'type', key: 'type' },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (value: string) => (
        <Tag color={value === 'Scheduled' || value === 'Confirmed' ? 'green' : 'default'}>
          {value}
        </Tag>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_value: unknown, row: DaySheetEntry) => (
        <Space size="small" wrap>
          <Button size="small" onClick={() => openChange('reschedule', row)}>Reschedule</Button>
          <Button size="small" onClick={() => openChange('cancel', row)}>Cancel</Button>
          <Button size="small" onClick={() => openChange('late-arrival', row)}>Late arrival</Button>
          <Button size="small" onClick={() => openChange('chair-change', row)}>Change chair</Button>
          <Button size="small" onClick={() => openChange('no-show', row)}>No-show</Button>
          <Button size="small" onClick={() => setHistoryId(row.id)}>History</Button>
        </Space>
      ),
    },
  ]

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Title level={2}>Appointments</Title>
        <Paragraph>
          The day sheet for a date, and booking a consult into a free chair. A chair already
          booked at that time refuses with the clash shown on the time field.
        </Paragraph>
      </div>

      <Card>
        <Title level={4} style={{ marginTop: 0 }}>
          Book an appointment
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
              label="Patient"
              name="personId"
              rules={[{ required: true, message: 'Choose the patient' }]}
              style={{ minWidth: 220 }}
            >
              <Select
                placeholder="Choose a patient"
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
              label="Doctor"
              name="doctorId"
              rules={[{ required: true, message: 'Choose the doctor' }]}
              style={{ minWidth: 220 }}
            >
              <Select
                placeholder="Choose a doctor"
                showSearch
                optionFilterProp="label"
                loading={options.isFetching}
                options={(options.data?.doctors ?? []).map((doctor) => ({
                  value: doctor.id,
                  label: staffLabel(doctor),
                }))}
              />
            </Form.Item>
            <Form.Item label="Chair" name="chairId" style={{ minWidth: 200 }}>
              <Select
                placeholder="Choose a chair"
                allowClear
                showSearch
                optionFilterProp="label"
                loading={options.isFetching}
                options={(options.data?.chairs ?? []).map((chair) => ({
                  value: chair.id,
                  label: chair.bookable ? chair.code : `${chair.code} (${chair.status})`,
                }))}
              />
            </Form.Item>
            <Form.Item label="Assistant" name="assistantId" style={{ minWidth: 200 }}>
              <Select
                placeholder="Optional assistant"
                allowClear
                showSearch
                optionFilterProp="label"
                loading={options.isFetching}
                options={(options.data?.assistants ?? []).map((assistant) => ({
                  value: assistant.id,
                  label: staffLabel(assistant),
                }))}
              />
            </Form.Item>
          </Space>
          <Space size="middle" align="start" wrap>
            <Form.Item
              label="Date"
              name="date"
              rules={[{ required: true, message: 'Choose the date' }]}
              style={{ minWidth: 180 }}
            >
              <DatePicker format="YYYY-MM-DD" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              label="Time"
              name="time"
              rules={[{ required: true, message: 'Choose the time' }]}
              style={{ minWidth: 140 }}
            >
              <TimePicker format="HH:mm" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              label="Duration (minutes)"
              name="durationMinutes"
              rules={[{ required: true, message: 'Enter the duration' }]}
              style={{ minWidth: 150 }}
            >
              <InputNumber min={1} max={1440} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item label="Type" name="type" style={{ minWidth: 170 }}>
              <Select
                options={[
                  { value: 'Consultation', label: 'Consultation' },
                  { value: 'Procedure', label: 'Procedure' },
                  { value: 'Followup', label: 'Followup' },
                ]}
              />
            </Form.Item>
            <Form.Item label="Notes" name="notes" style={{ minWidth: 220 }}>
              <Input placeholder="Optional note" autoComplete="off" />
            </Form.Item>
            <Form.Item label=" ">
              <Button type="primary" htmlType="submit" loading={book.isPending}>
                Book appointment
              </Button>
            </Form.Item>
          </Space>
        </Form>
        {bookedNotice !== undefined && (
          <Alert type="success" showIcon message={bookedNotice} />
        )}
        {formError !== undefined && <Alert type="error" showIcon message={formError} />}
      </Card>

      <Card>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Space size="middle" align="center" wrap>
            <Title level={4} style={{ margin: 0 }}>
              Day sheet
            </Title>
            <DatePicker
              aria-label="Day sheet date"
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
            locale={{ emptyText: 'No appointments on this date' }}
          />
        </Space>
      </Card>

      {changeNotice !== undefined && (
        <Alert type="success" showIcon message={changeNotice} />
      )}

      <Modal
        title={
          changeTarget === null ? '' : `${changeTarget.mode} — ${changeTarget.row.id}`
        }
        open={changeTarget !== null}
        onCancel={() => setChangeTarget(null)}
        onOk={() => changeForm.submit()}
        confirmLoading={applyChange.isPending}
        okText="Record change"
      >
        <Form<ChangeValues>
          form={changeForm}
          layout="vertical"
          onFinish={(values) => applyChange.mutate(values)}
        >
          {(changeTarget?.mode === 'reschedule' || changeTarget?.mode === 'late-arrival') && (
            <Space size="middle" align="start" wrap>
              <Form.Item label="New date" name="chDate" rules={[{ required: true, message: 'Choose the new date' }]}>
                <DatePicker format="YYYY-MM-DD" style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item label="New time" name="chTime" rules={[{ required: true, message: 'Choose the new time' }]}>
                <TimePicker format="HH:mm" style={{ width: '100%' }} />
              </Form.Item>
            </Space>
          )}
          {(changeTarget?.mode === 'reschedule' || changeTarget?.mode === 'chair-change') && (
            <Form.Item label="Chair" name="chChairId" rules={[{ required: true, message: 'Choose the chair' }]}>
              <Select
                placeholder="Choose a chair"
                showSearch
                optionFilterProp="label"
                loading={options.isFetching}
                options={(options.data?.chairs ?? []).map((chair) => ({
                  value: chair.id,
                  label: chair.bookable ? chair.code : `${chair.code} (${chair.status})`,
                }))}
              />
            </Form.Item>
          )}
          {changeTarget?.mode === 'late-arrival' && (
            <>
              <Form.Item label="Capacity checked" name="chCapacityChecked" valuePropName="checked">
                <Checkbox>
                  Reception capacity checked before promising the new time
                </Checkbox>
              </Form.Item>
              <Form.Item label="Checked by" name="chCapacityCheckedBy">
                <Select
                  placeholder="Who checked capacity"
                  showSearch
                  optionFilterProp="label"
                  options={SEED_STAFF.map((user) => ({ value: user.id, label: user.name }))}
                />
              </Form.Item>
            </>
          )}
          <Form.Item
            label="Reason"
            name="chReason"
            rules={
              changeTarget?.mode === 'cancel'
                ? [{ required: true, message: 'A reason is required to cancel' }]
                : []
            }
          >
            <Input placeholder="Reason" autoComplete="off" />
          </Form.Item>
        </Form>
        {changeError !== undefined && (
          <Alert type="error" showIcon message={changeError} />
        )}
        <Paragraph>
          {changeTarget !== null && releasesChair(changeTarget.mode, changeTarget.row)
            ? 'The change is recorded as history and the old chair is released; the day sheet frees the old slot immediately.'
            : 'The change is recorded as history; the appointment keeps its chair.'}
        </Paragraph>
      </Modal>

      <Drawer
        title={`Change history${historyId === null ? '' : ` — ${historyId}`}`}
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
          locale={{ emptyText: 'No changes recorded yet' }}
          columns={[
            { title: 'Type', dataIndex: 'changeType', key: 'changeType' },
            {
              title: 'From → to',
              key: 'fromTo',
              render: (_v: unknown, c: AppointmentChange) => (
                <span>
                  {c.previousScheduledAt ?? '—'}
                  {c.previousChairCode ? ` / ${c.previousChairCode}` : ''}
                  {' → '}
                  {c.newScheduledAt ?? '—'}
                  {c.newChairCode ? ` / ${c.newChairCode}` : ''}
                  {c.chairReleased ? ' (chair released)' : ''}
                </span>
              ),
            },
            { title: 'Reason', dataIndex: 'reason', key: 'reason', render: (v: string | null) => v ?? '—' },
            {
              title: 'Who / when',
              key: 'who',
              render: (_v: unknown, c: AppointmentChange) => (
                <span>
                  {c.changedByName} · {c.changedAt}
                  {c.capacityCheckedByName
                    ? ` · capacity checked by ${c.capacityCheckedByName}`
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
