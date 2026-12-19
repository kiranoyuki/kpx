/**
 * The two wait-ticket dialogs on the queue board (slice S7.3): record why a
 * patient is waiting — the reason, who owns the fix, when it should clear —
 * and clear a wait with a note of what happened.
 *
 * The expected time is picked as clinic wall time and sent as `HH:mm`; the
 * API names the instant (`conventions.md` §4). Field names are prefixed so
 * their DOM ids do not collide with the open-visit form on the same page.
 */

import { useMutation, useQuery } from '@tanstack/react-query'
import { Alert, Checkbox, Form, Input, Modal, Select, TimePicker } from 'antd'
import type { Dayjs } from 'dayjs'
import { useState } from 'react'

import type { ApiError } from '../../shared/api/client'
import { applyFieldError, errorText } from '../../shared/forms/fieldErrors'
import type { Translate, Worded } from '../../shared/i18n/messages'
import { receptionApi, type OpenWait, type QueueEntry } from './api'
import type { receptionMessages } from './messages'

type ReceptionText = typeof receptionMessages.en

export type WaitTarget =
  | { kind: 'add'; entry: QueueEntry }
  | { kind: 'resolve'; entry: QueueEntry; wait: OpenWait }
  | { kind: 'newIssue'; entry: QueueEntry }

interface AddValues {
  wReason: string
  wDetail?: string
  wOwnerId: string
  wExpected?: Dayjs
  wBlocksChair: boolean
}

const ADD_FIELD_FOR: Record<string, keyof AddValues> = {
  reason: 'wReason', detail: 'wDetail', ownerId: 'wOwnerId', expectedTime: 'wExpected',
}

interface IssueValues {
  iDetail: string
  iDoctorId: string
}

interface Props {
  t: Translate<ReceptionText>
  target: WaitTarget | null
  onClose: () => void
  onDone: (notice: Worded<ReceptionText>) => void
}

