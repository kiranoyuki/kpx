/**
 * The collect screen (slice S10, TT04A): for the patient on a visit, every
 * bill item still owed — its charge, what payments and deposits already
 * covered, what is left — and a "collect now" amount per item. One payment per
 * invoice, placed on exactly those items, saying whether it was taken before
 * or after the chair. The deposits panel underneath applies and refunds
 * deposits. Every figure is the API's (`GET /visits/:id/due`).
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Descriptions, Input, InputNumber, Select, Space, Table, Tag, Typography } from 'antd'
import type { TableProps } from 'antd'
import { useRef, useState } from 'react'
import { useParams } from 'react-router-dom'

import type { ApiError } from '../../shared/api/client'
import { errorText } from '../../shared/forms/fieldErrors'
import { useT, type Worded } from '../../shared/i18n/messages'
import { formatVnd, PAYMENT_METHODS, TIMINGS, type PaymentMethod, type Timing } from '../billing/api'
import { billingMessages } from '../billing/messages'
import { Vnd } from '../billing/Vnd'
import { collectApi, type DueInvoice, type DueLine } from './api'
import { DepositsPanel } from './DepositsPanel'
import { collectMessages, type CollectText } from './messages'

const { Title, Paragraph, Text } = Typography

/** One invoice's owed items and the collect-now form; checkout (S11) reuses it, after the chair. */
export function InvoiceCollect({ invoice, visitId, onDone, onError, defaultTiming = 'PreChair' }: {
  invoice: DueInvoice
  visitId: string
  onDone: (notice: Worded<CollectText>) => void
  onError: (text: string) => void
  defaultTiming?: Timing
}) {
  const t = useT(collectMessages)
  const tb = useT(billingMessages)
  const [amounts, setAmounts] = useState<Record<string, number>>(() =>
    Object.fromEntries(invoice.lines.map((l) => [l.id, l.outstandingVnd])),
  )
  const [timing, setTiming] = useState<Timing>(defaultTiming)
  const [method, setMethod] = useState<PaymentMethod>('Cash')
  const [reference, setReference] = useState('')
  const key = useRef<string | undefined>(undefined)
  const total = invoice.lines.reduce((s, l) => s + (amounts[l.id] ?? 0), 0)

  const collect = useMutation<{ status: string; legalNumber: string | null }, ApiError>({
    mutationFn: () => {
      key.current ??= crypto.randomUUID()
      const allocations = invoice.lines
        .filter((l) => (amounts[l.id] ?? 0) > 0)
        .map((l) => ({ invoiceLineId: l.id, amountVnd: amounts[l.id] ?? 0 }))
      return collectApi.collect(
        invoice.id,
        { amountVnd: total, method, timing, visitId, referenceNumber: reference.trim() === '' ? null : reference.trim(), allocations },
        key.current,
      )
    },
    onSuccess: (paid) => {
      key.current = undefined
      onDone({
        text: (tr) =>
          tr('collect.done', {
            amount: formatVnd(total),
            when: tb.value('timing', timing).toLowerCase(),
            number: paid.legalNumber ?? '—',
            status: tb.value('status', paid.status),
          }),
      })
    },
    onError: (e) => {
      if (e.code !== 'NETWORK_ERROR') key.current = undefined
      onError(errorText(e))
    },
  })

  const columns: TableProps<DueLine>['columns'] = [
    {
      title: t('col.item'),
      key: 'item',
      render: (_v, l) => (
        <span>
          {l.description}{' '}
          {l.onThisVisit && <Tag color="blue">{t('line.thisVisit')}</Tag>}
          {l.workDone !== null && <Tag>{l.workDone ? t('line.workDone') : t('line.notDone')}</Tag>}
        </span>
      ),
    },
    { title: t('col.charge'), key: 'charge', align: 'right', render: (_v, l) => <Vnd amount={l.chargeVnd} /> },
    { title: t('col.paid'), key: 'paid', align: 'right', render: (_v, l) => <Vnd amount={l.paidVnd} /> },
    { title: t('col.deposit'), key: 'deposit', align: 'right', render: (_v, l) => <Vnd amount={l.depositVnd} /> },
    { title: t('col.left'), key: 'left', align: 'right', render: (_v, l) => <Vnd amount={l.outstandingVnd} strong /> },
    {
      title: t('col.collect'),
      key: 'collect',
      align: 'right',
      render: (_v, l) => (
        <InputNumber<number>
          aria-label={`${t('col.collect')} — ${l.description}`}
          min={0}
          max={l.outstandingVnd}
          step={10_000}
          value={amounts[l.id] ?? 0}
          onChange={(v) => setAmounts((a) => ({ ...a, [l.id]: v ?? 0 }))}
          formatter={(v) => (v === undefined ? '' : new Intl.NumberFormat('vi-VN').format(Number(v)))}
          parser={(v) => Number((v ?? '').replace(/\D/g, ''))}
          suffix="₫"
          style={{ width: 170 }}
        />
      ),
    },
  ]

  return (
    <Card title={t('invoice.title', { number: invoice.legalNumber ?? t('invoice.draft'), plan: invoice.plan })} extra={<Tag>{tb.value('status', invoice.status)}</Tag>}>
      <Table<DueLine> rowKey="id" size="small" columns={columns} dataSource={invoice.lines} pagination={false} />
      <Space wrap style={{ marginTop: 16 }}>
        <Text strong>{t('collect.total', { amount: formatVnd(total) })}</Text>
        <Select<Timing>
          aria-label={t('collect.when')}
          value={timing}
          onChange={setTiming}
          style={{ width: 180 }}
          options={TIMINGS.map((value) => ({ value, label: tb.value('timing', value) }))}
        />
        <Select<PaymentMethod>
          aria-label={t('collect.method')}
          value={method}
          onChange={setMethod}
          style={{ width: 160 }}
          options={PAYMENT_METHODS.map((value) => ({ value, label: tb.value('method', value) }))}
        />
        <Input aria-label={t('collect.reference')} placeholder={t('collect.reference')} value={reference} onChange={(e) => setReference(e.target.value)} style={{ width: 220 }} />
        <Button type="primary" loading={collect.isPending} disabled={total <= 0} onClick={() => collect.mutate()}>
          {t('collect.button')}
        </Button>
      </Space>
    </Card>
  )
}

