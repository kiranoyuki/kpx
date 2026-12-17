/**
 * Credit one charged line of an issued invoice (slice S6.8). The desk gives
 * the reason; the API works out the credit, which reverses exactly what the
 * line charged, VAT included. Nothing about the amount is typed here.
 */

import { Button, Input, Modal, Typography } from 'antd'
import { useState } from 'react'

import { formatVnd, type InvoiceLine } from './api'

interface Props {
  line: InvoiceLine
  pending: boolean
  onCredit: (line: InvoiceLine, reason: string) => Promise<unknown>
}

export function CreditButton({ line, pending, onCredit }: Props) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')

  return (
    <>
      <Button size="small" type="link" aria-label={`Credit ${line.description}`} onClick={() => setOpen(true)}>
        Credit
      </Button>
      <Modal
        title="Credit this line?"
        open={open}
        okText="Credit line"
        okButtonProps={{ disabled: reason.trim().length < 3, loading: pending }}
        onCancel={() => setOpen(false)}
        onOk={async () => {
          try {
            await onCredit(line, reason.trim())
            setOpen(false)
            setReason('')
          } catch {
            // The page shows the refusal; the dialog stays open to correct it.
          }
        }}
      >
        <Typography.Paragraph>
          {line.description} — a credit of {formatVnd(line.amountVnd)} is added to the invoice. The line itself stays, as
          issued.
        </Typography.Paragraph>
        <Input.TextArea
          aria-label="Reason for the credit"
          placeholder="Why the work is credited"
          maxLength={200}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Modal>
    </>
  )
}
