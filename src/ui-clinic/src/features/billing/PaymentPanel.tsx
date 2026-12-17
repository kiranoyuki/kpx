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
import { billingApi, formatClinicTime, PAYMENT_METHOD_LABEL, type Invoice, type NewPayment, type Payment, type PaymentMethod } from './api'
import { Vnd } from './Vnd'

const { Text } = Typography

const columns: TableProps<Payment>['columns'] = [
  { title: 'When', key: 'when', render: (_, p) => formatClinicTime(p.paidAt) },
  { title: '', key: 'direction', render: (_, p) => (p.direction === 'In' ? <Tag color="green">Paid</Tag> : <Tag color="volcano">Refund</Tag>) },
  { title: 'Method', key: 'method', render: (_, p) => PAYMENT_METHOD_LABEL[p.method] },
  { title: 'Reference', key: 'ref', render: (_, p) => p.referenceNumber ?? '—' },
  { title: 'Taken by', dataIndex: 'receivedBy', key: 'by' },
  { title: 'Amount', key: 'amount', align: 'right', render: (_, p) => <Vnd amount={p.direction === 'In' ? p.amountVnd : -p.amountVnd} /> },
]

interface Props {
  invoice: Invoice
  onRecorded: (invoice: Invoice, payment: NewPayment) => void
  onError: (error: ApiError) => void
}

export function PaymentPanel({ invoice, onRecorded, onError }: Props) {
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
    <section aria-label="Payments">
      <Divider titlePlacement="start">Payments</Divider>
      <Descriptions size="small" column={4} aria-label="Balance">
        <Descriptions.Item label="Total"><Vnd amount={invoice.totalVnd} /></Descriptions.Item>
        <Descriptions.Item label="Paid">
          <Vnd amount={invoice.paidVnd} />
          {invoice.depositAppliedVnd > 0 && (
            <Text type="secondary" style={{ marginLeft: 6 }}>
              (incl. deposit <Vnd amount={invoice.depositAppliedVnd} />)
            </Text>
          )}
        </Descriptions.Item>
        <Descriptions.Item label="Refunded"><Vnd amount={invoice.refundedVnd} /></Descriptions.Item>
        <Descriptions.Item label="Balance due">
          {due === 0 ? <Tag color="green">Paid in full</Tag> : <Vnd amount={due} strong />}
        </Descriptions.Item>
      </Descriptions>
      <Table<Payment>
        rowKey="id"
        size="small"
        columns={columns}
        dataSource={invoice.payments}
        pagination={false}
        locale={{ emptyText: 'No payments yet' }}
      />
      {due > 0 && (
        <Space wrap style={{ marginTop: 16 }} aria-label="Take a payment">
          <InputNumber<number>
            aria-label="Amount"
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
            aria-label="Method"
            value={method}
            onChange={setMethod}
            style={{ width: 160 }}
            options={Object.entries(PAYMENT_METHOD_LABEL).map(([value, label]) => ({ value: value as PaymentMethod, label }))}
          />
          <Input
            aria-label="Reference"
            placeholder="Bank or card reference"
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
            Record payment
          </Button>
        </Space>
      )}
    </section>
  )
}
