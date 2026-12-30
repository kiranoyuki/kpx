/**
 * One invoice: its lines and the totals the API derived from them (rule 25).
 * A draft's lines can be taken off; an issued invoice's cannot (rule 30), so
 * the button is simply not there: an issued line is corrected by a credit.
 */

import { Button, Card, Descriptions, Table, Tag } from 'antd'
import type { TableProps } from 'antd'
import type { ReactNode } from 'react'

import { useT, type Translate } from '../../shared/i18n/messages'
import { INVOICE_STATUS_COLOR, type Invoice, type InvoiceLine } from './api'
import { CreditButton } from './CreditButton'
import { billingMessages, type BillingText } from './messages'
import { Vnd } from './Vnd'

/** Once issued, the totals say where the discount came from. */
const discountLabel = (invoice: Invoice, t: Translate<BillingText>): string =>
  invoice.voucherCode !== null
    ? t('totals.discountVoucher', { code: invoice.voucherCode })
    : invoice.approvedDiscountId !== null
      ? t('totals.discountApproved')
      : t('totals.discount')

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
  const t = useT(billingMessages)
  const draft = invoice.status === 'Draft'
  const columns: TableProps<InvoiceLine>['columns'] = [
    {
      title: t('column.item'),
      key: 'item',
      render: (_, l) => (
        <>
          {l.kind === 'credit' && <Tag color="volcano">{t('line.credit')}</Tag>}
          {l.description}
        </>
      ),
    },
    { title: t('column.unitPrice'), key: 'unit', align: 'right', render: (_, l) => <Vnd amount={l.unitPriceVnd} /> },
    { title: t('column.qty'), dataIndex: 'quantity', key: 'qty', align: 'right', width: 56 },
    { title: t('column.lineTotal'), key: 'total', align: 'right', render: (_, l) => <Vnd amount={l.lineTotalVnd} /> },
    { title: t('column.discount'), key: 'discount', align: 'right', render: (_, l) => (l.discountVnd === 0 ? '—' : <Vnd amount={l.discountVnd} />) },
    { title: t(invoice.vatIncluded ? 'column.vat' : 'column.vatAdded'), key: 'vat', align: 'right', render: (_, l) => (
        <span style={{ whiteSpace: 'nowrap' }}>
          {String(l.vatRate)}% · <Vnd amount={l.vatVnd} />
        </span>
      ),
    },
    { title: t('column.amount'), key: 'amount', align: 'right', render: (_, l) => <Vnd amount={l.amountVnd} strong /> },
  ]
  if (draft && onRemove !== undefined) {
    columns.push({
      title: '',
      key: 'remove',
      width: 90,
      render: (_, l) => (
        <Button size="small" type="link" danger aria-label={t('line.removeLabel', { item: l.description })} loading={removing === l.id} onClick={() => onRemove(l)}>
          {t('line.remove')}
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
          <Tag>{t('line.credited')}</Tag>
        ) : (
          <CreditButton line={l} pending={crediting} onCredit={onCredit} />
        ),
    })
  }

  return (
    <Card
      title={
        <>
          {draft ? t('invoice.draft') : t('invoice.issued', { number: invoice.legalNumber ?? '' })}{' '}
          <Tag color={INVOICE_STATUS_COLOR[invoice.status]}>{t.value('status', invoice.status)}</Tag>
        </>
      }
    >
      <Table<InvoiceLine>
        rowKey="id"
        size="small"
        columns={columns}
        dataSource={invoice.lines}
        pagination={false}
        locale={{ emptyText: t('lines.empty') }}
      />
      <Descriptions size="small" column={4} className="k-totals" style={{ marginTop: 16 }} aria-label={t('totals.label')}>
        <Descriptions.Item label={t('totals.subtotal')}><Vnd amount={invoice.subtotalVnd} /></Descriptions.Item>
        <Descriptions.Item label={discountLabel(invoice, t)}><Vnd amount={invoice.discountVnd} /></Descriptions.Item>
        <Descriptions.Item label={t(invoice.vatIncluded ? 'totals.vat' : 'totals.vatAdded')}><Vnd amount={invoice.vatVnd} /></Descriptions.Item>
        <Descriptions.Item label={t('totals.total')}>
          <Vnd amount={invoice.totalVnd} strong />
        </Descriptions.Item>
      </Descriptions>
      {children}
    </Card>
  )
}
