/**
 * The patient list and the walk-in registration form (slice S1).
 *
 * `TODO(s0-reconcile)`: S0 adds a shared fetch wrapper that unwraps the
 * `{ error: { code, message, field } }` shape. Until it lands this page carries
 * its own so a duplicate `national_id` can be shown against the right input.
 * When the wrapper arrives, delete `request`/`ApiError` here and call it.
 *
 * `TODO(auth)`: `X-Acting-User` is the backend's stub principal. S0's
 * mock-user switcher replaces the constant below; the page reads it from Vite
 * env so the dev server and the E2E run can choose the staff member without a
 * code change.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd'
import type { TableProps } from 'antd'
import { useDeferredValue, useState } from 'react'

const { Title, Paragraph } = Typography

const ACTING_USER: string = import.meta.env.VITE_ACTING_USER ?? 'u-rec01'

interface Patient {
  id: string
  fullName: string
  phone: string
  nationalId: string | null
  status: string
  createdAt: string
}

interface ApiErrorBody {
  code: string
  message: string
  field?: string
}

class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly field: string | undefined

  constructor(status: number, body: ApiErrorBody) {
    super(body.message)
    this.name = 'ApiError'
    this.status = status
    this.code = body.code
    this.field = body.field
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Acting-User': ACTING_USER,
      ...init?.headers,
    },
  })

  const body: unknown = await response.json().catch(() => undefined)
  if (!response.ok) {
    const error = (body as { error?: ApiErrorBody } | undefined)?.error
    throw new ApiError(
      response.status,
      error ?? { code: 'INTERNAL', message: `Request failed (${String(response.status)})` },
    )
  }

  return body as T
}

interface RegisterValues {
  fullName: string
  phone: string
  nationalId?: string
}

function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

type FormField = keyof RegisterValues

/** The server's field names are the form names; anything else is a form-level error. */
function formField(field: string | undefined): FormField | undefined {
  return field === 'fullName' || field === 'phone' || field === 'nationalId' ? field : undefined
}

function errorText(error: unknown): string {
  if (isApiError(error)) {
    return error.field === undefined ? error.message : `${error.field}: ${error.message}`
  }
  return error instanceof Error ? error.message : 'Request failed'
}

export function PatientsPage() {
  const queryClient = useQueryClient()
  const [form] = Form.useForm<RegisterValues>()
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [registered, setRegistered] = useState<string | undefined>(undefined)
  const [formError, setFormError] = useState<string | undefined>(undefined)

  const patients = useQuery({
    queryKey: ['patients', deferredSearch],
    queryFn: () =>
      request<{ patients: Patient[] }>(
        `/api/clinic/patients?q=${encodeURIComponent(deferredSearch)}`,
      ),
  })

  const register = useMutation<Patient, ApiError, RegisterValues>({
    mutationFn: (values) =>
      request<Patient>('/api/clinic/patients', {
        method: 'POST',
        body: JSON.stringify(values),
      }),
    onSuccess: (patient) => {
      setRegistered(`${patient.fullName} — ${patient.phone}`)
      setFormError(undefined)
      form.resetFields()
      // Clear the filter so the new row is in the list the desk is looking at.
      setSearch('')
      void queryClient.invalidateQueries({ queryKey: ['patients'] })
    },
    onError: (error) => {
      const field = formField(error.field)
      if (field !== undefined) {
        // The contract's `field` is what makes the message land on the input
        // that caused it: duplicate national_id → nationalId → the CCCD box.
        setFormError(undefined)
        form.setFields([{ name: field, errors: [error.message] }])
        return
      }
      setFormError(errorText(error))
    },
  })

  const columns: TableProps<Patient>['columns'] = [
    { title: 'Full name', dataIndex: 'fullName', key: 'fullName' },
    { title: 'Phone', dataIndex: 'phone', key: 'phone' },
    {
      title: 'National ID',
      dataIndex: 'nationalId',
      key: 'nationalId',
      render: (value: string | null) => value ?? '—',
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (value: string) => <Tag color={value === 'Active' ? 'green' : 'default'}>{value}</Tag>,
    },
  ]

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Title level={2}>Patients</Title>
        <Paragraph>
          Search by name or phone before registering a walk-in, so one person is not created twice.
        </Paragraph>
      </div>

      <Card>
        <Title level={4} style={{ marginTop: 0 }}>
          Register a patient
        </Title>
        <Form<RegisterValues>
          form={form}
          layout="vertical"
          onFinish={(values) => {
            register.mutate(values)
          }}
          style={{ maxWidth: 720 }}
        >
          <Space size="middle" align="start" wrap>
            <Form.Item
              label="Full name"
              name="fullName"
              rules={[{ required: true, message: 'Enter the patient’s full name' }]}
              style={{ minWidth: 240 }}
            >
              <Input placeholder="Nguyễn Thị An" autoComplete="off" />
            </Form.Item>
            <Form.Item
              label="Phone"
              name="phone"
              rules={[{ required: true, message: 'Enter a phone number' }]}
              style={{ minWidth: 200 }}
            >
              <Input placeholder="0912 345 678" autoComplete="off" />
            </Form.Item>
            <Form.Item
              label="National ID"
              name="nationalId"
              rules={[{ pattern: /^\d{12}$/, message: 'National ID is exactly 12 digits' }]}
              style={{ minWidth: 220 }}
            >
              <Input placeholder="12 digits (optional)" autoComplete="off" />
            </Form.Item>
            <Form.Item label=" ">
              <Button type="primary" htmlType="submit" loading={register.isPending}>
                Register patient
              </Button>
            </Form.Item>
          </Space>
        </Form>
        {registered !== undefined && (
          <Alert type="success" showIcon message={`Registered ${registered}`} />
        )}
        {formError !== undefined && <Alert type="error" showIcon message={formError} />}
      </Card>

      <Card>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Input.Search
            allowClear
            placeholder="Search by name or phone"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
            }}
            style={{ maxWidth: 360 }}
          />
          {patients.isError && (
            <Alert type="error" showIcon message={errorText(patients.error)} />
          )}
          <Table<Patient>
            rowKey="id"
            columns={columns}
            dataSource={patients.data?.patients ?? []}
            loading={patients.isFetching}
            pagination={{ pageSize: 10, showSizeChanger: false }}
            locale={{ emptyText: 'No patient matches that name or phone' }}
          />
        </Space>
      </Card>
    </Space>
  )
}
