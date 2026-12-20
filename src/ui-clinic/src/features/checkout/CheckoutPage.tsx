/**
 * The desk's checkout screen (slice S11, TT07 + AT04): what the chair did —
 * one shared ticket — the visit's money, the post-chair collect (S10's
 * collect form, timed after the chair), follow-ups with an owner and a due
 * time, and the close button. Every reason closing would be refused is shown
 * before the button is pressed (`GET /visits/:id/checkout`'s `blockers`); a
 * refusal on press is shown with its code.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, DatePicker, Descriptions, Form, Input, List, Select, Space, Tag, TimePicker, Typography } from 'antd'
import type { Dayjs } from 'dayjs'
import { useState } from 'react'
import { useParams } from 'react-router-dom'

import type { ApiError } from '../../shared/api/client'
import { errorText } from '../../shared/forms/fieldErrors'
import { Actor } from '../../shared/components/Actor'
import { useT, type Translate, type Worded } from '../../shared/i18n/messages'
import { Vnd } from '../billing/Vnd'
import { collectApi } from '../collect/api'
import { InvoiceCollect } from '../collect/CollectPage'
import { collectMessages, type CollectText } from '../collect/messages'
import { receptionApi } from '../reception/api'
import { checkoutApi, TASK_TYPES, type Checkout, type TaskType } from './api'
import { checkoutMessages, type CheckoutText } from './messages'

type T = Translate<CheckoutText>
/** A notice is worded at render, so it follows the language switch; collect's come in its own words. */
type Notice = { own: Worded<CheckoutText> } | { collect: Worded<CollectText> }
const { Title, Paragraph, Text } = Typography

const HANDOVER_COLOR: Record<string, string> = { Pending: 'orange', Accepted: 'green', Declined: 'red' }

function HandoverCard({ t, c, onAccept, accepting }: { t: T; c: Checkout; onAccept: () => void; accepting: boolean }) {
  const h = c.handover
  if (h === null) return <Card title={t('handover.title')}><Text type="secondary">{t('handover.none')}</Text></Card>
  const rows: Array<[keyof CheckoutText, string | null]> = [
    ['handover.actual', h.actualWorkNote],
    ['handover.deferred', h.deferredNote],
    ['handover.extra', h.extraWorkNote],
    ['handover.next', h.nextVisitNote],
    ['handover.followUp', h.followUpNote],
    ['handover.suggested', h.openTaskOwner === null || h.openTaskDue === null ? null
      : t('handover.suggestedValue', { owner: h.openTaskOwner, date: h.openTaskDue.date, time: h.openTaskDue.time })],
  ]
  return (
    <Card
      title={t('handover.title')}
      extra={<Tag color={HANDOVER_COLOR[h.status]}>{t.value('handover.status', h.status)}</Tag>}
    >
      <Descriptions size="small" column={1} bordered>
        {rows.filter(([, v]) => v !== null).map(([label, v]) => (
          <Descriptions.Item key={label} label={t(label)}>{v}</Descriptions.Item>
        ))}
      </Descriptions>
      <Space direction="vertical" style={{ marginTop: 12 }}>
        <Text type="secondary">{t('handover.sent', { from: h.from, time: h.sent.time })}</Text>
        {h.acceptedBy !== null && h.accepted !== null && (
          <Actor>{t('handover.acceptedBy', { name: h.acceptedBy, time: h.accepted.time })}</Actor>
        )}
        {h.declinedReason !== null && <Text type="danger">{t('handover.declined', { reason: h.declinedReason })}</Text>}
        {h.status === 'Pending' && (
          <Button type="primary" loading={accepting} onClick={onAccept}>{t('handover.accept')}</Button>
        )}
      </Space>
    </Card>
  )
}

interface TaskValues { taskType: TaskType; title: string; ownerId: string; dueDate: Dayjs; dueTime: Dayjs }

function FollowUps({ t, c, onDone, onError }: { t: T; c: Checkout; onDone: (n: Worded<CheckoutText>) => void; onError: (e: string) => void }) {
  const [form] = Form.useForm<TaskValues>()
  const options = useQuery({ queryKey: ['visit-options'], queryFn: () => receptionApi.options() })
  const open = useMutation<unknown, ApiError, TaskValues>({
    mutationFn: (v) => checkoutApi.openTask(c.visitId, {
      taskType: v.taskType, title: v.title.trim(), instructions: null, ownerId: v.ownerId,
      dueDate: v.dueDate.format('YYYY-MM-DD'), dueTime: v.dueTime.format('HH:mm'),
    }),
    onSuccess: () => {
      form.resetFields()
      onDone({ text: (tr) => tr('task.opened') })
    },
    onError: (e) => onError(errorText(e)),
  })
  return (
    <Card title={t('tasks.title')}>
      <List
        size="small"
        dataSource={c.tasks}
        locale={{ emptyText: t('tasks.empty') }}
        renderItem={(task) => (
          <List.Item>
            <Tag>{t.value('taskType', task.taskType)}</Tag> {task.title} — {task.owner},{' '}
            {t('tasks.due', { date: task.due.date, time: task.due.time })} <Tag>{task.status}</Tag>
          </List.Item>
        )}
      />
      {c.status !== 'Closed' && (
        <Form<TaskValues> form={form} layout="inline" style={{ marginTop: 12, rowGap: 8 }} initialValues={{ taskType: 'PaymentFollowUp' }} onFinish={(v) => open.mutate(v)}>
          <Form.Item name="taskType" label={t('task.type')}>
            <Select<TaskType> style={{ width: 210 }} options={TASK_TYPES.map((v) => ({ value: v, label: t.value('taskType', v) }))} />
          </Form.Item>
          <Form.Item name="title" label={t('task.title')} rules={[{ required: true, whitespace: true, message: t('task.ruleTitle') }]}>
            <Input style={{ width: 240 }} />
          </Form.Item>
          <Form.Item name="ownerId" label={t('task.owner')} rules={[{ required: true, message: t('task.ruleOwner') }]}>
            <Select style={{ width: 200 }} options={(options.data?.owners ?? []).map((o) => ({ value: o.id, label: o.fullName }))} />
          </Form.Item>
          <Form.Item name="dueDate" label={t('task.dueDate')} rules={[{ required: true, message: t('task.ruleDue') }]}>
            <DatePicker format="YYYY-MM-DD" />
          </Form.Item>
          <Form.Item name="dueTime" label={t('task.dueTime')} rules={[{ required: true, message: t('task.ruleDue') }]}>
            <TimePicker format="HH:mm" minuteStep={5} />
          </Form.Item>
          <Button htmlType="submit" loading={open.isPending}>{t('task.open')}</Button>
        </Form>
      )}
    </Card>
  )
}

