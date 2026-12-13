/**
 * Treatment plans (slice S4, TT04): a patient's plans, one plan's procedures,
 * and the forms that open a plan and propose a procedure into it.
 *
 * Status is never edited here: every change is a decision the API records,
 * and the buttons offered are the plan detail's `nextStatuses` — exactly what
 * rule 10 will accept. Refusals land on the field the API names.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd'
import type { TableProps } from 'antd'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { ApiError, apiFetch } from '../api/client'
import { planningApi, type PlanProcedure } from '../api/planning'

const { Title, Paragraph, Text } = Typography

const STATUS_COLOR: Record<string, string> = {
  Proposed: 'blue',
  Accepted: 'green',
  Declined: 'red',
  Scheduled: 'cyan',
  InProgress: 'gold',
  Completed: 'default',
  Skipped: 'default',
}

interface ProposeValues {
  serviceCategoryId: string
  materialOptionId?: string
  plannedSessions: number
  doctorNote?: string
}

interface PlanValues {
  title: string
  doctorId: string
  paymentMode: 'PerSession' | 'Upfront'
}

function applyFieldError<T>(
  form: ReturnType<typeof Form.useForm<T>>[0],
  fields: readonly string[],
  error: ApiError,
): boolean {
  if (error.field === undefined || !fields.includes(error.field)) return false
  form.setFields([{ name: error.field as never, errors: [error.message] }])
  return true
}

export function PlansPage() {
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const personId = params.get('person') ?? undefined
  const planId = params.get('plan') ?? undefined

  const [notice, setNotice] = useState<string | undefined>()
  const [pageError, setPageError] = useState<string | undefined>()
  const [proposeForm] = Form.useForm<ProposeValues>()
  const [planForm] = Form.useForm<PlanValues>()
  const chosenService = Form.useWatch('serviceCategoryId', proposeForm)

  const patients = useQuery({
    queryKey: ['patients', 'plan-options'],
    queryFn: () => apiFetch<{ patients: Array<{ id: string; fullName: string }> }>('/api/clinic/patients?q='),
  })
  const options = useQuery({ queryKey: ['planning-options'], queryFn: planningApi.options })
  const plans = useQuery({
    queryKey: ['plans', personId],
    queryFn: () => planningApi.plans(personId ?? ''),
    enabled: personId !== undefined,
  })
  const plan = useQuery({
    queryKey: ['plan', planId],
    queryFn: () => planningApi.plan(planId ?? ''),
    enabled: planId !== undefined,
  })

  const refreshPlan = () => queryClient.invalidateQueries({ queryKey: ['plan'] })

  const select = (next: { person?: string; plan?: string }) => {
    const search = new URLSearchParams()
    if (next.person !== undefined) search.set('person', next.person)
    if (next.plan !== undefined) search.set('plan', next.plan)
    setParams(search)
  }

  const createPlan = useMutation<{ id: string }, ApiError, PlanValues>({
    mutationFn: (values) => planningApi.createPlan({ personId: personId ?? '', ...values }),
    onSuccess: async (created) => {
      planForm.resetFields()
      setNotice(`Opened plan ${created.id} (Draft)`)
      await queryClient.invalidateQueries({ queryKey: ['plans'] })
      select({ person: personId, plan: created.id })
    },
    onError: (error) => {
      if (!applyFieldError(planForm, ['title', 'doctorId', 'paymentMode'], error)) {
        setPageError(`${error.code}: ${error.message}`)
      }
    },
  })

  const propose = useMutation<{ id: string }, ApiError, ProposeValues>({
    mutationFn: (values) =>
      planningApi.propose(planId ?? '', {
        serviceCategoryId: values.serviceCategoryId,
        materialOptionId: values.materialOptionId ?? null,
        plannedSessions: values.plannedSessions,
        doctorNote: values.doctorNote?.trim() ? values.doctorNote.trim() : null,
      }),
    onSuccess: async (created) => {
      proposeForm.resetFields()
      setPageError(undefined)
      setNotice(`Proposed ${created.id}`)
      await refreshPlan()
    },
    onError: (error) => {
      if (!applyFieldError(proposeForm, ['serviceCategoryId', 'materialOptionId', 'plannedSessions'], error)) {
        setPageError(`${error.code}: ${error.message}`)
      }
    },
  })

  const columns: TableProps<PlanProcedure>['columns'] = [
    { title: '#', dataIndex: 'sequence', key: 'sequence', width: 48 },
    {
      title: 'Procedure',
      key: 'procedure',
      render: (_, row) => (row.material === null ? row.service : `${row.service} — ${row.material}`),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (value: string) => <Tag color={STATUS_COLOR[value]}>{value}</Tag>,
    },
    { title: 'Sessions', dataIndex: 'plannedSessions', key: 'plannedSessions' },
    { title: 'Doctor note', dataIndex: 'doctorNote', key: 'doctorNote', ellipsis: true },
  ]

  const materials = (options.data?.materials ?? []).filter((m) => m.serviceCategoryId === chosenService)

  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Title level={2}>Treatment plans</Title>
        <Paragraph>
          Open the plan the doctor approved, record what the patient accepts, declines or defers, and
          read the desk quote: today&apos;s items, the total, what is due now and what falls to later
          installments.
        </Paragraph>
      </div>

      <Card>
        <Space size="large" align="start" wrap>
          <div>
            <Text strong>Patient</Text>
            <br />
            <Select
              aria-label="Patient"
              style={{ width: 260, marginTop: 4 }}
              placeholder="Choose a patient"
              showSearch
              optionFilterProp="label"
              value={personId}
              loading={patients.isFetching}
              options={(patients.data?.patients ?? []).map((p) => ({ value: p.id, label: p.fullName }))}
              onChange={(value: string) => select({ person: value })}
            />
          </div>
          {personId !== undefined && (
            <div>
              <Text strong>Plans</Text>
              <Space wrap style={{ display: 'flex', marginTop: 4 }}>
                {(plans.data?.plans ?? []).map((p) => (
                  <Button
                    key={p.id}
                    type={p.id === planId ? 'primary' : 'default'}
                    onClick={() => select({ person: personId, plan: p.id })}
                  >
                    {p.title} <Tag style={{ marginLeft: 8 }}>{p.status}</Tag>
                  </Button>
                ))}
                {plans.data?.plans.length === 0 && <Text type="secondary">No plans yet</Text>}
              </Space>
            </div>
          )}
        </Space>
        {personId !== undefined && (
          <Form<PlanValues>
            form={planForm}
            layout="inline"
            style={{ marginTop: 16 }}
            initialValues={{ paymentMode: 'PerSession' }}
            onFinish={(values) => createPlan.mutate(values)}
          >
            <Form.Item name="title" rules={[{ required: true, message: 'Name the plan' }]}>
              <Input placeholder="New plan title" aria-label="New plan title" style={{ width: 240 }} />
            </Form.Item>
            <Form.Item name="doctorId" rules={[{ required: true, message: 'Choose the lead doctor' }]}>
              <Select
                aria-label="Lead doctor"
                placeholder="Lead doctor"
                style={{ width: 200 }}
                options={(options.data?.doctors ?? []).map((d) => ({ value: d.id, label: d.fullName }))}
              />
            </Form.Item>
            <Form.Item name="paymentMode">
              <Select
                aria-label="Payment mode"
                style={{ width: 140 }}
                options={[
                  { value: 'PerSession', label: 'Per session' },
                  { value: 'Upfront', label: 'Upfront' },
                ]}
              />
            </Form.Item>
            <Button htmlType="submit" loading={createPlan.isPending}>
              Open plan
            </Button>
          </Form>
        )}
      </Card>

      {notice !== undefined && <Alert type="success" showIcon closable title={notice} onClose={() => setNotice(undefined)} />}
      {pageError !== undefined && <Alert type="error" showIcon closable title={pageError} onClose={() => setPageError(undefined)} />}

      {plan.data !== undefined && (
        <Card>
          <Space align="center" style={{ marginBottom: 12 }}>
            <Title level={4} style={{ margin: 0 }}>
              {plan.data.title}
            </Title>
            <Tag color={plan.data.status === 'Active' ? 'green' : 'orange'}>
              {plan.data.status === 'Active' ? 'Approved · Active' : plan.data.status}
            </Tag>
          </Space>
          <Descriptions size="small" column={4} style={{ marginBottom: 16 }}>
            <Descriptions.Item label="Plan">{plan.data.id}</Descriptions.Item>
            <Descriptions.Item label="Patient">{plan.data.patientName}</Descriptions.Item>
            <Descriptions.Item label="Lead doctor">{plan.data.doctorName}</Descriptions.Item>
            <Descriptions.Item label="Payment">{plan.data.paymentMode}</Descriptions.Item>
          </Descriptions>
          <Table<PlanProcedure>
            rowKey="id"
            size="small"
            columns={columns}
            dataSource={plan.data.procedures}
            pagination={false}
            locale={{ emptyText: 'No procedures proposed yet' }}
          />
          <Form<ProposeValues>
            form={proposeForm}
            layout="inline"
            style={{ marginTop: 16, rowGap: 8 }}
            initialValues={{ plannedSessions: 1 }}
            onFinish={(values) => propose.mutate(values)}
          >
            <Form.Item name="serviceCategoryId" rules={[{ required: true, message: 'Choose a service' }]}>
              <Select
                aria-label="Service"
                placeholder="Service"
                style={{ width: 220 }}
                showSearch
                optionFilterProp="label"
                options={(options.data?.services ?? []).map((s) => ({
                  value: s.id,
                  label: s.requiresMaterialChoice ? `${s.name} (material required)` : s.name,
                }))}
                onChange={() => proposeForm.setFieldValue('materialOptionId', undefined)}
              />
            </Form.Item>
            <Form.Item name="materialOptionId">
              <Select
                aria-label="Material"
                placeholder={materials.length === 0 ? 'No material' : 'Material'}
                style={{ width: 200 }}
                allowClear
                showSearch
                optionFilterProp="label"
                disabled={materials.length === 0}
                options={materials.map((m) => ({ value: m.id, label: m.name }))}
              />
            </Form.Item>
            <Form.Item name="plannedSessions" label="Sessions">
              <InputNumber min={1} max={60} aria-label="Planned sessions" />
            </Form.Item>
            <Form.Item name="doctorNote">
              <Input placeholder="Doctor note" aria-label="Doctor note" style={{ width: 220 }} />
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={propose.isPending}>
              Propose procedure
            </Button>
          </Form>
        </Card>
      )}
    </Space>
  )
}
