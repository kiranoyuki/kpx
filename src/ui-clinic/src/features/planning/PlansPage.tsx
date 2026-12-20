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

import type { ApiError } from '../../shared/api/client'
import { applyFieldError, fieldIn } from '../../shared/forms/fieldErrors'
import { useT, type Worded } from '../../shared/i18n/messages'
import { peopleApi } from '../people/api'
import { planningApi, type PlanProcedure } from './api'
import { DecisionHistory } from './DecisionHistory'
import { planningMessages } from './messages'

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

export function PlansPage() {
  const queryClient = useQueryClient()
  const t = useT(planningMessages)
  const [params, setParams] = useSearchParams()
  const personId = params.get('person') ?? undefined
  const planId = params.get('plan') ?? undefined

  const [notice, setNotice] = useState<Worded<typeof planningMessages.en> | undefined>()
  const [pageError, setPageError] = useState<string | undefined>()
  const [proposeForm] = Form.useForm<ProposeValues>()
  const [planForm] = Form.useForm<PlanValues>()
  const chosenService = Form.useWatch('serviceCategoryId', proposeForm)

  const patients = useQuery({
    queryKey: ['patients', 'plan-options'],
    queryFn: () => peopleApi.patients(''),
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
      setNotice({ text: (tr) => tr('plan.opened', { id: created.id, status: tr.value('planStatus', 'Draft') }) })
      await queryClient.invalidateQueries({ queryKey: ['plans'] })
      select({ person: personId, plan: created.id })
    },
    onError: (error) => {
      if (!applyFieldError(planForm, error, fieldIn(['title', 'doctorId', 'paymentMode']))) {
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
      setNotice({ text: (tr) => tr('propose.done', { id: created.id }) })
      await refreshPlan()
    },
    onError: (error) => {
      if (!applyFieldError(proposeForm, error, fieldIn(['serviceCategoryId', 'materialOptionId', 'plannedSessions']))) {
        setPageError(`${error.code}: ${error.message}`)
      }
    },
  })

  const columns: TableProps<PlanProcedure>['columns'] = [
    { title: '#', dataIndex: 'sequence', key: 'sequence', width: 48 },
    {
      title: t('column.procedure'),
      key: 'procedure',
      render: (_, row) => (row.material === null ? row.service : `${row.service} — ${row.material}`),
    },
    {
      title: t('column.status'),
      dataIndex: 'status',
      key: 'status',
      render: (value: string) => <Tag color={STATUS_COLOR[value]}>{t.value('status', value)}</Tag>,
    },
    { title: t('column.sessions'), dataIndex: 'plannedSessions', key: 'plannedSessions' },
    { title: t('column.doctorNote'), dataIndex: 'doctorNote', key: 'doctorNote', ellipsis: true },
  ]

  const materials = (options.data?.materials ?? []).filter((m) => m.serviceCategoryId === chosenService)

  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Title level={2}>{t('title')}</Title>
        <Paragraph>{t('intro')}</Paragraph>
      </div>

      <Card>
        <Space size="large" align="start" wrap>
          <div>
            <Text strong>{t('patient')}</Text>
            <br />
            <Select
              aria-label={t('patient')}
              style={{ width: 260, marginTop: 4 }}
              placeholder={t('choosePatient')}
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
              <Text strong>{t('plans')}</Text>
              <Space wrap style={{ display: 'flex', marginTop: 4 }}>
                {(plans.data?.plans ?? []).map((p) => (
                  <Button
                    key={p.id}
                    type={p.id === planId ? 'primary' : 'default'}
                    onClick={() => select({ person: personId, plan: p.id })}
                  >
                    {p.title} <Tag style={{ marginLeft: 8 }}>{t.value('planStatus', p.status)}</Tag>
                  </Button>
                ))}
                {plans.data?.plans.length === 0 && <Text type="secondary">{t('noPlans')}</Text>}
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
            <Form.Item name="title" rules={[{ required: true, message: t('plan.ruleTitle') }]}>
              <Input placeholder={t('plan.newTitle')} aria-label={t('plan.newTitle')} style={{ width: 240 }} />
            </Form.Item>
            <Form.Item name="doctorId" rules={[{ required: true, message: t('plan.ruleDoctor') }]}>
              <Select
                aria-label={t('plan.leadDoctor')}
                placeholder={t('plan.leadDoctor')}
                style={{ width: 200 }}
                options={(options.data?.doctors ?? []).map((d) => ({ value: d.id, label: d.fullName }))}
              />
            </Form.Item>
            <Form.Item name="paymentMode">
              <Select
                aria-label={t('plan.paymentMode')}
                style={{ width: 170 }}
                options={(['PerSession', 'Upfront'] as const).map((mode) => ({
                  value: mode,
                  label: t(`payment.${mode}`),
                }))}
              />
            </Form.Item>
            <Button htmlType="submit" loading={createPlan.isPending}>
              {t('plan.open')}
            </Button>
          </Form>
        )}
      </Card>

      {notice !== undefined && <Alert type="success" showIcon closable title={notice.text(t)} onClose={() => setNotice(undefined)} />}
      {pageError !== undefined && <Alert type="error" showIcon closable title={pageError} onClose={() => setPageError(undefined)} />}

      {plan.data !== undefined && (
        <Card>
          <Space align="center" style={{ marginBottom: 12 }}>
            <Title level={4} style={{ margin: 0 }}>
              {plan.data.title}
            </Title>
            <Tag color={plan.data.status === 'Active' ? 'green' : 'orange'}>
              {plan.data.status === 'Active' ? t('plan.approvedActive') : t.value('planStatus', plan.data.status)}
            </Tag>
          </Space>
          <Descriptions size="small" column={4} style={{ marginBottom: 16 }}>
            <Descriptions.Item label={t('plan.id')}>{plan.data.id}</Descriptions.Item>
            <Descriptions.Item label={t('patient')}>{plan.data.patientName}</Descriptions.Item>
            <Descriptions.Item label={t('plan.leadDoctor')}>{plan.data.doctorName}</Descriptions.Item>
            <Descriptions.Item label={t('plan.payment')}>{t.value('payment', plan.data.paymentMode)}</Descriptions.Item>
          </Descriptions>
          <Table<PlanProcedure>
            rowKey="id"
            size="small"
            columns={columns}
            dataSource={plan.data.procedures}
            expandable={{ expandedRowRender: (row) => <DecisionHistory procedureId={row.id} /> }}
            pagination={false}
            locale={{ emptyText: t('procedures.empty') }}
          />
          <Form<ProposeValues>
            form={proposeForm}
            layout="inline"
            style={{ marginTop: 16, rowGap: 8 }}
            initialValues={{ plannedSessions: 1 }}
            onFinish={(values) => propose.mutate(values)}
          >
            <Form.Item name="serviceCategoryId" rules={[{ required: true, message: t('propose.ruleService') }]}>
              <Select
                aria-label={t('propose.service')}
                placeholder={t('propose.service')}
                style={{ width: 220 }}
                showSearch
                optionFilterProp="label"
                options={(options.data?.services ?? []).map((s) => ({
                  value: s.id,
                  label: s.requiresMaterialChoice ? t('propose.materialRequired', { name: s.name }) : s.name,
                }))}
                onChange={() => proposeForm.setFieldValue('materialOptionId', undefined)}
              />
            </Form.Item>
            <Form.Item name="materialOptionId">
              <Select
                aria-label={t('propose.material')}
                placeholder={materials.length === 0 ? t('propose.noMaterial') : t('propose.material')}
                style={{ width: 200 }}
                allowClear
                showSearch
                optionFilterProp="label"
                disabled={materials.length === 0}
                options={materials.map((m) => ({ value: m.id, label: m.name }))}
              />
            </Form.Item>
            <Form.Item name="plannedSessions" label={t('propose.sessions')}>
              <InputNumber min={1} max={60} aria-label={t('propose.plannedSessions')} />
            </Form.Item>
            <Form.Item name="doctorNote">
              <Input placeholder={t('propose.doctorNote')} aria-label={t('propose.doctorNote')} style={{ width: 220 }} />
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={propose.isPending}>
              {t('propose.submit')}
            </Button>
          </Form>
        </Card>
      )}
    </Space>
  )
}
