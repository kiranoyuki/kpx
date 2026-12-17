/**
 * Issue a draft (slice S6.6). The desk can enter the patient's voucher; the API
 * previews which discount applies today (a voucher or an approved discount,
 * whichever takes more off) and the totals that result. Issuing sends exactly
 * that discount, so the patient pays the figure they were shown.
 *
 * Issuing takes a legal number, so it is confirmed first and sent with an
 * Idempotency-Key. The key belongs to one press of "Issue": if the network
 * drops, pressing again reuses it, so the invoice cannot be issued twice.
 */

import { useMutation, useQuery } from '@tanstack/react-query'
import { Alert, Button, Descriptions, Divider, Input, Popconfirm, Space, Typography } from 'antd'
import { useRef, useState } from 'react'

import type { ApiError } from '../../shared/api/client'
import { billingApi, describeTerms, type DiscountSource, type Invoice } from './api'
import { Vnd } from './Vnd'

const { Text } = Typography

const VOUCHER_PROBLEM: Record<string, string> = {
  PROMOTION_NOT_FOUND: 'No voucher has this code.',
  PROMOTION_NOT_REDEEMABLE: 'This voucher cannot be used today: it is switched off, outside its dates, or used up.',
}

const sourceText = (s: DiscountSource): string =>
  s.kind === 'voucher' ? `Voucher ${s.code ?? ''} (${describeTerms(s.terms)})` : `Approved discount (${describeTerms(s.terms)})`

interface Props {
  invoice: Invoice
  onIssued: (issued: Invoice) => void
  onError: (error: ApiError) => void
}

export function IssuePanel({ invoice, onIssued, onError }: Props) {
  const [voucherCode, setVoucherCode] = useState('')
  const key = useRef<string | undefined>(undefined)

  const preview = useQuery({
    // The totals are in the key so a line added or removed refreshes the preview.
    queryKey: ['issue-preview', invoice.id, voucherCode, invoice.subtotalVnd],
    queryFn: () => billingApi.issuePreview(invoice.id, voucherCode),
  })

  const issue = useMutation<Invoice, ApiError>({
    mutationFn: () => {
      key.current ??= crypto.randomUUID()
      return billingApi.issue(invoice.id, { voucherCode: voucherCode === '' ? null : voucherCode, discountVnd: preview.data?.discountVnd ?? 0 }, key.current)
    },
    onSuccess: (issued) => {
      key.current = undefined
      onIssued(issued)
    },
    onError: async (error) => {
      // A refusal is an answer: the next press is a new request. A lost
      // connection is not, so the key is kept for the retry.
      if (error.code !== 'NETWORK_ERROR') key.current = undefined
      onError(error)
      await preview.refetch()
    },
  })

  const p = preview.data
  const others = p?.options.filter((o) => o.id !== p.chosen?.id) ?? []
  const problem = p?.voucher?.problem ?? null
  return (
    <section aria-label="Issue invoice">
      <Divider titlePlacement="start">Issue</Divider>
      <Space orientation="vertical" style={{ width: '100%' }}>
        <Input.Search
          aria-label="Voucher code"
          placeholder="Voucher code, if the patient has one"
          allowClear
          enterButton="Apply"
          style={{ maxWidth: 420 }}
          onSearch={(value) => setVoucherCode(value.trim())}
        />
        {problem !== null && (
          <Alert type="warning" showIcon title={`${p?.voucher?.code ?? ''}: ${VOUCHER_PROBLEM[problem] ?? problem}`} />
        )}
        {p !== undefined && (
          <Descriptions size="small" column={4} aria-label="Totals if issued now">
            <Descriptions.Item label="Discount applied" span={4}>
              {p.chosen === null ? <Text type="secondary">None</Text> : sourceText(p.chosen)}
              {others.length > 0 && (
                // A leading space is dropped inside the flex cell, so the gap is a margin.
                <Text type="secondary" style={{ marginLeft: 6 }}>
                  — also valid, not used: {others.map(sourceText).join(', ')}
                </Text>
              )}
            </Descriptions.Item>
            <Descriptions.Item label="Subtotal"><Vnd amount={p.subtotalVnd} /></Descriptions.Item>
            <Descriptions.Item label="Discount"><Vnd amount={p.discountVnd} /></Descriptions.Item>
            <Descriptions.Item label="VAT"><Vnd amount={p.vatVnd} /></Descriptions.Item>
            <Descriptions.Item label="Total to pay"><Vnd amount={p.totalVnd} strong /></Descriptions.Item>
          </Descriptions>
        )}
        <Popconfirm
          title="Issue this invoice?"
          description="It takes the next legal number, and its lines can no longer change."
          okText="Issue"
          onConfirm={() => issue.mutate()}
          disabled={p === undefined || invoice.lines.length === 0 || problem !== null}
        >
          <Button type="primary" loading={issue.isPending} disabled={p === undefined || invoice.lines.length === 0 || problem !== null}>
            Issue invoice
          </Button>
        </Popconfirm>
        {problem !== null && <Text type="secondary">Clear the voucher code to issue without it.</Text>}
      </Space>
    </section>
  )
}
