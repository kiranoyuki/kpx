/**
 * The desk quote (TT04): today's items, the total, what is due today and the
 * future installments. Every figure comes from the API — the panel only
 * chooses which items are "today" and formats đồng.
 */

import { useQuery } from '@tanstack/react-query'
import { Alert, Card, Checkbox, Col, Row, Statistic, Table, Tag, Typography } from 'antd'
import type { TableProps } from 'antd'
import { useState } from 'react'

import type { ApiError } from '../api/client'
import { formatVnd, planningApi, type ProposalQuote, type QuotedItem } from '../api/planning'

const { Title, Text } = Typography

export function QuotePanel({ planId }: { planId: string }) {
  const [today, setToday] = useState<string[]>([])

  const quote = useQuery<ProposalQuote, ApiError>({
    queryKey: ['quote', planId, today],
    queryFn: () => planningApi.quote(planId, today),
  })

  const data = quote.data
  const serviceOf = (procedureId: string) =>
    data?.items.find((item) => item.procedureId === procedureId)?.service ?? procedureId

  const columns: TableProps<QuotedItem>['columns'] = [
    {
      title: 'Today',
      key: 'today',
      render: (_, item) => (
        <Checkbox
          aria-label={`Today: ${item.service}`}
          checked={today.includes(item.procedureId)}
          onChange={(event) =>
            setToday((current) =>
              event.target.checked
                ? [...current, item.procedureId]
                : current.filter((id) => id !== item.procedureId),
            )
          }
        />
      ),
    },
    { title: '#', dataIndex: 'sequence', key: 'sequence' },
    {
      title: 'Item',
      key: 'item',
      render: (_, item) => (item.material === null ? item.service : `${item.service} — ${item.material}`),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (value: string) => <Tag color={value === 'Accepted' ? 'green' : 'blue'}>{value}</Tag>,
    },
    {
      title: 'Unit price',
      dataIndex: 'unitPriceVnd',
      key: 'unitPriceVnd',
      render: (value: number | null) => (value === null ? <Text type="warning">no price</Text> : formatVnd(value)),
    },
    {
      title: 'Qty',
      key: 'quantity',
      render: (_, item) => (item.quantityAssumed ? `${String(item.quantity)} (teeth not charted)` : item.quantity),
    },
    { title: 'Sessions', dataIndex: 'plannedSessions', key: 'plannedSessions' },
    {
      title: 'VAT',
      dataIndex: 'vatBasisPoints',
      key: 'vat',
      render: (bp: number) => `${String(bp / 100)}%`,
    },
    { title: 'Amount', dataIndex: 'amountVnd', key: 'amountVnd', render: (v: number) => formatVnd(v) },
    {
      title: 'Due today',
      dataIndex: 'dueTodayVnd',
      key: 'dueTodayVnd',
      render: (v: number) => (v === 0 ? '—' : <Text strong>{formatVnd(v)}</Text>),
    },
  ]

  return (
    <Card aria-label="Desk quote">
      <Title level={4} style={{ marginTop: 0 }}>
        Desk quote
      </Title>
      {data !== undefined &&
        (data.approved ? (
          <Alert
            type="success"
            showIcon
            style={{ marginBottom: 16 }}
            title={`Approved plan version (Active) · ${data.paymentMode === 'Upfront' ? 'Upfront: each item is paid in full at acceptance' : 'Per session: each item is paid session by session'} · priced ${data.pricedOn}`}
          />
        ) : (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 16 }}
            title={`This plan is ${data.planStatus}, not the approved version — figures are indicative only.`}
          />
        ))}
      {quote.isError && <Alert type="error" showIcon title={`${quote.error.code}: ${quote.error.message}`} />}
      <Table<QuotedItem>
        rowKey="procedureId"
        size="small"
        columns={columns}
        dataSource={data?.items ?? []}
        loading={quote.isFetching}
        pagination={false}
        locale={{ emptyText: 'Nothing Proposed or Accepted to quote' }}
      />
      <Row gutter={24} style={{ marginTop: 16 }}>
        <Col>
          <Statistic title="Total" value={formatVnd(data?.totalVnd ?? 0)} />
        </Col>
        <Col>
          <Statistic title="Due today" value={formatVnd(data?.dueTodayVnd ?? 0)} styles={{ content: { color: '#1677ff' } }} />
        </Col>
        <Col>
          <Statistic title="Future installments" value={formatVnd(data?.futureVnd ?? 0)} />
        </Col>
      </Row>
      {(data?.futureInstallments.length ?? 0) > 0 && (
        <div style={{ marginTop: 16, maxWidth: 560 }} aria-label="Future installments">
          <Text strong>Future installments</Text>
          {(data?.futureInstallments ?? []).map((installment) => (
            <div
              key={`${installment.procedureId}-${String(installment.index)}`}
              style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #f0f0f0' }}
            >
              <span>
                {serviceOf(installment.procedureId)} —{' '}
                {data?.paymentMode === 'Upfront'
                  ? 'at acceptance'
                  : `session ${String(installment.index)} of ${String(installment.of)}`}
              </span>
              <span>{formatVnd(installment.amountVnd)}</span>
            </div>
          ))}
        </div>
      )}
      <Text type="secondary" style={{ display: 'block', marginTop: 12 }}>
        List price plus VAT. Discounts and vouchers are applied at invoicing (billing).
      </Text>
    </Card>
  )
}
