/**
 * One invoice: its lines and the totals the API derived from them (rule 25).
 * A draft's lines can be taken off; an issued invoice's cannot (rule 30), so
 * the button is simply not there: an issued line is corrected by a credit.
 */

import { Button, Card, Descriptions, Table, Tag } from 'antd'
import type { TableProps } from 'antd'
import type { ReactNode } from 'react'

import { INVOICE_STATUS_COLOR, type Invoice, type InvoiceLine } from './api'
import { CreditButton } from './CreditButton'
import { Vnd } from './Vnd'

/** Once issued, the totals say where the discount came from. */
const discountLabel = (invoice: Invoice): string =>
  invoice.voucherCode !== null
    ? `Discount (voucher ${invoice.voucherCode})`
    : invoice.approvedDiscountId !== null
      ? 'Discount (approved)'
      : 'Discount'

interface Props {
  invoice: Invoice
  onRemove?: (line: InvoiceLine) => void
  removing?: string
  /** On an issued invoice: credit a charged line (S6.8). */
  onCredit?: (line: InvoiceLine, reason: string) => Promise<unknown>
  crediting?: boolean
  /** Panels the later steps add under the totals: issue, payment. */
  children?: ReactNode
}

export function InvoiceCard({ invoice, onRemove, removing, onCredit, crediting = false, children }: Props) {
  const draft = invoice.status === 'Draft'
  const columns: TableProps<InvoiceLine>['columns'] = [
    {
      title: 'Item',
      key: 'item',
      render: (_, l) => (
        <>
          {l.kind === 'credit' && <Tag color="volcano">credit</Tag>}
          {l.description}
        </>
      ),
    },
    { title: 'Unit price', key: 'unit', align: 'right', render: (_, l) => <Vnd amount={l.unitPriceVnd} /> },
    { title: 'Qty', dataIndex: 'quantity', key: 'qty', align: 'right', width: 56 },
    { title: 'Line total', key: 'total', align: 'right', render: (_, l) => <Vnd amount={l.lineTotalVnd} /> },
    { title: 'Discount', key: 'discount', align: 'right', render: (_, l) => (l.discountVnd === 0 ? '—' : <Vnd amount={l.discountVnd} />) },
    { title: 'VAT', key: 'vat', align: 'right', render: (_, l) => (
        <span style={{ whiteSpace: 'nowrap' }}>
          {String(l.vatRate)}% · <Vnd amount={l.vatVnd} />
        </span>
      ),
    },
    { title: 'Amount', key: 'amount', align: 'right', render: (_, l) => <Vnd amount={l.amountVnd} strong /> },
  ]
  if (draft && onRemove !== undefined) {
    columns.push({
      title: '',
      key: 'remove',
      width: 90,
      render: (_, l) => (
        <Button size="small" type="link" danger aria-label={`Remove ${l.description}`} loading={removing === l.id} onClick={() => onRemove(l)}>
          Remove
        </Button>
      ),
    })
  }

  if (!draft && onCredit !== undefined) {
    const credited = new Set(invoice.lines.map((l) => l.creditsLineId))
    columns.push({
      title: '',
      key: 'credit',
      width: 90,
      render: (_, l) =>
        l.kind === 'credit' ? null : credited.has(l.id) ? (
          <Tag>credited</Tag>
        ) : (
          <CreditButton line={l} pending={crediting} onCredit={onCredit} />
        ),
    })
  }

  return (
    <Card
      title={
        <>
          {draft ? 'Draft invoice' : `Invoice ${invoice.legalNumber ?? ''}`}{' '}
          <Tag color={INVOICE_STATUS_COLOR[invoice.status]}>{invoice.status}</Tag>
        </>
      }
    >
      <Table<InvoiceLine>
        rowKey="id"
        size="small"
        columns={columns}
        dataSource={invoice.lines}
        pagination={false}
        locale={{ emptyText: 'No lines yet — add completed work from the list above' }}
      />
      <Descriptions size="small" column={4} style={{ marginTop: 16 }} aria-label="Invoice totals">
        <Descriptions.Item label="Subtotal"><Vnd amount={invoice.subtotalVnd} /></Descriptions.Item>
        <Descriptions.Item label={discountLabel(invoice)}><Vnd amount={invoice.discountVnd} /></Descriptions.Item>
        <Descriptions.Item label="VAT"><Vnd amount={invoice.vatVnd} /></Descriptions.Item>
        <Descriptions.Item label="Total">
          <Vnd amount={invoice.totalVnd} strong />
        </Descriptions.Item>
      </Descriptions>
      {children}
    </Card>
  )
}