export function WaitDialogs({ t, target, onClose, onDone }: Props) {
  const [addForm] = Form.useForm<AddValues>()
  const [resolveForm] = Form.useForm<{ wNote: string }>()
  const [issueForm] = Form.useForm<IssueValues>()
  const [error, setError] = useState<string | undefined>(undefined)

  const options = useQuery({ queryKey: ['visit-options'], queryFn: () => receptionApi.options() })

  // A closed dialog forgets what was typed and refused, ready for the next row.
  const reset = () => {
    setError(undefined)
    addForm.resetFields()
    resolveForm.resetFields()
    issueForm.resetFields()
  }

  const add = useMutation<unknown, ApiError, AddValues>({
    mutationFn: (v) =>
      receptionApi.addWait((target as WaitTarget).entry.visitId, {
        reason: v.wReason,
        detail: v.wDetail?.trim() ? v.wDetail.trim() : null,
        ownerId: v.wOwnerId,
        expectedTime: v.wExpected?.format('HH:mm') ?? null,
        blocksChair: v.wBlocksChair,
      }),
    onSuccess: (_r, v) => {
      const patient = (target as WaitTarget).entry.patient
      const owner = options.data?.owners.find((o) => o.id === v.wOwnerId)?.fullName ?? v.wOwnerId
      onDone({ text: (tr) => tr('wait.added', { reason: tr.value('wait', v.wReason), patient, owner }) })
    },
    onError: (e) => setError(applyFieldError(addForm, e, (f) => ADD_FIELD_FOR[f], errorText(e)) ? undefined : errorText(e)),
  })

  const resolve = useMutation<unknown, ApiError, { wNote: string }>({
    mutationFn: (v) => receptionApi.resolveWait((target as Extract<WaitTarget, { kind: 'resolve' }>).wait.id, v.wNote.trim()),
    onSuccess: () => {
      const { entry, wait } = target as Extract<WaitTarget, { kind: 'resolve' }>
      onDone({ text: (tr) => tr('wait.resolved', { reason: tr.value('wait', wait.reason), patient: entry.patient }) })
    },
    onError: (e) => setError(errorText(e)),
  })

  // Rule 94: a new issue opens an assessment wait owned by a doctor; it blocks the chair.
  const issue = useMutation<unknown, ApiError, IssueValues>({
    mutationFn: (v) =>
      receptionApi.newIssue((target as WaitTarget).entry.visitId, { detail: v.iDetail.trim(), doctorUserId: v.iDoctorId }),
    onSuccess: (_r, v) => {
      const patient = (target as WaitTarget).entry.patient
      const doctor = options.data?.owners.find((o) => o.id === v.iDoctorId)?.fullName ?? v.iDoctorId
      onDone({ text: (tr) => tr('issue.added', { patient, doctor }) })
    },
    onError: (e) => setError(errorText(e)),
  })

  return (
    <>
      <Modal
        title={target?.kind === 'newIssue' ? t('issue.title', { patient: target.entry.patient }) : ''}
        open={target?.kind === 'newIssue'}
        onCancel={onClose}
        afterClose={reset}
        onOk={() => issueForm.submit()}
        okText={t('issue.ok')}
        confirmLoading={issue.isPending}
      >
        <Form<IssueValues> form={issueForm} layout="vertical" onFinish={(v) => issue.mutate(v)}>
          <Form.Item label={t('issue.detail')} name="iDetail" rules={[{ required: true, whitespace: true, message: t('issue.ruleDetail') }]}>
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.Item label={t('issue.doctor')} name="iDoctorId" rules={[{ required: true, message: t('issue.ruleDoctor') }]}>
            <Select
              showSearch
              optionFilterProp="label"
              options={(options.data?.owners ?? [])
                .filter((o) => o.role === 'Doctor')
                .map((o) => ({ value: o.id, label: o.fullName }))}
            />
          </Form.Item>
        </Form>
        {error !== undefined && <Alert type="error" showIcon message={error} />}
      </Modal>

      <Modal
        title={target?.kind === 'add' ? t('wait.addTitle', { patient: target.entry.patient }) : ''}
        open={target?.kind === 'add'}
        onCancel={onClose}
        afterClose={reset}
        onOk={() => addForm.submit()}
        okText={t('wait.addOk')}
        confirmLoading={add.isPending}
      >
        <Form<AddValues> form={addForm} layout="vertical" initialValues={{ wBlocksChair: true }} onFinish={(v) => add.mutate(v)}>
          <Form.Item label={t('wait.reason')} name="wReason" rules={[{ required: true, message: t('wait.ruleReason') }]}>
            <Select
              showSearch
              optionFilterProp="label"
              options={(options.data?.waitReasons ?? []).map((r) => ({ value: r, label: t.value('wait', r) }))}
            />
          </Form.Item>
          <Form.Item label={t('wait.detail')} name="wDetail">
            <Input autoComplete="off" />
          </Form.Item>
          <Form.Item label={t('wait.owner')} name="wOwnerId" rules={[{ required: true, message: t('wait.ruleOwner') }]}>
            <Select
              showSearch
              optionFilterProp="label"
              loading={options.isFetching}
              options={(options.data?.owners ?? []).map((o) => ({ value: o.id, label: `${o.fullName} · ${o.role}` }))}
            />
          </Form.Item>
          <Form.Item label={t('wait.expected')} name="wExpected">
            <TimePicker format="HH:mm" minuteStep={5} />
          </Form.Item>
          <Form.Item name="wBlocksChair" valuePropName="checked">
            <Checkbox>{t('wait.blocksChair')}</Checkbox>
          </Form.Item>
        </Form>
        {error !== undefined && <Alert type="error" showIcon message={error} />}
      </Modal>

      <Modal
        title={
          target?.kind === 'resolve'
            ? t('wait.resolveTitle', { reason: t.value('wait', target.wait.reason), patient: target.entry.patient })
            : ''
        }
        open={target?.kind === 'resolve'}
        onCancel={onClose}
        afterClose={reset}
        onOk={() => resolveForm.submit()}
        okText={t('wait.resolveOk')}
        confirmLoading={resolve.isPending}
      >
        <Form<{ wNote: string }> form={resolveForm} layout="vertical" onFinish={(v) => resolve.mutate(v)}>
          <Form.Item label={t('wait.note')} name="wNote" rules={[{ required: true, whitespace: true, message: t('wait.ruleNote') }]}>
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
        {error !== undefined && <Alert type="error" showIcon message={error} />}
      </Modal>
    </>
  )
}
