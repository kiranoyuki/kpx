/**
 * Correct a completed session's note after the doctor reads it back (slice
 * S13, ruling 2). The treating doctor is shown, never offered as a field: who
 * did the work is a clinical fact (rule 130). The reason is required, and the
 * trail keeps what the note said before.
 */

import { useMutation } from '@tanstack/react-query'
import { Alert, Descriptions, Form, Input, Modal, Typography } from 'antd'

import { useActingUser } from '../../shared/api/actingUser'
import type { ApiError } from '../../shared/api/client'
import { applyFieldError, errorText, fieldIn } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import { clinicalApi, type ChartProcedure, type ChartSession } from './api'
import { trailMessages } from './trailMessages'

const FIELDS = ['progressNote', 'nextStepNote', 'reason'] as const

interface CorrectValues {
  progressNote?: string
  nextStepNote?: string
  reason?: string
}

export interface Correcting {
  procedure: ChartProcedure
  session: ChartSession
}

export function CorrectSessionModal({
  correcting,
  onClose,
  onCorrected,
}: {
  correcting: Correcting | undefined
  onClose: () => void
  onCorrected: (sessionNumber: number) => Promise<void>
}) {
  const t = useT(trailMessages)
  const actingUser = useActingUser()
  const [form] = Form.useForm<CorrectValues>()

  const correct = useMutation<unknown, ApiError, CorrectValues>({
    mutationFn: (values) => {
      if (correcting === undefined) throw new Error('no session chosen')
      return clinicalApi.correctSession(correcting.session.id, {
        progressNote: values.progressNote?.trim() || null,
        nextStepNote: values.nextStepNote?.trim() || null,
        reason: values.reason?.trim() ?? '',
      })
    },
    onSuccess: async () => {
      if (correcting !== undefined) await onCorrected(correcting.session.sessionNumber)
    },
    onError: (error) => {
      applyFieldError(form, error, fieldIn(FIELDS))
    },
  })

  const session = correcting?.session
  return (
    <Modal
      open={correcting !== undefined}
      title={correcting === undefined ? '' : t('correct.title', { n: correcting.session.sessionNumber, service: correcting.procedure.service })}
      okText={t('correct.ok')}
      confirmLoading={correct.isPending}
      onOk={() => form.submit()}
      onCancel={onClose}
      afterOpenChange={(open) => {
        if (!open) correct.reset()
      }}
      destroyOnHidden
    >
      <Typography.Paragraph type="secondary">{t('correct.intro')}</Typography.Paragraph>
      <Descriptions size="small" column={1} style={{ marginBottom: 12 }}>
        <Descriptions.Item label={t('dictation.performer')}>
          {session?.performedByName} <Typography.Text type="secondary">— {t('dictation.performerHelp')}</Typography.Text>
        </Descriptions.Item>
        <Descriptions.Item label={t('dictation.typist')}>{actingUser.name}</Descriptions.Item>
      </Descriptions>
      <Form<CorrectValues>
        form={form}
        layout="vertical"
        initialValues={{ progressNote: session?.progressNote ?? '', nextStepNote: session?.nextStepNote ?? '' }}
        onFinish={(values) => correct.mutate(values)}
      >
        <Form.Item label={t('correct.progress')} name="progressNote">
          <Input.TextArea rows={2} aria-label={t('correct.progress')} />
        </Form.Item>
        <Form.Item label={t('correct.nextStep')} name="nextStepNote">
          <Input.TextArea rows={2} aria-label={t('correct.nextStep')} />
        </Form.Item>
        <Form.Item label={t('correct.reason')} name="reason" rules={[{ required: true, whitespace: true, message: t('correct.ruleReason') }]}>
          <Input aria-label={t('correct.reason')} />
        </Form.Item>
      </Form>
      {correct.isError && fieldIn(FIELDS)(correct.error.field ?? '') === undefined && <Alert type="error" showIcon title={errorText(correct.error)} />}
    </Modal>
  )
}
