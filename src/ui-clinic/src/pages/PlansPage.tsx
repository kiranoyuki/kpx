/**
 * Treatment plans (slice S4, TT04): a patient's plans, one plan's procedures
 * with their decisions, the append-only decision trail, and the desk quote.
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
  Checkbox,
  Descriptions,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Timeline,
  Typography,
} from 'antd'
import type { TableProps } from 'antd'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { ApiError, apiFetch } from '../api/client'
import { planningApi, type PlanProcedure, type ProcedureStatus } from '../api/planning'
import { QuotePanel } from '../components/QuotePanel'

const { Title, Paragraph, Text } = Typography

/** The patient decisions the desk records. Scheduling and chair work are later slices. */
const DESK_ACTIONS: Partial<Record<ProcedureStatus, string>> = {
  Accepted: 'Accept',
  Declined: 'Decline',
  Proposed: 'Re-propose',
  Skipped: 'Skip',
}

const STATUS_COLOR: Record<string, string> = {
  Proposed: 'blue',
  Accepted: 'green',
  Declined: 'red',
  Scheduled: 'cyan',
  InProgress: 'gold',
  Completed: 'default',
  Skipped: 'default',
}

const clinicTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  dateStyle: 'short',
  timeStyle: 'short',
})

interface DecisionValues {
  reason?: string
  riskExplained?: boolean
  note?: string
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

  const [decision, setDecision] = useState<{ procedure: PlanProcedure; to: ProcedureStatus } | undefined>()
  const [trailOf, setTrailOf] = useState<PlanProcedure | undefined>()
  const [notice, setNotice] = useState<string | undefined>()
  const [pageError, setPageError] = useState<string | undefined>()
  const [decisionForm] = Form.useForm<DecisionValues>()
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
  const trail = useQuery({
    queryKey: ['trail', trailOf?.id],
    queryFn: () => planningApi.trail(trailOf?.id ?? ''),
    enabled: trailOf !== undefined,
  })

  const refreshPlan = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['plan'] }),
      queryClient.invalidateQueries({ queryKey: ['quote'] }),
      queryClient.invalidateQueries({ queryKey: ['trail'] }),
    ])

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

  const decide = useMutation<{ id: string; procedureStatus: ProcedureStatus }, ApiError, DecisionValues>({
    mutationFn: (values) => {
      if (decision === undefined) throw new Error('no decision open')
      return planningApi.decide(decision.procedure.id, {
        fromStatus: decision.procedure.status,
        toStatus: decision.to,
        reason: values.reason?.trim() ? values.reason.trim() : null,
        riskExplained: decision.to === 'Declined' ? (values.riskExplained ?? false) : null,
        note: values.note?.trim() ? values.note.trim() : null,
      })
    },
    onSuccess: async (recorded) => {
      setNotice(`${decision?.procedure.service ?? 'Procedure'} is now ${recorded.procedureStatus}`)
      setPageError(undefined)
      setDecision(undefined)
      decisionForm.resetFields()
      await refreshPlan()
    },
    onError: (error) => {
      applyFieldError(decisionForm, ['reason'], error)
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
    {
      title: 'Decisions',
      key: 'actions',
      render: (_, row) => (
        <Space wrap>
          {row.nextStatuses.flatMap((to) => {
            // Scheduled → Accepted is un-scheduling — the day sheet's job, not a
            // patient decision — so Accept is offered only on a proposal.
            const label = to === 'Accepted' && row.status !== 'Proposed' ? undefined : DESK_ACTIONS[to]
            return label === undefined
              ? []
              : [
                  <Button
                    key={to}
                    size="small"
                    danger={to === 'Declined'}
                    type={to === 'Accepted' ? 'primary' : 'default'}
                    aria-label={`${label} ${row.service}`}
                    onClick={() => {
                      decisionForm.resetFields()
                      setDecision({ procedure: row, to })
                    }}
                  >
                    {label}
                  </Button>,
                ]
          })}
          <Button size="small" type="link" aria-label={`Trail ${row.service}`} onClick={() => setTrailOf(row)}>
            Trail
          </Button>
        </Space>
      ),
    },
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

      {planId !== undefined && <QuotePanel key={planId} planId={planId} />}

      <Modal
        open={decision !== undefined}
        title={decision === undefined ? '' : `${DESK_ACTIONS[decision.to] ?? decision.to}: ${decision.procedure.service}`}
        okText="Record decision"
        confirmLoading={decide.isPending}
        onOk={() => decisionForm.submit()}
        onCancel={() => setDecision(undefined)}
        destroyOnHidden
      >
        <Paragraph type="secondary">
          {decision?.procedure.status} → {decision?.to}. Recorded with your name and the server&apos;s time; it
          cannot be edited later — a change of mind is a further decision.
        </Paragraph>
        <Form<DecisionValues> form={decisionForm} layout="vertical" onFinish={(values) => decide.mutate(values)}>
          {(decision?.to === 'Declined' || decision?.to === 'Skipped') && (
            <Form.Item label="Reason" name="reason" rules={[{ required: true, message: 'A reason is required' }]}>
              <Input.TextArea rows={2} aria-label="Reason" />
            </Form.Item>
          )}
          {decision?.to === 'Declined' && (
            <Form.Item name="riskExplained" valuePropName="checked">
              <Checkbox>The consequence of not treating was explained to the patient</Checkbox>
            </Form.Item>
          )}
          <Form.Item label="Note" name="note">
            <Input.TextArea rows={2} aria-label="Note" />
          </Form.Item>
        </Form>
        {decide.isError && decide.error.field !== 'reason' && (
          <Alert type="error" showIcon title={`${decide.error.code}: ${decide.error.message}`} />
        )}
      </Modal>

      <Drawer
        open={trailOf !== undefined}
        title={`Decision trail — ${trailOf?.service ?? ''}`}
        size={520}
        onClose={() => setTrailOf(undefined)}
      >
        <Paragraph type="secondary">Append-only: every decision stays on record, including refusals.</Paragraph>
        <Timeline
          items={(trail.data?.decisions ?? []).map((entry) => ({
            color: entry.toStatus === 'Declined' ? 'red' : entry.toStatus === 'Accepted' ? 'green' : 'blue',
            content: (
              <div>
                <Text strong>
                  {entry.fromStatus ?? '—'} → {entry.toStatus}
                </Text>
                <div>
                  <Text type="secondary">
                    {clinicTime.format(new Date(entry.decidedAt))} · {entry.decidedByName}
                  </Text>
                </div>
                {entry.reason !== null && <div>Reason: {entry.reason}</div>}
                {entry.riskExplained !== null && <div>Risk explained: {entry.riskExplained ? 'yes' : 'no'}</div>}
                {entry.note !== null && <div>{entry.note}</div>}
              </div>
            ),
          }))}
        />
      </Drawer>
    </Space>
  )
}
