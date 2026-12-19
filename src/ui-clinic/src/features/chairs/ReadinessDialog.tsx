/**
 * Record a chair check (slice S8.1): Preparing, Ready, or Blocked with what is
 * blocking it, who owns the fix and when it should be ready. The chair starts
 * as the appointment's own; another one is refused by rule 97.
 *
 * The expected time is clinic wall time on the appointment's day, sent as
 * `HH:mm`; the API names the instant (`conventions.md` §4).
 */

import { useMutation, useQuery } from '@tanstack/react-query'
import { Alert, Form, Input, Modal, Radio, Select, TimePicker } from 'antd'
import dayjs from 'dayjs'
import type { Dayjs } from 'dayjs'
import { useEffect, useState } from 'react'

import type { ApiError } from '../../shared/api/client'
import { applyFieldError, errorText } from '../../shared/forms/fieldErrors'
import type { Translate, Worded } from '../../shared/i18n/messages'
import { receptionApi } from '../reception/api'
import { chairsApi, READINESS_STATUSES, type ReadinessBoardEntry } from './api'
import type { chairsMessages } from './messages'

type ChairsText = typeof chairsMessages.en

interface Values {
  status: string
  chairId: string
  blockerReason?: string
  blockerOwnerId?: string
  expected?: Dayjs
  note?: string
}

const FIELD_FOR: Record<string, keyof Values> = {
  status: 'status', chairId: 'chairId', blockerReason: 'blockerReason',
  blockerOwnerId: 'blockerOwnerId', expectedTime: 'expected', note: 'note',
}

/** A picker value at a clinic wall time; only its `HH:mm` is ever sent back. */
const atClock = (time: string): Dayjs => {
  const [h, m] = time.split(':').map(Number)
  return dayjs().hour(h ?? 0).minute(m ?? 0).second(0)
}

interface Props {
  t: Translate<ChairsText>
  entry: ReadinessBoardEntry | null
  chairs: Array<{ id: string; code: string }>
  onClose: () => void
  onDone: (notice: Worded<ChairsText>) => void
}

export function ReadinessDialog({ t, entry, chairs, onClose, onDone }: Props) {
  const [form] = Form.useForm<Values>()
  const [error, setError] = useState<string | undefined>(undefined)
  const status = Form.useWatch('status', form)
  const options = useQuery({ queryKey: ['visit-options'], queryFn: () => receptionApi.options() })

  useEffect(() => {
    // The dialog starts from the current check, so a re-check changes only what moved.
    if (entry !== null) {
      const check = entry.readiness
      form.setFieldsValue({
        status: check?.status ?? 'Preparing',
        chairId: entry.chairId ?? undefined,
        blockerReason: check?.blockerReason ?? undefined,
        blockerOwnerId: check?.blockerOwnerId ?? undefined,
        expected: check?.expectedReady == null ? undefined : atClock(check.expectedReady.time),
        note: check?.note ?? undefined,
      })
    }
  }, [entry, form])

  const save = useMutation<unknown, ApiError, Values>({
    mutationFn: (v) =>
      chairsApi.setReadiness((entry as ReadinessBoardEntry).appointmentId, {
        chairId: v.chairId,
        status: v.status,
        blockerReason: v.status === 'Blocked' ? (v.blockerReason?.trim() ?? null) : null,
        blockerOwnerId: v.status === 'Blocked' ? (v.blockerOwnerId ?? null) : null,
        expectedTime: v.status === 'Ready' ? null : (v.expected?.format('HH:mm') ?? null),
        note: v.note?.trim() ? v.note.trim() : null,
      }),
    onSuccess: (_r, v) => {
      const patient = (entry as ReadinessBoardEntry).patient
      onDone({ text: (tr) => tr('set.done', { patient, status: tr.value('readiness', v.status) }) })
    },
    onError: (e) => setError(applyFieldError(form, e, (f) => FIELD_FOR[f], errorText(e)) ? undefined : errorText(e)),
  })

  return (
    <Modal
      title={entry === null ? '' : t('set.title', { patient: entry.patient, time: entry.time })}
      open={entry !== null}
      onCancel={onClose}
      afterClose={() => {
        setError(undefined)
        form.resetFields()
      }}
      onOk={() => form.submit()}
      okText={t('set.ok')}
      confirmLoading={save.isPending}
      forceRender
    >
      <Form<Values> form={form} layout="vertical" onFinish={(v) => save.mutate(v)}>
        <Form.Item label={t('field.status')} name="status">
          <Radio.Group
            optionType="button"
            options={READINESS_STATUSES.map((s) => ({ value: s, label: t.value('readiness', s) }))}
          />
        </Form.Item>
        <Form.Item label={t('field.chair')} name="chairId">
          <Select options={chairs.map((c) => ({ value: c.id, label: c.code }))} />
        </Form.Item>
        {status === 'Blocked' && (
          <>
            <Form.Item
              label={t('field.blockerReason')}
              name="blockerReason"
              rules={[{ required: true, whitespace: true, message: t('rule.blockerReason') }]}
            >
              <Input autoComplete="off" />
            </Form.Item>
            <Form.Item
              label={t('field.blockerOwner')}
              name="blockerOwnerId"
              rules={[{ required: true, message: t('rule.blockerOwner') }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                loading={options.isFetching}
                options={(options.data?.owners ?? []).map((o) => ({ value: o.id, label: `${o.fullName} · ${o.role}` }))}
              />
            </Form.Item>
          </>
        )}
        {status !== 'Ready' && (
          <Form.Item label={t('field.expected')} name="expected">
            <TimePicker format="HH:mm" minuteStep={5} />
          </Form.Item>
        )}
        <Form.Item label={t('field.note')} name="note">
          <Input autoComplete="off" />
        </Form.Item>
      </Form>
      {error !== undefined && <Alert type="error" showIcon message={error} />}
    </Modal>
  )
}