export function CollectPage() {
  const { visitId = '' } = useParams()
  const t = useT(collectMessages)
  const queryClient = useQueryClient()
  const [notice, setNotice] = useState<Worded<CollectText> | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const due = useQuery({ queryKey: ['due', visitId], queryFn: () => collectApi.due(visitId) })

  const done = (n: Worded<CollectText>) => {
    setError(undefined)
    setNotice(n)
    void queryClient.invalidateQueries({ queryKey: ['due', visitId] })
    void queryClient.invalidateQueries({ queryKey: ['deposits'] })
  }
  const fail = (text: string) => {
    setNotice(undefined)
    setError(text)
  }

  if (due.isError) return <Alert type="error" showIcon message={errorText(due.error)} />
  if (due.data === undefined) return null
  const d = due.data

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Title level={2}>{t('title', { patient: d.patient })}</Title>
        <Paragraph>{t('intro')}</Paragraph>
        <Descriptions size="small" column={2} aria-label={t('summary.totalDue')}>
          <Descriptions.Item label={t('summary.totalDue')}>
            <Vnd amount={d.totalDueVnd} strong />
          </Descriptions.Item>
          <Descriptions.Item label={t('summary.visitBalance')}>
            <Vnd amount={d.visitBalanceVnd} />
          </Descriptions.Item>
        </Descriptions>
      </div>
      {error !== undefined && <Alert type="error" showIcon message={error} />}
      {notice !== undefined && <Alert type="success" showIcon message={notice.text(t)} />}
      {d.invoices.length === 0 && <Alert type="info" showIcon message={t('nothingDue')} />}
      {d.invoices.map((invoice) => (
        <InvoiceCollect
          key={`${invoice.id}-${String(invoice.balanceDueVnd)}`}
          invoice={invoice}
          visitId={visitId}
          onDone={done}
          onError={fail}
        />
      ))}
      <DepositsPanel personId={d.personId} lines={d.invoices.flatMap((i) => i.lines)} onDone={done} onError={fail} />
    </Space>
  )
}
