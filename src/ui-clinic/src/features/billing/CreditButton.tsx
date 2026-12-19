/**
 * Credit one charged line of an issued invoice (slice S6.8). The desk gives
 * the reason; the API works out the credit, which reverses exactly what the
 * line charged, VAT included. Nothing about the amount is typed here.
 */

import { Button, Input, Modal, Typography } from 'antd'
import { useState } from 'react'

import { useT } from '../../shared/i18n/messages'
import { formatVnd, type InvoiceLine } from './api'
import { billingMessages } from './messages'

interface Props {
  line: InvoiceLine
  pending: boolean
  onCredit: (line: InvoiceLine, reason: string) => Promise<unknown>
}

export function CreditButton({ line, pending, onCredit }: Props) {
  const t = useT(billingMessages)
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')

  return (
    <>
      <Button size="small" type="link" aria-label={t('credit.label', { item: line.description })} onClick={() => setOpen(true)}>
        {t('credit.button')}
      </Button>
      <Modal
        title={t('credit.title')}
        open={open}
        okText={t('credit.ok')}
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
        <Typography.Paragraph>{t('credit.text', { item: line.description, amount: formatVnd(line.amountVnd) })}</Typography.Paragraph>
        <Input.TextArea
          aria-label={t('credit.reason')}
          placeholder={t('credit.reasonPlaceholder')}
          maxLength={200}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Modal>
    </>
  )
}
