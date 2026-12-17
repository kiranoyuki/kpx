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
import { useT } from '../../shared/i18n/messages'
import { peopleApi, type Patient, type RegisterPatientBody } from './api'
import { peopleMessages } from './messages'

const { Title, Paragraph } = Typography

type RegisterValues = RegisterPatientBody

const REGISTER_FIELDS: ReadonlyArray<keyof RegisterValues> = ['fullName', 'phone', 'nationalId']

export function PatientsPage() {
  const queryClient = useQueryClient()
  const t = useT(peopleMessages)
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
    { title: t('field.fullName'), dataIndex: 'fullName', key: 'fullName' },
    { title: t('field.phone'), dataIndex: 'phone', key: 'phone' },
    {
      title: t('field.nationalId'),
      dataIndex: 'nationalId',
      key: 'nationalId',
      render: (value: string | null) => value ?? '—',
    },
    {
      title: t('field.status'),
      dataIndex: 'status',
      key: 'status',
      render: (value: string) => <Tag color={value === 'Active' ? 'green' : 'default'}>{t.value('status', value)}</Tag>,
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
          {t('register.title')}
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
              label={t('field.fullName')}
              name="fullName"
              rules={[{ required: true, message: t('rule.fullName') }]}
              style={{ minWidth: 240 }}
            >
              <Input placeholder="Nguyễn Thị An" autoComplete="off" />
            </Form.Item>
            <Form.Item
              label={t('field.phone')}
              name="phone"
              rules={[{ required: true, message: t('rule.phone') }]}
              style={{ minWidth: 200 }}
            >
              <Input placeholder="0912 345 678" autoComplete="off" />
            </Form.Item>
            <Form.Item
              label={t('field.nationalId')}
              name="nationalId"
              rules={[{ pattern: /^\d{12}$/, message: t('rule.nationalId') }]}
              style={{ minWidth: 220 }}
            >
              <Input placeholder={t('placeholder.nationalId')} autoComplete="off" />
            </Form.Item>
            <Form.Item label=" ">
              <Button type="primary" htmlType="submit" loading={register.isPending}>
                {t('register.submit')}
              </Button>
            </Form.Item>
          </Space>
        </Form>
        {registered !== undefined && (
          <Alert type="success" showIcon message={t('register.done', { patient: registered })} />
        )}
        {formError !== undefined && <Alert type="error" showIcon message={formError} />}
      </Card>

      <Card>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Input.Search
            allowClear
            placeholder={t('search.placeholder')}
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
            locale={{ emptyText: t('search.empty') }}
          />
        </Space>
      </Card>
    </Space>
  )
}
