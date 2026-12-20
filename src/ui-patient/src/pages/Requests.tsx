/**
 * Ask for an appointment, and check on it later (slice S17): patient
 * requirement 1. A request is a window — a day and a part of it — never a
 * slot, and the reference is the only thing the requester needs to keep.
 */

import { Alert, Button, DatePicker, Form, Input, Result, Select, Typography } from 'antd'
import type { Dayjs } from 'dayjs'
import { useEffect, useState } from 'react'

import { ApiError, publicApi, type NewRequest, type Period, type RequestStatus, type Service } from '../api'
import { CLINIC } from '../clinic'
import { useWords } from '../i18n'

const { Title, Paragraph } = Typography
const PERIODS: Period[] = ['Morning', 'Afternoon', 'Evening']
const FIELDS = ['fullName', 'phone', 'email', 'preferredDate', 'preferredPeriod', 'serviceCategoryId', 'note']

interface Values extends Omit<NewRequest, 'preferredDate'> { preferredDate: Dayjs }

/** The API's refusal, worded in the chosen language; an unreachable clinic says to call. */
function useProblem() {
  const t = useWords()
  return (error: unknown): string => (error instanceof ApiError ? error.message : t('error.unreachable', { phone: CLINIC.phone }))
}

export function Book() {
  const t = useWords()
  const problemOf = useProblem()
  const [form] = Form.useForm<Values>()
  const [services, setServices] = useState<Service[]>([])
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<string | undefined>()
  const [reference, setReference] = useState<string | undefined>()
  useEffect(() => {
    publicApi.services().then((r) => setServices(r.services), () => undefined)
  }, [])

  const send = async (v: Values) => {
    setSending(true)
    setProblem(undefined)
    try {
      const made = await publicApi.submit({ ...v, preferredDate: v.preferredDate.format('YYYY-MM-DD') })
      setReference(made.reference)
    } catch (error) {
      // A refusal about one field shows on that field; anything else above the button.
      if (error instanceof ApiError && error.field !== undefined && FIELDS.includes(error.field)) {
        form.setFields([{ name: error.field as keyof Values, errors: [error.message] }])
      } else {
        setProblem(problemOf(error))
      }
    } finally {
      setSending(false)
    }
  }

  if (reference !== undefined) {
    return (
      <Result status="success" title={t('book.done')} subTitle={<span data-testid="reference">{t('book.reference', { reference })}</span>}
        extra={<Button onClick={() => { setReference(undefined); form.resetFields() }}>{t('book.again')}</Button>} />
    )
  }
  const required = [{ required: true, whitespace: true, message: t('field.required') }]
  return (
    <>
      <Title level={2}>{t('book.title')}</Title>
      <Paragraph>{t('book.lead')}</Paragraph>
      <Form<Values> form={form} layout="vertical" onFinish={send} requiredMark={false} style={{ maxWidth: 520 }}>
        <Form.Item label={t('field.name')} name="fullName" rules={required}><Input autoComplete="name" /></Form.Item>
        <Form.Item label={t('field.phone')} name="phone" rules={required}><Input type="tel" autoComplete="tel" /></Form.Item>
        <Form.Item label={t('field.email')} name="email"><Input type="email" autoComplete="email" /></Form.Item>
        <Form.Item label={t('field.date')} name="preferredDate" rules={[{ required: true, message: t('field.required') }]}>
          <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" inputReadOnly={false} />
        </Form.Item>
        <Form.Item label={t('field.period')} name="preferredPeriod" rules={[{ required: true, message: t('field.required') }]}>
          <Select options={PERIODS.map((p) => ({ value: p, label: t(`period.${p}`) }))} />
        </Form.Item>
        <Form.Item label={t('field.service')} name="serviceCategoryId">
          <Select allowClear options={services.map((s) => ({ value: s.id, label: s.name }))} />
        </Form.Item>
        <Form.Item label={t('field.note')} name="note"><Input.TextArea rows={3} maxLength={500} /></Form.Item>
        {problem !== undefined && <Alert type="error" showIcon title={problem} style={{ marginBottom: 16 }} />}
        <Button type="primary" htmlType="submit" size="large" loading={sending}>{t('book.submit')}</Button>
      </Form>
    </>
  )
}

const STATUS_TYPE: Record<RequestStatus, 'info' | 'success' | 'warning'> = { Pending: 'info', Booked: 'success', Declined: 'warning', Withdrawn: 'info' }

export function Check() {
  const t = useWords()
  const problemOf = useProblem()
  const [status, setStatus] = useState<{ reference: string; status: RequestStatus } | undefined>()
  const [problem, setProblem] = useState<string | undefined>()
  const [checking, setChecking] = useState(false)

  const check = async ({ reference }: { reference: string }) => {
    setChecking(true)
    setStatus(undefined)
    setProblem(undefined)
    try {
      setStatus(await publicApi.status(reference.trim()))
    } catch (error) {
      setProblem(problemOf(error))
    } finally {
      setChecking(false)
    }
  }

  return (
    <>
      <Title level={2}>{t('check.title')}</Title>
      <Paragraph>{t('check.lead')}</Paragraph>
      <Form layout="inline" onFinish={check} style={{ marginBottom: 16 }}>
        <Form.Item name="reference" rules={[{ required: true, whitespace: true, message: t('field.required') }]}>
          <Input aria-label={t('check.field')} placeholder="XXXX-XXXX" style={{ width: 180, textTransform: 'uppercase' }} />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={checking}>{t('check.submit')}</Button>
      </Form>
      {status !== undefined && (
        <Alert data-testid="request-status" type={STATUS_TYPE[status.status]} showIcon title={status.reference}
          description={t(`status.${status.status}`, { phone: CLINIC.phone })} />
      )}
      {problem !== undefined && <Alert type="error" showIcon title={problem} />}
    </>
  )
}
