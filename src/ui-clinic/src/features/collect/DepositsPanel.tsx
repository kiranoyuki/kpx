/**
 * The deposits panel (slice S10): each deposit — held, applied, refunded,
 * remaining, and where it went — with Apply (to one of the items still owed)
 * and Refund (part of what remains, with a reason; a new row, never an edit).
 * Taking a new deposit is the form underneath. Every command sends an
 * Idempotency-Key, so a double click takes or moves the money once.
 */

import { useMutation, useQuery } from '@tanstack/react-query'
import { Button, Card, Form, Input, InputNumber, Modal, Select, Space, Table, Typography } from 'antd'
import type { TableProps } from 'antd'
import { useRef, useState } from 'react'

import type { ApiError } from '../../shared/api/client'
import { errorText } from '../../shared/forms/fieldErrors'
import { Actor } from '../../shared/components/Actor'
import { useT, type Worded } from '../../shared/i18n/messages'
import { formatClinicTime, formatVnd, PAYMENT_METHODS, type PaymentMethod } from '../billing/api'
import { billingMessages } from '../billing/messages'
import { Vnd } from '../billing/Vnd'
import { collectApi, type Deposit, type DueLine } from './api'
import { collectMessages, type CollectText } from './messages'

const { Title, Text } = Typography

type Target = { kind: 'apply' | 'refund'; deposit: Deposit } | null

/** One key per attempt: kept on a network failure, so the retry is the same request. */
function useKeyed<V, R>(run: (v: V, key: string) => Promise<R>, onSuccess: (r: R, v: V) => void, onError: (e: ApiError) => void) {
  const key = useRef<string | undefined>(undefined)
  return useMutation<R, ApiError, V>({
    mutationFn: (v) => {
      key.current ??= crypto.randomUUID()
      return run(v, key.current)
    },
    onSuccess: (r, v) => {
      key.current = undefined
      onSuccess(r, v)
    },
    onError: (e) => {
      if (e.code !== 'NETWORK_ERROR') key.current = undefined
      onError(e)
    },
  })
}

