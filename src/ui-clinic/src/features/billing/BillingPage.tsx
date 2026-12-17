/**
 * Billing (slice S6): the desk turns completed work into an invoice.
 *
 * Pick the patient and plan; the page lists the plan's invoices and the work
 * ready to bill, each piece already priced by the API. A draft invoice takes
 * lines and gives them back, then is issued with its discount and legal
 * number, then paid; every figure on it — price, quantity, discount, VAT,
 * totals, balance — comes from the API, which owns the arithmetic (rules 22,
 * 25, 29 and 33).
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Empty, Select, Space, Table, Tag, Typography } from 'antd'
import type { TableProps } from 'antd'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import type { ApiError } from '../../shared/api/client'
import { errorText } from '../../shared/forms/fieldErrors'
import { peopleApi } from '../people/api'
import { planningApi } from '../planning/api'
import { billingApi, formatClinicTime, formatVnd, INVOICE_STATUS_COLOR, PAYMENT_METHOD_LABEL, type BillableItem, type Invoice, type InvoiceLine, type PlanBilling } from './api'
import { InvoiceCard } from './InvoiceCard'
import { IssuePanel } from './IssuePanel'
import { PaymentPanel } from './PaymentPanel'
import { Vnd } from './Vnd'

const { Title, Paragraph, Text } = Typography

type InvoiceRow = PlanBilling['invoices'][number]

export function BillingPage() {
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const personId = params.get('person') ?? undefined
  const planId = params.get('plan') ?? undefined
  const chosenInvoice = params.get('invoice') ?? undefined
  const [notice, setNotice] = useState<string | undefined>()
  const [pageError, setPageError] = useState<string | undefined>()

  const select = (next: { person?: string; plan?: string; invoice?: string }) => {
    const search = new URLSearchParams()
    for (const [key, value] of Object.entries(next)) if (value !== undefined) search.set(key, value)
    setParams(search)
  }

  const patients = useQuery({ queryKey: ['patients', 'billing-options'], queryFn: () => peopleApi.patients('') })
  const plans = useQuery({
    queryKey: ['plans', personId],
    queryFn: () => planningApi.plans(personId ?? ''),
    enabled: personId !== undefined,
  })
  const billing = useQuery({
    queryKey: ['billing', planId],
    queryFn: () => billingApi.planBilling(planId ?? ''),
    enabled: planId !== undefined,
  })
  const draft = billing.data?.invoices.find((i) => i.status === 'Draft')
  const invoiceId = chosenInvoice ?? draft?.id ?? billing.data?.invoices[0]?.id
  const invoice = useQuery({
    queryKey: ['invoice', invoiceId],
    queryFn: () => billingApi.invoice(invoiceId ?? ''),
    enabled: invoiceId !== undefined,
  })

  const succeed = async (message: string, next?: Invoice) => {
    setNotice(message)
    setPageError(undefined)
    if (next !== undefined) queryClient.setQueryData(['invoice', next.id], next)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['billing'] }),
      queryClient.invalidateQueries({ queryKey: ['invoice'] }),
    ])
  }
  const fail = (error: ApiError) => setPageError(errorText(error))

  const openDraft = useMutation<Invoice, ApiError>({
    mutationFn: () => billingApi.openInvoice(planId ?? ''),
    onSuccess: async (opened) => {
      select({ person: personId, plan: planId, invoice: opened.id })
      await succeed('Draft invoice opened — add the work to bill', opened)
    },
    onError: fail,
  })

  const addLine = useMutation<Invoice, ApiError, BillableItem>({
    mutationFn: (item) =>
      billingApi.addLine(draft?.id ?? '', item.sessionId !== null ? { sessionId: item.sessionId } : { procedureId: item.procedureId }),
    onSuccess: async (next, item) => succeed(`Added ${item.description} — invoice total ${formatVnd(next.totalVnd)}`, next),
    onError: fail,
  })

  const removeLine = useMutation<Invoice, ApiError, InvoiceLine>({
    mutationFn: (line) => billingApi.removeLine(invoiceId ?? '', line.id),
    onSuccess: async (next, line) => succeed(`Removed ${line.description}`, next),
    onError: fail,
  })

  const creditLine = useMutation<Invoice, ApiError, { line: InvoiceLine; reason: string }>({
    mutationFn: ({ line, reason }) => billingApi.creditLine(invoiceId ?? '', line.id, reason),
    onSuccess: async (next, { line }) => {
      const owed = next.owedToPatientVnd > 0 ? ` — ${formatVnd(next.owedToPatientVnd)} now owed to the patient` : ''
      await succeed(`Credited ${line.description}${owed}`, next)
    },
    onError: fail,
  })

  const invoiceColumns: TableProps<InvoiceRow>['columns'] = [
    { title: 'Number', key: 'number', render: (_, i) => i.legalNumber ?? <Text type="secondary">(draft)</Text> },
    { title: 'Status', key: 'status', render: (_, i) => <Tag color={INVOICE_STATUS_COLOR[i.status]}>{i.status}</Tag> },
    { title: 'Issued', key: 'issued', render: (_, i) => (i.issuedAt === null ? '—' : formatClinicTime(i.issuedAt)) },
    { title: 'Total', key: 'total', align: 'right', render: (_, i) => <Vnd amount={i.totalVnd} /> },
  ]

  const billableColumns: TableProps<BillableItem>['columns'] = [
    { title: 'Work', dataIndex: 'description', key: 'work' },
    { title: 'Line total', key: 'total', align: 'right', render: (_, b) => (b.lineTotalVnd === null ? '—' : <Vnd amount={b.lineTotalVnd} />) },
    { title: 'VAT', key: 'vat', align: 'right', render: (_, b) => (b.vatVnd === null ? '—' : <Vnd amount={b.vatVnd} />) },
    { title: 'Amount', key: 'amount', align: 'right', render: (_, b) => (b.amountVnd === null ? '—' : <Vnd amount={b.amountVnd} />) },
    {
      title: '',
      key: 'add',
      width: 170,
      render: (_, b) =>
        b.problem !== null ? (
          <Tag color="orange">{b.problem}</Tag>
        ) : (
          <Button
            size="small"
            aria-label={`Add ${b.description}`}
            disabled={draft === undefined}
            loading={addLine.isPending && addLine.variables.procedureId === b.procedureId && addLine.variables.sessionId === b.sessionId}
            onClick={() => addLine.mutate(b)}
          >
            Add to invoice
          </Button>
        ),
    },
  ]

  const data = billing.data
  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      <Card>
        <Title level={3} style={{ marginTop: 0 }}>
          Billing
        </Title>
        <Paragraph type="secondary">
          Completed work becomes invoice lines. Prices, quantities, VAT and totals are worked out by the system from the
          price list and the chart.
        </Paragraph>
        <Space wrap>
          <Select
            aria-label="Patient"
            style={{ width: 260 }}
            placeholder="Choose a patient"
            showSearch
            optionFilterProp="label"
            value={personId}
            loading={patients.isFetching}
            options={(patients.data?.patients ?? []).map((p) => ({ value: p.id, label: p.fullName }))}
            onChange={(value: string) => select({ person: value })}
          />
          {personId !== undefined && (
            <Select
              aria-label="Plan"
              style={{ width: 380 }}
              placeholder="Choose a treatment plan"
              value={planId}
              loading={plans.isFetching}
              options={(plans.data?.plans ?? []).map((p) => ({ value: p.id, label: `${p.title} · ${p.paymentMode} · ${p.status}` }))}
              onChange={(value: string) => select({ person: personId, plan: value })}
            />
          )}
        </Space>
      </Card>

      {notice !== undefined && <Alert type="success" showIcon closable title={notice} onClose={() => setNotice(undefined)} />}
      {pageError !== undefined && <Alert type="error" showIcon closable title={pageError} onClose={() => setPageError(undefined)} />}

      {planId === undefined && <Empty description="Choose a patient and a treatment plan" />}

      {data !== undefined && (
        <>
          <Card
            title={`Invoices — ${data.plan.title}`}
            extra={
              <Button type="primary" disabled={draft !== undefined} loading={openDraft.isPending} onClick={() => openDraft.mutate()}>
                Open draft invoice
              </Button>
            }
          >
            <Table<InvoiceRow>
              rowKey="id"
              size="small"
              columns={invoiceColumns}
              dataSource={data.invoices}
              pagination={false}
              rowClassName={(i) => (i.id === invoiceId ? 'ant-table-row-selected' : '')}
              onRow={(i) => ({ onClick: () => select({ person: personId, plan: planId, invoice: i.id }), style: { cursor: 'pointer' } })}
              locale={{ emptyText: 'No invoices on this plan yet' }}
            />
          </Card>

          <Card title={data.plan.paymentMode === 'Upfront' ? 'Agreed work to bill up front' : 'Completed work to bill'}>
            {draft === undefined && data.billable.length > 0 && (
              <Paragraph type="secondary">Open a draft invoice to add this work.</Paragraph>
            )}
            <Table<BillableItem>
              rowKey={(b) => b.sessionId ?? b.procedureId}
              size="small"
              columns={billableColumns}
              dataSource={data.billable}
              pagination={false}
              locale={{ emptyText: 'Nothing waiting to be billed' }}
            />
          </Card>

          {invoice.data !== undefined && (
            <InvoiceCard
              invoice={invoice.data}
              onRemove={(line) => removeLine.mutate(line)}
              removing={removeLine.isPending ? removeLine.variables.id : undefined}
              onCredit={(line, reason) => creditLine.mutateAsync({ line, reason })}
              crediting={creditLine.isPending}
            >
              {invoice.data.status === 'Draft' && (
                <IssuePanel
                  invoice={invoice.data}
                  onIssued={async (issued) => {
                    select({ person: personId, plan: planId, invoice: issued.id })
                    await succeed(`Issued ${issued.legalNumber ?? ''} — total ${formatVnd(issued.totalVnd)}`, issued)
                  }}
                  onError={fail}
                />
              )}
              {invoice.data.status !== 'Draft' && invoice.data.status !== 'Voided' && (
                <PaymentPanel
                  key={invoice.data.id}
                  invoice={invoice.data}
                  onRecorded={async (next, payment, kind) => {
                    const how = PAYMENT_METHOD_LABEL[payment.method].toLowerCase()
                    const what = kind === 'refund' ? 'Refunded' : 'Recorded'
                    await succeed(`${what} ${formatVnd(payment.amountVnd)} by ${how} — invoice ${next.status}`, next)
                  }}
                  onError={fail}
                />
              )}
            </InvoiceCard>
          )}
        </>
      )}
    </Space>
  )
}