export function CheckoutPage() {
  const { visitId = '' } = useParams()
  const t = useT(checkoutMessages)
  const tc = useT(collectMessages)
  const queryClient = useQueryClient()
  const [notice, setNotice] = useState<Notice | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const checkout = useQuery({ queryKey: ['checkout', visitId], queryFn: () => checkoutApi.get(visitId) })
  const due = useQuery({ queryKey: ['due', visitId], queryFn: () => collectApi.due(visitId) })

  const done = (n: Notice) => {
    setError(undefined)
    setNotice(n)
    for (const key of ['checkout', 'due', 'visit-queue', 'handovers']) void queryClient.invalidateQueries({ queryKey: [key] })
  }
  const fail = (text: string) => {
    setNotice(undefined)
    setError(text)
  }
  const accept = useMutation<unknown, ApiError, string>({
    mutationFn: (id) => receptionApi.acceptHandover(id),
    onSuccess: () => done({ own: { text: (tr) => tr('handover.accepted', { patient: checkout.data?.patient ?? '' }) } }),
    onError: (e) => fail(errorText(e)),
  })
  const close = useMutation<unknown, ApiError>({
    mutationFn: () => checkoutApi.close(visitId),
    onSuccess: () => done({ own: { text: (tr) => tr('close.done', { patient: checkout.data?.patient ?? '' }) } }),
    onError: (e) => fail(errorText(e)),
  })

  if (checkout.isError) return <Alert type="error" showIcon message={errorText(checkout.error)} />
  if (checkout.data === undefined) return null
  const c = checkout.data
  const b = c.balance

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Title level={2}>{t('title', { patient: c.patient })}</Title>
        <Paragraph>{t('intro')}</Paragraph>
        <Space>
          <Tag>{c.status}</Tag>
          <Actor>{t('checkedInBy', { name: c.checkedInBy })}</Actor>
          {c.leftChair !== null && <Text type="secondary">{t('leftChair', { time: c.leftChair.time })}</Text>}
        </Space>
      </div>
      {error !== undefined && <Alert type="error" showIcon message={error} />}
      {notice !== undefined && <Alert type="success" showIcon message={'own' in notice ? notice.own.text(t) : notice.collect.text(tc)} />}

      <HandoverCard t={t} c={c} onAccept={() => c.handover !== null && accept.mutate(c.handover.id)} accepting={accept.isPending} />

      <Card title={t('money.title')}>
        <Descriptions size="small" column={4} aria-label={t('money.title')}>
          <Descriptions.Item label={t('money.charged')}><Vnd amount={b.chargedVnd} /></Descriptions.Item>
          <Descriptions.Item label={t('money.paid')}><Vnd amount={b.paidVnd} /></Descriptions.Item>
          <Descriptions.Item label={t('money.deposit')}><Vnd amount={b.depositAppliedVnd} /></Descriptions.Item>
          <Descriptions.Item label={t('money.balance')}><Vnd amount={b.balanceVnd} strong /></Descriptions.Item>
        </Descriptions>
        {c.status !== 'Closed' && (due.data?.invoices ?? []).map((invoice) => (
          <div key={`${invoice.id}-${String(invoice.balanceDueVnd)}`} style={{ marginTop: 16 }}>
            <InvoiceCollect invoice={invoice} visitId={visitId} defaultTiming="PostChair" onDone={(n) => done({ collect: n })} onError={fail} />
          </div>
        ))}
      </Card>

      {c.openWaits.length > 0 && (
        <Card title={t('waits.title')}>
          {c.openWaits.map((w) => <div key={w.id}><Tag>{w.reason}</Tag> {w.owner}</div>)}
        </Card>
      )}

      <FollowUps t={t} c={c} onDone={(n) => done({ own: n })} onError={fail} />

      <Card>
        {c.status === 'Closed' && <Alert type="info" showIcon message={t('blocker.VISIT_NOT_OPEN')} />}
        {c.status !== 'Closed' && (c.blockers.length === 0
          ? <Alert type="success" showIcon message={t('blockers.none')} style={{ marginBottom: 16 }} />
          : (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              message={t('blockers.title')}
              description={<ul style={{ margin: 0 }}>{c.blockers.map((code) => <li key={code}>{t.value('blocker', code)}</li>)}</ul>}
            />
          ))}
        {c.status !== 'Closed' && (
          <Button type="primary" size="large" loading={close.isPending} onClick={() => close.mutate()}>{t('close.button')}</Button>
        )}
      </Card>
    </Space>
  )
}
