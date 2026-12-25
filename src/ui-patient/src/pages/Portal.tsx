/** Mock-signed-in, read-only treatment-plan portal. */

import { Alert, Button, Card, Descriptions, Empty, Form, List, Select, Space, Spin, Tag, Typography } from 'antd'
import { useEffect, useState } from 'react'

import { MOCK_AUTH_ENABLED, signInPatient, signOutPatient, useActingPatientId } from '../actingPatient'
import { ApiError, patientApi, publicApi, type ApprovalStatus, type MockPatient, type PlanStatus, type TreatmentPlan } from '../api'
import { CLINIC } from '../clinic'
import { useLang, useWords, words, type Key, type Lang } from '../i18n'

const { Title, Paragraph, Text } = Typography

const PLAN_COLORS: Record<PlanStatus, string> = { Draft: 'default', PendingApproval: 'warning', Active: 'processing', Completed: 'success', Cancelled: 'default' }
const APPROVAL_COLORS: Record<ApprovalStatus, string> = { Pending: 'warning', Approved: 'success', Rejected: 'error' }
const PROCEDURE_STATUS_KEYS: Record<string, Key> = {
  Proposed: 'portal.procedure.Proposed', Accepted: 'portal.procedure.Accepted', Declined: 'portal.procedure.Declined',
  Scheduled: 'portal.procedure.Scheduled', InProgress: 'portal.procedure.InProgress', Completed: 'portal.procedure.Completed', Skipped: 'portal.procedure.Skipped',
}

function problemOf(error: unknown, lang: Lang): string {
  return error instanceof ApiError ? error.message : words(lang)('error.unreachable', { phone: CLINIC.phone })
}

function formatDate(value: string, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === 'vi' ? 'vi-VN' : 'en-GB', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(value))
}

function MockSignIn() {
  const t = useWords()
  const { lang } = useLang()
  const [patients, setPatients] = useState<MockPatient[]>([])
  const [selected, setSelected] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [problem, setProblem] = useState<string>()
  useEffect(() => {
    let active = true
    publicApi.mockPatients().then((result) => {
      if (active) {
        setPatients(result.patients)
        setLoading(false)
      }
    }, (error: unknown) => {
      if (active) {
        setProblem(problemOf(error, lang))
        setLoading(false)
      }
    })
    return () => {
      active = false
    }
  }, [lang])

  return (
    <>
      <Title level={2}>{t('portal.title')}</Title>
      <Paragraph>{t('portal.signInLead')}</Paragraph>
      <Tag color="orange">{t('portal.mock')}</Tag>
      <Form layout="vertical" onFinish={() => { if (selected !== undefined) signInPatient(selected) }} style={{ maxWidth: 480, marginTop: 16 }}>
        <Form.Item label={t('portal.patient')} required>
          <Select
            aria-label={t('portal.patient')}
            value={selected}
            onChange={setSelected}
            loading={loading}
            disabled={problem !== undefined}
            placeholder={t('portal.choosePatient')}
            notFoundContent={loading ? <Spin size="small" /> : t('portal.noPatients')}
            options={patients.map((patient) => ({ value: patient.id, label: patient.name }))}
          />
        </Form.Item>
        {problem !== undefined && <Alert type="error" showIcon title={problem} style={{ marginBottom: 16 }} />}
        <Button type="primary" htmlType="submit" disabled={selected === undefined}>{t('portal.signIn')}</Button>
      </Form>
    </>
  )
}

function ProcedureList({ plan }: { plan: TreatmentPlan }) {
  const t = useWords()
  return (
    <>
      <Title level={5}>{t('portal.procedures')}</Title>
      <List
        dataSource={plan.procedures}
        locale={{ emptyText: t('portal.noProcedures') }}
        renderItem={(procedure) => {
          const statusKey = PROCEDURE_STATUS_KEYS[procedure.status]
          return (
            <List.Item data-testid="plan-procedure">
              <List.Item.Meta
                title={`${procedure.sequence}. ${procedure.service}`}
                description={procedure.material === null ? t('portal.noMaterial') : `${t('portal.material')}: ${procedure.material}`}
              />
              <Tag>{statusKey === undefined ? procedure.status : t(statusKey)}</Tag>
            </List.Item>
          )
        }}
      />
    </>
  )
}

function SpecialServices({ plan }: { plan: TreatmentPlan }) {
  const t = useWords()
  if (plan.specialServices.length === 0) return null
  return (
    <>
      <Title level={5}>{t('portal.special')}</Title>
      <List
        dataSource={plan.specialServices}
        renderItem={(special) => <List.Item data-testid="plan-special"><List.Item.Meta title={special.service} description={special.reason} /></List.Item>}
      />
    </>
  )
}

