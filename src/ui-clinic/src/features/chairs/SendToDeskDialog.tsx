/**
 * The chair hands the patient back to the desk (slice S11, AT04): one shared
 * ticket — what was done (required), what was deferred, what was added, what
 * happens next visit, and what still needs a person. Sending it moves the
 * patient out of the chair; the desk picks it up on the checkout screen.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Alert, Form, Input, Modal } from 'antd'
import { useState } from 'react'

import type { ApiError } from '../../shared/api/client'
import { applyFieldError, errorText, fieldIn } from '../../shared/forms/fieldErrors'
import type { Translate, Worded } from '../../shared/i18n/messages'
import { checkoutApi, type DeskNotes } from '../checkout/api'
import type { QueueEntry } from '../reception/api'
import type { chairsMessages } from './messages'

type ChairsText = typeof chairsMessages.en

const NOTES = ['actualWorkNote', 'deferredNote', 'extraWorkNote', 'nextVisitNote', 'followUpNote'] as const
type Values = Partial<Record<(typeof NOTES)[number], string>>

const blank = (s: string | undefined): string | null => (s === undefined || s.trim() === '' ? null : s.trim())

export function SendToDeskDialog({ t, entry, onClose, onDone }: {
  t: Translate<ChairsText>
  entry: QueueEntry | null
  onClose: () => void
  onDone: (notice: Worded<ChairsText>) => void
}) {
  const queryClient = useQueryClient()
  const [form] = Form.useForm<Values>()
  const [error, setError] = useState<string | undefined>(undefined)

  const send = useMutation<unknown, ApiError, Values>({
    mutationFn: (v) => {
      const body: DeskNotes = {
        actualWorkNote: v.actualWorkNote?.trim() ?? '',
        deferredNote: blank(v.deferredNote),
        extraWorkNote: blank(v.extraWorkNote),
        nextVisitNote: blank(v.nextVisitNote),
        followUpNote: blank(v.followUpNote),
      }
      return checkoutApi.sendToDesk((entry as QueueEntry).visitId, body)
    },
    onSuccess: () => {
      const patient = (entry as QueueEntry).patient
      void queryClient.invalidateQueries({ queryKey: ['visit-queue'] })
      onDone({ text: (tr) => tr('desk.sent', { patient }) })
    },
    onError: (e) => {
      if (!applyFieldError(form, e, fieldIn(NOTES))) setError(errorText(e))
    },
  })

  return (
    <Modal
      title={entry === null ? '' : t('desk.title', { patient: entry.patient })}
      open={entry !== null}
      onCancel={onClose}
      afterClose={() => {
        form.resetFields()
        setError(undefined)
      }}
      onOk={() => form.submit()}
      okText={t('desk.send')}
      confirmLoading={send.isPending}
      forceRender
    >
      <Form<Values> form={form} layout="vertical" name="send-to-desk" onFinish={(v) => send.mutate(v)}>
        <Form.Item
          name="actualWorkNote"
          label={t('desk.actual')}
          rules={[{ required: true, whitespace: true, message: t('desk.ruleActual') }]}
        >
          <Input.TextArea rows={2} />
        </Form.Item>
        {(['deferredNote', 'extraWorkNote', 'nextVisitNote', 'followUpNote'] as const).map((name) => (
          <Form.Item key={name} name={name} label={t(`desk.${name}`)}>
            <Input.TextArea rows={1} autoSize />
          </Form.Item>
        ))}
      </Form>
      {error !== undefined && <Alert type="error" showIcon message={error} />}
    </Modal>
  )
}
