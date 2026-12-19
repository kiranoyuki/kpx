/**
 * Payments on an issued invoice (slices S6.7, S6.8): what has been paid, what
 * is still due, every payment and refund, and a form to take the next payment
 * or, once a credit leaves the patient owed money, to refund it.
 *
 * The amount starts at what is due (or owed) and cannot go over it; the API
 * refuses anything more anyway. Each press carries its own Idempotency-Key,
 * kept across a dropped connection so a retry records the money once.
 */

import { useMutation } from '@tanstack/react-query'
import { Button, Descriptions, Divider, Input, InputNumber, Select, Space, Table, Tag, Typography } from 'antd'
import type { TableProps } from 'antd'
import { useRef, useState } from 'react'

import type { ApiError } from '../../shared/api/client'
import { useT, type Translate } from '../../shared/i18n/messages'
import { billingApi, formatClinicTime, PAYMENT_METHODS, TIMINGS, type Invoice, type NewPayment, type Payment, type PaymentMethod, type Timing } from './api'
import { billingMessages, type BillingText } from './messages'
import { Vnd } from './Vnd'

const { Text } = Typography

const columnsIn = (t: Translate<BillingText>): TableProps<Payment>['columns'] => [
  { title: t('column.when'), key: 'when', render: (_, p) => formatClinicTime(p.paidAt) },
  { title: '', key: 'direction', render: (_, p) => <Tag color={p.direction === 'In' ? 'green' : 'volcano'}>{t.value('direction', p.direction)}</Tag> },
  { title: t('column.method'), key: 'method', render: (_, p) => t.value('method', p.method) },
  { title: t('column.reference'), key: 'ref', render: (_, p) => p.referenceNumber ?? '—' },
  { title: t('column.takenBy'), dataIndex: 'receivedBy', key: 'by' },
  { title: t('column.amount'), key: 'amount', align: 'right', render: (_, p) => <Vnd amount={p.direction === 'In' ? p.amountVnd : -p.amountVnd} /> },
]

type Kind = 'payment' | 'refund'

interface Props {
  invoice: Invoice
  onRecorded: (invoice: Invoice, payment: NewPayment, kind: Kind) => void
  onError: (error: ApiError) => void
}

export function PaymentPanel({ invoice, onRecorded, onError }: Props) {
  const t = useT(billingMessages)
  const due = invoice.balanceDueVnd
  const owed = invoice.owedToPatientVnd
  return (
    <section aria-label={t('payments.title')}>
      <Divider titlePlacement="start">{t('payments.title')}</Divider>
      <Descriptions size="small" column={4} aria-label={t('payments.balance')}>
        <Descriptions.Item label={t('totals.total')}><Vnd amount={invoice.totalVnd} /></Descriptions.Item>
        <Descriptions.Item label={t('payments.paid')}>
          <Vnd amount={invoice.paidVnd} />
          {invoice.depositAppliedVnd > 0 && (
            <Text type="secondary" style={{ marginLeft: 6 }}>
              ({t('payments.inclDeposit')} <Vnd amount={invoice.depositAppliedVnd} />)
            </Text>
          )}
        </Descriptions.Item>
        <Descriptions.Item label={t('payments.refunded')}><Vnd amount={invoice.refundedVnd} /></Descriptions.Item>
        {owed > 0 ? (
          <Descriptions.Item label={t('payments.owed')}><Vnd amount={owed} strong /></Descriptions.Item>
        ) : (
          <Descriptions.Item label={t('payments.balanceDue')}>
            {due <= 0 ? <Tag color="green">{t('payments.paidInFull')}</Tag> : <Vnd amount={due} strong />}
          </Descriptions.Item>
        )}
      </Descriptions>
      <Table<Payment>
        rowKey="id"
        size="small"
        columns={columnsIn(t)}
        dataSource={invoice.payments}
        pagination={false}
        locale={{ emptyText: t('payments.empty') }}
      />
      {due > 0 && <MoneyForm key={`pay-${String(due)}`} kind="payment" invoice={invoice} max={due} onRecorded={onRecorded} onError={onError} />}
      {owed > 0 && <MoneyForm key={`refund-${String(owed)}`} kind="refund" invoice={invoice} max={owed} onRecorded={onRecorded} onError={onError} />}
    </section>
  )
}

interface FormProps extends Props {
  kind: Kind
  /** What is due, or owed back: the amount starts here and cannot exceed it. */
  max: number
}

function MoneyForm({ kind, invoice, max, onRecorded, onError }: FormProps) {
  const t = useT(billingMessages)
  const [amount, setAmount] = useState<number | null>(max)
  const [method, setMethod] = useState<PaymentMethod>(kind === 'refund' ? 'BankTransfer' : 'Cash')
  const [reference, setReference] = useState('')
  const [timing, setTiming] = useState<Timing>('PostChair')
  const key = useRef<string | undefined>(undefined)

  const send = useMutation<Invoice, ApiError, NewPayment>({
    mutationFn: (payment) => {
      key.current ??= crypto.randomUUID()
      return kind === 'refund' ? billingApi.refund(invoice.id, payment, key.current) : billingApi.recordPayment(invoice.id, payment, key.current)
    },
    onSuccess: (next, payment) => {
      key.current = undefined
      onRecorded(next, payment, kind)
    },
    onError: (error) => {
      if (error.code !== 'NETWORK_ERROR') key.current = undefined
      onError(error)
    },
  })

  return (
    <Space wrap style={{ marginTop: 16 }} aria-label={kind === 'refund' ? t('payments.refundRegion') : t('payments.take')}>
      <InputNumber<number>
        aria-label={t('payments.amount')}
        min={1}
        max={max}
        step={1000}
        value={amount}
        onChange={setAmount}
        formatter={(v) => (v === undefined ? '' : new Intl.NumberFormat('vi-VN').format(Number(v)))}
        parser={(v) => Number((v ?? '').replace(/\D/g, ''))}
        suffix="₫"
        style={{ width: 200 }}
      />
      <Select<PaymentMethod>
        aria-label={t('payments.method')}
        value={method}
        onChange={setMethod}
        style={{ width: 160 }}
        options={PAYMENT_METHODS.map((value) => ({ value, label: t.value('method', value) }))}
      />
      {kind === 'payment' && (
        <Select<Timing>
          aria-label={t('payments.timing')}
          value={timing}
          onChange={setTiming}
          style={{ width: 180 }}
          options={TIMINGS.map((value) => ({ value, label: t.value('timing', value) }))}
        />
      )}
      <Input
        aria-label={t('payments.reference')}
        placeholder={t('payments.referencePlaceholder')}
        value={reference}
        onChange={(e) => setReference(e.target.value)}
        style={{ width: 220 }}
      />
      <Button
        type="primary"
        danger={kind === 'refund'}
        loading={send.isPending}
        disabled={amount === null || amount <= 0}
        onClick={() =>
          send.mutate({
            amountVnd: amount ?? 0, method, referenceNumber: reference.trim() === '' ? null : reference.trim(), notes: null,
            ...(kind === 'payment' ? { timing } : {}),
          })
        }
      >
        {kind === 'refund' ? t('payments.refund') : t('payments.record')}
      </Button>
    </Space>
  )
}