function DiscountList({ plan }: { plan: TreatmentPlan }) {
  const t = useWords()
  const { lang } = useLang()
  if (plan.discounts.length === 0) return null
  return (
    <>
      <Title level={5}>{t('portal.discounts')}</Title>
      <List
        dataSource={plan.discounts}
        renderItem={(discount) => (
          <List.Item data-testid="plan-discount">
            <Card size="small" style={{ width: '100%' }} title={discount.title} extra={<Tag color={APPROVAL_COLORS[discount.status]}>{t(`portal.approval.${discount.status}`)}</Tag>}>
              <Descriptions column={1} size="small">
                <Descriptions.Item label={t('portal.reason')}>{discount.reason}</Descriptions.Item>
                <Descriptions.Item label={t('portal.reviewNote')}>{discount.reviewNote ?? t('portal.notReviewed')}</Descriptions.Item>
                <Descriptions.Item label={t('portal.reviewedBy')}>{discount.reviewedByName ?? t('portal.notReviewed')}</Descriptions.Item>
                <Descriptions.Item label={t('portal.reviewedAt')}>{discount.reviewedAt === null ? t('portal.notReviewed') : formatDate(discount.reviewedAt, lang)}</Descriptions.Item>
              </Descriptions>
            </Card>
          </List.Item>
        )}
      />
    </>
  )
}

/** Before the patient's first yes, a plan with nothing standing in it asks them nothing. */
function stageOf(plan: TreatmentPlan): PlanStatus | 'Empty' {
  const waiting = plan.status === 'Draft' || plan.status === 'PendingApproval'
  return waiting && plan.procedures.every((p) => p.status === 'Declined' || p.status === 'Skipped') ? 'Empty' : plan.status
}

function PlanCard({ plan }: { plan: TreatmentPlan }) {
  const t = useWords()
  const { lang } = useLang()
  return (
    <Card data-testid="treatment-plan" title={plan.title} style={{ marginBottom: 20 }}>
      <Descriptions column={{ xs: 1, sm: 2 }} size="small" style={{ marginBottom: 16 }}>
        <Descriptions.Item label={t('portal.overall')}><Tag color={PLAN_COLORS[plan.status]}>{t(`portal.plan.${stageOf(plan)}`)}</Tag></Descriptions.Item>
        <Descriptions.Item label={t('portal.doctor')}>{plan.doctorName}</Descriptions.Item>
        <Descriptions.Item label={t('portal.payment')}>{t(`portal.payment.${plan.paymentMode}`)}</Descriptions.Item>
        <Descriptions.Item label={t('portal.updatedAt')}>{formatDate(plan.updatedAt, lang)}</Descriptions.Item>
      </Descriptions>
      <ProcedureList plan={plan} />
      <SpecialServices plan={plan} />
      <DiscountList plan={plan} />
    </Card>
  )
}

function PatientPlans() {
  const t = useWords()
  const { lang } = useLang()
  const [data, setData] = useState<{ name: string; plans: TreatmentPlan[] }>()
  const [problem, setProblem] = useState<string>()
  useEffect(() => {
    let active = true
    Promise.all([patientApi.me(), patientApi.plans()]).then(([me, result]) => {
      if (active) setData({ name: me.name, plans: result.plans })
    }, (error: unknown) => {
      if (active) setProblem(problemOf(error, lang))
    })
    return () => {
      active = false
    }
  }, [lang])

  return (
    <>
      <Space wrap style={{ width: '100%', justifyContent: 'space-between', marginBottom: 20 }}>
        <Space wrap><Tag color="orange">{t('portal.mock')}</Tag><Tag>{t('portal.readOnly')}</Tag></Space>
        <Button onClick={signOutPatient}>{t('portal.signOut')}</Button>
      </Space>
      {data === undefined && problem === undefined && <Space><Spin /><Text>{t('portal.loading')}</Text></Space>}
      {problem !== undefined && <Alert type="error" showIcon title={problem} />}
      {data !== undefined && (
        <>
          <Paragraph strong>{t('portal.signedInAs', { name: data.name })}</Paragraph>
          {data.plans.length === 0 ? <Empty description={t('portal.empty')} /> : data.plans.map((plan) => <PlanCard key={plan.id} plan={plan} />)}
        </>
      )}
    </>
  )
}

export function Portal() {
  const t = useWords()
  const patientId = useActingPatientId()
  if (!MOCK_AUTH_ENABLED) {
    return <><Title level={2}>{t('portal.title')}</Title><Alert type="info" showIcon title={t('portal.unavailable')} /></>
  }
  if (patientId === null) return <MockSignIn />
  return (
    <>
      <Title level={2}>{t('portal.title')}</Title>
      <Paragraph>{t('portal.lead')}</Paragraph>
      <PatientPlans key={patientId} />
    </>
  )
}
