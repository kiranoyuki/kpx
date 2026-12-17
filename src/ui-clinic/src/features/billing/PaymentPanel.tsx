/**
 * Payments on an issued invoice (slice S6.7): what has been paid, what is still
 * due, every payment and refund, and a form to take the next payment.
 *
 * The amount starts at the balance due and cannot go over it; the API refuses
 * an overpayment anyway (`PAYMENT_EXCEEDS_BALANCE`). Each press of "Record
 * payment" carries its own Idempotency-Key, kept across a dropped connection
 * so a retry records the payment once.
 */

import { useMutation } from '@tanstack/react-query'
import { Button, Descriptions, Divider, Input, InputNumber, Select, Space, Table, Tag, Typography } from 'antd'
import type { TableProps } from 'antd'
import { useRef, useState } from 'react'

import type { ApiError } from '../../shared/api/client'
import { useT, type Translate } from '../../shared/i18n/messages'
import { billingApi, formatClinicTime, PAYMENT_METHODS, type Invoice, type NewPayment, type Payment, type PaymentMethod } from './api'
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

interface Props {
  invoice: Invoice
  onRecorded: (invoice: Invoice, payment: NewPayment) => void
  onError: (error: ApiError) => void
}

export function PaymentPanel({ invoice, onRecorded, onError }: Props) {
  const t = useT(billingMessages)
  const [amount, setAmount] = useState<number | null>(invoice.balanceDueVnd)
  const [method, setMethod] = useState<PaymentMethod>('Cash')
  const [reference, setReference] = useState('')
  const key = useRef<string | undefined>(undefined)

  const record = useMutation<Invoice, ApiError, NewPayment>({
    mutationFn: (payment) => {
      key.current ??= crypto.randomUUID()
      return billingApi.recordPayment(invoice.id, payment, key.current)
    },
    onSuccess: (next, payment) => {
      key.current = undefined
      setAmount(next.balanceDueVnd)
      setReference('')
      onRecorded(next, payment)
    },
    onError: (error) => {
      if (error.code !== 'NETWORK_ERROR') key.current = undefined
      onError(error)
    },
  })

  const due = invoice.balanceDueVnd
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
        <Descriptions.Item label={t('payments.balanceDue')}>
          {due === 0 ? <Tag color="green">{t('payments.paidInFull')}</Tag> : <Vnd amount={due} strong />}
        </Descriptions.Item>
      </Descriptions>
      <Table<Payment>
        rowKey="id"
        size="small"
        columns={columnsIn(t)}
        dataSource={invoice.payments}
        pagination={false}
        locale={{ emptyText: t('payments.empty') }}
      />
      {due > 0 && (
        <Space wrap style={{ marginTop: 16 }} aria-label={t('payments.take')}>
          <InputNumber<number>
            aria-label={t('payments.amount')}
            min={1}
            max={due}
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
          <Input
            aria-label={t('payments.reference')}
            placeholder={t('payments.referencePlaceholder')}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            style={{ width: 220 }}
          />
          <Button
            type="primary"
            loading={record.isPending}
            disabled={amount === null || amount <= 0}
            onClick={() =>
              record.mutate({ amountVnd: amount ?? 0, method, referenceNumber: reference.trim() === '' ? null : reference.trim(), notes: null })
            }
          >
            {t('payments.record')}
          </Button>
        </Space>
      )}
    </section>
  )
}
