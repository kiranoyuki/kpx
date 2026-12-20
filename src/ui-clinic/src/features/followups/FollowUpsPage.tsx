/**
 * The follow-up queue (slice S12, TT08): open work after the patient leaves —
 * overdue first, with owner, due time, last and next attempt. A task opens in
 * a drawer: its attempts, newest first; the attempt form, which asks for
 * exactly what the outcome needs (a note when reached, the next time when
 * not); and starting, completing (with an outcome) or cancelling (with a
 * reason). The API decides; a refusal (rules 122, 123) is shown with its code.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Checkbox, DatePicker, Descriptions, Drawer, Form, Input, List, Select, Space, Table, Tag, TimePicker, Typography } from 'antd'
import type { Dayjs } from 'dayjs'
import { useState } from 'react'

import type { ApiError } from '../../shared/api/client'
import { applyFieldError, errorText } from '../../shared/forms/fieldErrors'
import { Actor } from '../../shared/components/Actor'
import { useT, type Translate, type Worded } from '../../shared/i18n/messages'
import type { ClinicMoment } from '../reception/api'
import { CHANNELS, followUpsApi, NEEDS_NEXT, NEEDS_NOTE, OUTCOMES, type Channel, type FollowUp, type Outcome } from './api'
import { followUpMessages, type FollowUpText } from './messages'

type T = Translate<FollowUpText>
const { Title, Paragraph, Text } = Typography

const STATUS_COLOR: Record<string, string> = { Open: 'blue', InProgress: 'gold', Done: 'green', Cancelled: 'default' }
const OPEN = new Set(['Open', 'InProgress'])
const when = (m: ClinicMoment | null) => (m === null ? '—' : `${m.date} ${m.time}`)

interface AttemptValues { channel: Channel; outcome: Outcome; note?: string; nextDate?: Dayjs; nextTime?: Dayjs }

function TaskDrawer({ t, taskId, onClose }: { t: T; taskId: string | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [form] = Form.useForm<AttemptValues>()
  const [closeForm] = Form.useForm<{ text: string }>()
  const [notice, setNotice] = useState<Worded<FollowUpText> | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const outcome = Form.useWatch('outcome', form)
  const task = useQuery({ queryKey: ['follow-up', taskId], queryFn: () => followUpsApi.get(taskId as string), enabled: taskId !== null })

  const settle = (n: Worded<FollowUpText>) => {
    setError(undefined)
    setNotice(n)
    void queryClient.invalidateQueries({ queryKey: ['follow-up'] })
    void queryClient.invalidateQueries({ queryKey: ['follow-ups'] })
  }
  const attempt = useMutation<unknown, ApiError, AttemptValues>({
    mutationFn: (v) => followUpsApi.attempt(taskId as string, {
      channel: v.channel, outcome: v.outcome, note: v.note?.trim() || null,
      nextDate: v.nextDate?.format('YYYY-MM-DD') ?? null, nextTime: v.nextTime?.format('HH:mm') ?? null,
    }),
    onSuccess: () => {
      form.resetFields()
      settle({ text: (tr) => tr('attempt.saved') })
    },
    onError: (e) => {
      setNotice(undefined)
      const field = (f: string) => (f === 'nextAttemptAt' ? 'nextDate' : ['note', 'nextTime'].includes(f) ? f : undefined)
      if (!applyFieldError(form, e, field, errorText(e))) setError(errorText(e))
    },
  })
  const move = useMutation<unknown, ApiError, { status: 'InProgress' | 'Done' | 'Cancelled'; text?: string }>({
    mutationFn: ({ status, text }) =>
      followUpsApi.move(taskId as string, { status, ...(status === 'Done' ? { outcome: text } : status === 'Cancelled' ? { reason: text } : {}) }),
    onSuccess: (_r, { status }) => {
      closeForm.resetFields()
      settle({ text: (tr) => tr(`moved.${status}`) })
    },
    onError: (e) => {
      setNotice(undefined)
      setError(errorText(e))
    },
  })
  const closeWith = (status: 'Done' | 'Cancelled') => {
    const text = (closeForm.getFieldValue('text') as string | undefined)?.trim() ?? ''
    if (text === '') {
      closeForm.setFields([{ name: 'text', errors: [t(status === 'Done' ? 'close.ruleOutcome' : 'close.ruleReason')] }])
      return
    }
    move.mutate({ status, text })
  }

  const d = task.data
  return (
    <Drawer
      width={620}
      open={taskId !== null}
      onClose={onClose}
      afterOpenChange={(open) => {
        if (!open) {
          setNotice(undefined)
          setError(undefined)
        }
      }}
      title={d === undefined ? '' : t('drawer.title', { title: d.title, patient: d.patient })}
    >
      {d !== undefined && (
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Descriptions size="small" column={2}>
            <Descriptions.Item label={t('col.task')}><Tag>{t.value('taskType', d.taskType)}</Tag></Descriptions.Item>
            <Descriptions.Item label={t('col.status')}><Tag color={STATUS_COLOR[d.status]}>{t.value('status', d.status)}</Tag></Descriptions.Item>
            <Descriptions.Item label={t('col.owner')}>{d.owner}</Descriptions.Item>
            <Descriptions.Item label={t('col.due')}>{when(d.due)} {d.overdue && <Tag color="red">{t('overdue')}</Tag>}</Descriptions.Item>
          </Descriptions>
          <Actor>{t('drawer.openedBy', { name: d.openedBy, date: d.opened.date, time: d.opened.time })}</Actor>
          {d.instructions !== null && <Text italic>{d.instructions}</Text>}
          {d.outcome !== null && <Alert type="success" message={t('result.outcome', { text: d.outcome })} />}
          {d.cancelledReason !== null && <Alert type="info" message={t('result.reason', { text: d.cancelledReason })} />}
          {error !== undefined && <Alert type="error" showIcon message={error} />}
          {notice !== undefined && <Alert type="success" showIcon message={notice.text(t)} />}

          {OPEN.has(d.status) && (
            <Card size="small" title={t('attempt.title')}>
              <Form<AttemptValues> form={form} layout="vertical" name="attempt" initialValues={{ channel: 'Phone', outcome: 'NoAnswer' }} onFinish={(v) => attempt.mutate(v)}>
                <Space wrap>
                  <Form.Item name="channel" label={t('attempt.channel')}>
                    <Select<Channel> style={{ width: 160 }} options={CHANNELS.map((c) => ({ value: c, label: t.value('channel', c) }))} />
                  </Form.Item>
                  <Form.Item name="outcome" label={t('attempt.outcome')}>
                    <Select<Outcome> style={{ width: 200 }} options={OUTCOMES.map((o) => ({ value: o, label: t.value('outcome', o) }))} />
                  </Form.Item>
                </Space>
                <Form.Item
                  name="note"
                  label={outcome !== undefined && NEEDS_NOTE.has(outcome) ? t('attempt.noteRequired') : t('attempt.note')}
                  rules={outcome !== undefined && NEEDS_NOTE.has(outcome) ? [{ required: true, whitespace: true, message: t('attempt.ruleNote') }] : []}
                >
                  <Input.TextArea rows={2} />
                </Form.Item>
                {outcome !== undefined && NEEDS_NEXT.has(outcome) && (
                  <Space wrap>
                    <Form.Item name="nextDate" label={t('attempt.nextDate')} rules={[{ required: true, message: t('attempt.ruleNext') }]}>
                      <DatePicker format="YYYY-MM-DD" />
                    </Form.Item>
                    <Form.Item name="nextTime" label={t('attempt.nextTime')} rules={[{ required: true, message: t('attempt.ruleNext') }]}>
                      <TimePicker format="HH:mm" minuteStep={5} />
                    </Form.Item>
                  </Space>
                )}
                <Button type="primary" htmlType="submit" loading={attempt.isPending}>{t('attempt.save')}</Button>
              </Form>
            </Card>
          )}

          {OPEN.has(d.status) && (
            <Card size="small" title={t('close.title')}>
              <Form form={closeForm} layout="vertical" name="close-task">
                <Form.Item name="text" label={`${t('close.outcome')} / ${t('close.reason')}`}>
                  <Input.TextArea rows={2} />
                </Form.Item>
              </Form>
              <Space>
                {d.status === 'Open' && <Button onClick={() => move.mutate({ status: 'InProgress' })}>{t('close.start')}</Button>}
                <Button type="primary" loading={move.isPending} onClick={() => closeWith('Done')}>{t('close.done')}</Button>
                <Button danger onClick={() => closeWith('Cancelled')}>{t('close.cancel')}</Button>
              </Space>
            </Card>
          )}

          <Title level={5} style={{ margin: 0 }}>{t('attempts.title')}</Title>
          <List
            size="small"
            dataSource={d.attempts}
            locale={{ emptyText: t('attempts.none') }}
            renderItem={(a) => (
              <List.Item>
                <div>
                  <Tag>{t.value('channel', a.channel)}</Tag>
                  <Tag color={a.outcome === 'Reached' ? 'green' : 'orange'}>{t.value('outcome', a.outcome)}</Tag>
                  {a.nextAttempt !== null && <Text type="secondary">{t('attempts.next', { date: a.nextAttempt.date, time: a.nextAttempt.time })}</Text>}
                  <br />
                  {a.note !== null && <Text italic>{a.note}</Text>}
                  <br />
                  <Actor>{t('attempts.by', { by: a.by, date: a.at.date, time: a.at.time })}</Actor>
                </div>
              </List.Item>
            )}
          />
        </Space>
      )}
    </Drawer>
  )
}

export function FollowUpsPage() {
  const t = useT(followUpMessages)
  const [all, setAll] = useState(false)
  const [target, setTarget] = useState<string | null>(null)
  const queue = useQuery({ queryKey: ['follow-ups', all], queryFn: () => followUpsApi.queue(all), refetchInterval: 30_000 })

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Title level={2}>{t('title')}</Title>
        <Paragraph>{t('intro')}</Paragraph>
        <Checkbox checked={all} onChange={(e) => setAll(e.target.checked)}>{t('showClosed')}</Checkbox>
      </div>
      {queue.isError && <Alert type="error" showIcon message={errorText(queue.error)} />}
      <Table<FollowUp>
        rowKey="id"
        dataSource={queue.data?.tasks ?? []}
        loading={queue.isLoading}
        pagination={false}
        locale={{ emptyText: t('empty') }}
        columns={[
          { title: t('col.patient'), dataIndex: 'patient', key: 'patient' },
          {
            title: t('col.task'),
            key: 'task',
            render: (_v: unknown, f: FollowUp) => <span><Tag>{t.value('taskType', f.taskType)}</Tag>{f.title}</span>,
          },
          { title: t('col.owner'), dataIndex: 'owner', key: 'owner' },
          {
            title: t('col.due'),
            key: 'due',
            render: (_v: unknown, f: FollowUp) => <span>{when(f.due)} {f.overdue && <Tag color="red">{t('overdue')}</Tag>}</span>,
          },
          { title: t('col.last'), key: 'last', render: (_v: unknown, f: FollowUp) => when(f.lastAttempt) },
          { title: t('col.next'), key: 'next', render: (_v: unknown, f: FollowUp) => when(f.nextAttempt) },
          {
            title: t('col.status'),
            key: 'status',
            render: (_v: unknown, f: FollowUp) => <Tag color={STATUS_COLOR[f.status]}>{t.value('status', f.status)}</Tag>,
          },
          {
            key: 'open',
            render: (_v: unknown, f: FollowUp) => <Button size="small" type="primary" onClick={() => setTarget(f.id)}>{t('open')}</Button>,
          },
        ]}
      />
      <TaskDrawer t={t} taskId={target} onClose={() => setTarget(null)} />
    </Space>
  )
}
