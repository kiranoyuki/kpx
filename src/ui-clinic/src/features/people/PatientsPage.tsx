/**
 * The patient list and the walk-in registration form (slice S1).
 *
 * Calls go through the shared `apiFetch`, so the acting user is whoever the
 * mock-user switcher has chosen, as on every other page.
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

import type { ApiError } from '../../shared/api/client'
import { applyFieldError, errorText, fieldIn } from '../../shared/forms/fieldErrors'
import { peopleApi, type Patient, type RegisterPatientBody } from './api'

const { Title, Paragraph } = Typography

type RegisterValues = RegisterPatientBody

const REGISTER_FIELDS: ReadonlyArray<keyof RegisterValues> = ['fullName', 'phone', 'nationalId']

export function PatientsPage() {
  const queryClient = useQueryClient()
  const [form] = Form.useForm<RegisterValues>()
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [registered, setRegistered] = useState<string | undefined>(undefined)
  const [formError, setFormError] = useState<string | undefined>(undefined)

  const patients = useQuery({
    queryKey: ['patients', deferredSearch],
    queryFn: () => peopleApi.patients(deferredSearch),
  })

  const register = useMutation<Patient, ApiError, RegisterValues>({
    mutationFn: (values) => peopleApi.register(values),
    onSuccess: (patient) => {
      setRegistered(`${patient.fullName} — ${patient.phone}`)
      setFormError(undefined)
      form.resetFields()
      // Clear the filter so the new row is in the list the desk is looking at.
      setSearch('')
      void queryClient.invalidateQueries({ queryKey: ['patients'] })
    },
    onError: (error) => {
      // Duplicate national_id → `nationalId` → the CCCD box.
      setFormError(applyFieldError(form, error, fieldIn(REGISTER_FIELDS)) ? undefined : errorText(error))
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