export function DepositsPanel({ personId, lines, onDone, onError }: {
  personId: string
  lines: DueLine[]
  onDone: (notice: Worded<CollectText>) => void
  onError: (text: string) => void
}) {
  const t = useT(collectMessages)
  const tb = useT(billingMessages)
  const [target, setTarget] = useState<Target>(null)
  const [applyForm] = Form.useForm<{ line: string; amount: number }>()
  const [refundForm] = Form.useForm<{ amount: number; method: PaymentMethod; reason: string }>()
  const [takeAmount, setTakeAmount] = useState<number | null>(null)
  const [takeMethod, setTakeMethod] = useState<PaymentMethod>('Cash')
  const [takeNotes, setTakeNotes] = useState('')
  const deposits = useQuery({ queryKey: ['deposits', personId], queryFn: () => collectApi.deposits(personId) })
  const settled = (n: Worded<CollectText>) => {
    setTarget(null)
    onDone(n)
    void deposits.refetch()
  }
  const failed = (e: ApiError) => onError(errorText(e))

  const take = useKeyed(
    (v: { amountVnd: number }, key) => collectApi.takeDeposit(personId, { amountVnd: v.amountVnd, method: takeMethod, notes: takeNotes.trim() || null }, key),
    (_r, v) => {
      setTakeAmount(null)
      setTakeNotes('')
      settled({ text: (tr) => tr('deposits.taken', { amount: formatVnd(v.amountVnd) }) })
    },
    failed,
  )
  const apply = useKeyed(
    (v: { line: string; amount: number }, key) => collectApi.applyDeposit(target?.deposit.id ?? '', { invoiceLineId: v.line, amountVnd: v.amount }, key),
    (_r, v) => settled({ text: (tr) => tr('apply.done', { amount: formatVnd(v.amount) }) }),
    failed,
  )
  const refund = useKeyed(
    (v: { amount: number; method: PaymentMethod; reason: string }, key) =>
      collectApi.refundDeposit(target?.deposit.id ?? '', { amountVnd: v.amount, method: v.method, reason: v.reason.trim() }, key),
    (_r, v) => settled({ text: (tr) => tr('refund.done', { amount: formatVnd(v.amount) }) }),
    failed,
  )

  const open = (kind: 'apply' | 'refund', deposit: Deposit) => {
    setTarget({ kind, deposit })
    const first = lines[0]
    if (kind === 'apply') applyForm.setFieldsValue({ line: first?.id, amount: Math.min(deposit.remainingVnd, first?.outstandingVnd ?? 0) })
    else refundForm.setFieldsValue({ amount: deposit.remainingVnd, method: 'Cash', reason: '' })
  }

  const columns: TableProps<Deposit>['columns'] = [
    { title: t('deposits.received'), key: 'at', render: (_v, d) => formatClinicTime(d.receivedAt) },
    { title: t('deposits.receivedBy'), key: 'by', render: (_v, d) => <Actor>{d.receivedBy}</Actor> },
    { title: t('deposits.plan'), key: 'plan', render: (_v, d) => d.plan ?? '—' },
    { title: t('deposits.held'), key: 'held', align: 'right', render: (_v, d) => <Vnd amount={d.amountVnd} /> },
    { title: t('deposits.applied'), key: 'applied', align: 'right', render: (_v, d) => <Vnd amount={d.allocatedVnd} /> },
    { title: t('deposits.refunded'), key: 'refunded', align: 'right', render: (_v, d) => <Vnd amount={d.refundedVnd} /> },
    { title: t('deposits.remaining'), key: 'remaining', align: 'right', render: (_v, d) => <Vnd amount={d.remainingVnd} strong /> },
    {
      title: t('deposits.history'),
      key: 'history',
      render: (_v, d) => (
        <Space direction="vertical" size={0}>
          {d.allocations.map((a) => <Text key={a.id} type="secondary">{t('deposits.appliedTo', { amount: formatVnd(a.amountVnd), line: a.line })}</Text>)}
          {d.refunds.map((r) => <Text key={r.id} type="secondary">{t('deposits.refundedFor', { amount: formatVnd(r.amountVnd), reason: r.reason })}</Text>)}
        </Space>
      ),
    },
    {
      title: '',
      key: 'actions',
      render: (_v, d) => (
        <Space>
          <Button size="small" disabled={d.remainingVnd === 0 || lines.length === 0} onClick={() => open('apply', d)}>{t('deposits.apply')}</Button>
          <Button size="small" danger disabled={d.remainingVnd === 0} onClick={() => open('refund', d)}>{t('deposits.refund')}</Button>
        </Space>
      ),
    },
  ]

  return (
    <Card>
      <Title level={4} style={{ marginTop: 0 }}>{t('deposits.title')}</Title>
      <Table<Deposit> rowKey="id" size="small" columns={columns} dataSource={deposits.data?.deposits ?? []} pagination={false} locale={{ emptyText: t('deposits.empty') }} />
      <Space wrap style={{ marginTop: 16 }} aria-label={t('deposits.take')}>
        <InputNumber<number>
          aria-label={t('deposits.amount')}
          min={1}
          step={100_000}
          value={takeAmount}
          onChange={setTakeAmount}
          formatter={(v) => (v === undefined || String(v) === '' ? '' : new Intl.NumberFormat('vi-VN').format(Number(v)))}
          parser={(v) => Number((v ?? '').replace(/\D/g, ''))}
          suffix="₫"
          style={{ width: 200 }}
        />
        <Select<PaymentMethod> aria-label={t('refund.method')} value={takeMethod} onChange={setTakeMethod} style={{ width: 160 }} options={PAYMENT_METHODS.map((value) => ({ value, label: tb.value('method', value) }))} />
        <Input aria-label={t('deposits.notes')} placeholder={t('deposits.notes')} value={takeNotes} onChange={(e) => setTakeNotes(e.target.value)} style={{ width: 240 }} />
        <Button loading={take.isPending} disabled={takeAmount === null || takeAmount <= 0} onClick={() => take.mutate({ amountVnd: takeAmount ?? 0 })}>
          {t('deposits.take')}
        </Button>
      </Space>

      <Modal title={t('apply.title')} open={target?.kind === 'apply'} onCancel={() => setTarget(null)} onOk={() => applyForm.submit()} okText={t('deposits.apply')} confirmLoading={apply.isPending} forceRender>
        <Form form={applyForm} name="applyDeposit" layout="vertical" onFinish={(v) => apply.mutate(v)}>
          <Form.Item name="line" label={t('apply.line')} rules={[{ required: true }]}>
            <Select options={lines.map((l) => ({ value: l.id, label: `${l.description} — ${formatVnd(l.outstandingVnd)}` }))} />
          </Form.Item>
          <Form.Item name="amount" label={t('apply.amount')} rules={[{ required: true }]}>
            <InputNumber<number> min={1} style={{ width: 200 }} suffix="₫" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal title={t('refund.title')} open={target?.kind === 'refund'} onCancel={() => setTarget(null)} onOk={() => refundForm.submit()} okText={t('deposits.refund')} okButtonProps={{ danger: true }} confirmLoading={refund.isPending} forceRender>
        <Form form={refundForm} name="refundDeposit" layout="vertical" onFinish={(v) => refund.mutate(v)}>
          <Form.Item name="amount" label={t('refund.amount')} rules={[{ required: true }]}>
            <InputNumber<number> min={1} style={{ width: 200 }} suffix="₫" />
          </Form.Item>
          <Form.Item name="method" label={t('refund.method')}>
            <Select options={PAYMENT_METHODS.map((value) => ({ value, label: tb.value('method', value) }))} />
          </Form.Item>
          <Form.Item name="reason" label={t('refund.reason')} rules={[{ required: true, whitespace: true, message: t('refund.ruleReason') }]}>
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  )
}
