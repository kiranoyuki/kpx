/**
 * A mid-visit change of doctor or assistant (slice S8.5). The desk asks
 * someone to take over; the request shows on the patient's queue row until
 * the incoming person accepts it (they become responsible) or declines it
 * with a reason (the outgoing person stays in charge). Only the incoming
 * person sees Accept and Decline; the API checks it again (`STAFF_CHANGE_NOT_INCOMING`).
 */

import { useMutation, useQuery } from '@tanstack/react-query'
import { Alert, Button, Form, Input, Modal, Radio, Select, Tag, Typography } from 'antd'
import { useState } from 'react'

import { useActingUser } from '../../shared/api/actingUser'
import type { ApiError } from '../../shared/api/client'
import { applyFieldError, errorText } from '../../shared/forms/fieldErrors'
import type { Translate, Worded } from '../../shared/i18n/messages'
import { receptionApi, type PendingStaffChange, type QueueEntry } from './api'
import type { receptionMessages } from './messages'

type ReceptionText = typeof receptionMessages.en
type T = Translate<ReceptionText>

const { Text } = Typography

export type StaffChangeTarget =
  | { kind: 'request'; entry: QueueEntry }
  | { kind: 'decline'; entry: QueueEntry; change: PendingStaffChange }

interface RequestValues {
  sRole: string
  sFrom: string
  sTo: string
  sReason: string
  sPending?: string
}

const FIELD_FOR: Record<string, keyof RequestValues> = { role: 'sRole', fromStaffId: 'sFrom', toStaffId: 'sTo', reason: 'sReason' }

/** One pending change on a queue row, with the incoming person's answers. */
export function StaffChangeLine({ t, entry, change, onDecline, onDone, onError }: {
  t: T
  entry: QueueEntry
  change: PendingStaffChange
  onDecline: (target: StaffChangeTarget) => void
  onDone: (notice: Worded<ReceptionText>) => void
  onError: (text: string) => void
}) {
  const me = useActingUser()
  const accept = useMutation<unknown, ApiError>({
    mutationFn: () => receptionApi.acceptStaffChange(change.id),
    onSuccess: () => onDone({ text: (tr) => tr('staff.accepted', { to: change.to, patient: entry.patient }) }),
    onError: (e) => onError(errorText(e)),
  })
  return (
    <div>
      <Tag color="purple">{t('staff.pending', { role: t.value('role', change.role) })}</Tag>
      <Text type="secondary">{t('staff.fromTo', { from: change.from, to: change.to })}</Text>
      {me.id === change.toUserId && (
        <>
          <Button size="small" type="link" loading={accept.isPending} onClick={() => accept.mutate()}>
            {t('staff.accept')}
          </Button>
          <Button size="small" type="link" onClick={() => onDecline({ kind: 'decline', entry, change })}>
            {t('staff.decline')}
          </Button>
        </>
      )}
      <br />
      <Text type="secondary" italic>{change.reason}</Text>
    </div>
  )
}

export function StaffChangeDialogs({ t, target, onClose, onDone }: {
  t: T
  target: StaffChangeTarget | null
  onClose: () => void
  onDone: (notice: Worded<ReceptionText>) => void
}) {
  const [form] = Form.useForm<RequestValues>()
  const [declineForm] = Form.useForm<{ sDecline: string }>()
  const [error, setError] = useState<string | undefined>(undefined)
  const role = Form.useWatch('sRole', form)
  const options = useQuery({ queryKey: ['visit-options'], queryFn: () => receptionApi.options() })
  const staff = (options.data?.handoverStaff ?? []).filter((s) => s.role === role)
  const staffOptions = staff.map((s) => ({ value: s.staffId, label: s.fullName }))

  const request = useMutation<unknown, ApiError, RequestValues>({
    mutationFn: (v) =>
      receptionApi.requestStaffChange((target as StaffChangeTarget).entry.visitId, {
        role: v.sRole, fromStaffId: v.sFrom, toStaffId: v.sTo, reason: v.sReason.trim(),
        pendingNote: v.sPending?.trim() ? v.sPending.trim() : null,
      }),
    onSuccess: (_r, v) => {
      const to = staff.find((s) => s.staffId === v.sTo)?.fullName ?? v.sTo
      const patient = (target as StaffChangeTarget).entry.patient
      onDone({ text: (tr) => tr('staff.requested', { to, patient }) })
    },
    onError: (e) => setError(applyFieldError(form, e, (f) => FIELD_FOR[f], errorText(e)) ? undefined : errorText(e)),
  })

  const decline = useMutation<unknown, ApiError, { sDecline: string }>({
    mutationFn: (v) => {
      const { change } = target as Extract<StaffChangeTarget, { kind: 'decline' }>
      return receptionApi.declineStaffChange(change.id, v.sDecline.trim())
    },
    onSuccess: () => {
      const { change } = target as Extract<StaffChangeTarget, { kind: 'decline' }>
      onDone({ text: (tr) => tr('staff.declined', { from: change.from }) })
    },
    onError: (e) => setError(errorText(e)),
  })

  const reset = () => {
    setError(undefined)
    form.resetFields()
    declineForm.resetFields()
  }

  return (
    <>
      <Modal
        title={target?.kind === 'request' ? t('staff.title', { patient: target.entry.patient }) : ''}
        open={target?.kind === 'request'}
        onCancel={onClose}
        afterClose={reset}
        onOk={() => form.submit()}
        okText={t('staff.ok')}
        confirmLoading={request.isPending}
        forceRender
      >
        <Form<RequestValues> form={form} layout="vertical" initialValues={{ sRole: 'Doctor' }} onFinish={(v) => request.mutate(v)}>
          <Form.Item label={t('staff.role')} name="sRole">
            <Radio.Group
              optionType="button"
              options={['Doctor', 'Assistant'].map((r) => ({ value: r, label: t.value('role', r) }))}
              onChange={() => form.setFieldsValue({ sFrom: undefined, sTo: undefined })}
            />
          </Form.Item>
          <Form.Item label={t('staff.from')} name="sFrom" rules={[{ required: true, message: t('staff.ruleFrom') }]}>
            <Select showSearch optionFilterProp="label" options={staffOptions} />
          </Form.Item>
          <Form.Item label={t('staff.to')} name="sTo" rules={[{ required: true, message: t('staff.ruleTo') }]}>
            <Select showSearch optionFilterProp="label" options={staffOptions} />
          </Form.Item>
          <Form.Item label={t('staff.reason')} name="sReason" rules={[{ required: true, whitespace: true, message: t('staff.ruleReason') }]}>
            <Input autoComplete="off" />
          </Form.Item>
          <Form.Item label={t('staff.pendingNote')} name="sPending">
            <Input autoComplete="off" />
          </Form.Item>
        </Form>
        {error !== undefined && <Alert type="error" showIcon message={error} />}
      </Modal>

      <Modal
        title={target?.kind === 'decline' ? t('staff.declineTitle', { from: target.change.from }) : ''}
        open={target?.kind === 'decline'}
        onCancel={onClose}
        afterClose={reset}
        onOk={() => declineForm.submit()}
        okText={t('staff.decline')}
        confirmLoading={decline.isPending}
        forceRender
      >
        <Form<{ sDecline: string }> form={declineForm} layout="vertical" onFinish={(v) => decline.mutate(v)}>
          <Form.Item label={t('staff.declineReason')} name="sDecline" rules={[{ required: true, whitespace: true, message: t('staff.ruleReason') }]}>
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
        {error !== undefined && <Alert type="error" showIcon message={error} />}
      </Modal>
    </>
  )
}
