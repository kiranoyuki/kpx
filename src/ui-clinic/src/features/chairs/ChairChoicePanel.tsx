/**
 * The chairside panel (slice S9): the patients at the chair, and for each one
 * the four choices — keep the plan, add it now, another day, still
 * considering — each showing exactly the fields its branch needs, with the
 * visit's earlier choices underneath. A refusal comes back with its field
 * (`REQUIRED_FIELD_MISSING`, rules 105–107) and lands on that input.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Checkbox, Drawer, Form, Input, InputNumber, List, Radio, Select, Space, Table, Tag, Typography } from 'antd'
import { useState } from 'react'

import type { ApiError } from '../../shared/api/client'
import { applyFieldError, errorText } from '../../shared/forms/fieldErrors'
import type { Translate, Worded } from '../../shared/i18n/messages'
import { formatClinicTime, formatVnd } from '../billing/api'
import { receptionApi, type QueueEntry } from '../reception/api'
import { CHOICES, choicesApi, type ChairChoice, type Choice } from './api'
import type { chairsMessages } from './messages'
import { SendToDeskDialog } from './SendToDeskDialog'

type ChairsText = typeof chairsMessages.en
type T = Translate<ChairsText>

const { Title, Text } = Typography

const AT_THE_CHAIR = new Set(['InChair', 'Checkout'])
const CHOICE_COLOR: Record<Choice, string> = { KeepPlan: 'blue', AddNow: 'green', AnotherDay: 'orange', Considering: 'purple' }

/** What each choice asks for — the same matrix the API checks. */
const ASKS: Record<Choice, { work: boolean; task: boolean; contact: boolean; noteRequired: boolean }> = {
  KeepPlan: { work: false, task: false, contact: false, noteRequired: true },
  AddNow: { work: true, task: false, contact: false, noteRequired: false },
  AnotherDay: { work: true, task: true, contact: false, noteRequired: true },
  Considering: { work: false, task: true, contact: true, noteRequired: true },
}

interface Values {
  choice: Choice
  cProcedure?: string
  cQuote?: number | null
  cConsent?: boolean
  cTask?: string
  cContact?: boolean
  cNote?: string
}

const FIELD_FOR: Record<string, keyof Values> = {
  procedureId: 'cProcedure',
  quotedAmountVnd: 'cQuote',
  patientConsent: 'cConsent',
  followUpTaskId: 'cTask',
  contactAgreed: 'cContact',
  note: 'cNote',
}

function History({ t, choices }: { t: T; choices: ChairChoice[] }) {
  return (
    <List<ChairChoice>
      size="small"
      dataSource={[...choices].reverse()}
      locale={{ emptyText: t('choice.none') }}
      renderItem={(c) => (
        <List.Item>
          <div>
            <Tag color={CHOICE_COLOR[c.choice]}>{t.value('choice', c.choice)}</Tag>
            {c.service !== null && <Text strong>{c.service}</Text>}
            {c.quotedAmountVnd !== null && <Text> · {formatVnd(c.quotedAmountVnd)}</Text>}
            {c.patientConsent && <Text type="success"> · {t('choice.consented')}</Text>}
            <br />
            {c.note !== null && <Text italic>{c.note}</Text>}
            <br />
            <Text type="secondary">{t('choice.by', { name: c.decidedBy, time: formatClinicTime(c.decidedAt) })}</Text>
          </div>
        </List.Item>
      )}
    />
  )
}

function ChoiceDrawer({ t, entry, onClose }: { t: T; entry: QueueEntry | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [form] = Form.useForm<Values>()
  const [notice, setNotice] = useState<Worded<ChairsText> | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const choice = Form.useWatch('choice', form) ?? 'KeepPlan'
  const asks = ASKS[choice]

  const visitId = entry?.visitId ?? ''
  const data = useQuery({ queryKey: ['chair-choices', visitId], queryFn: () => choicesApi.get(visitId), enabled: entry !== null })

  const record = useMutation<unknown, ApiError, Values>({
    mutationFn: (v) =>
      choicesApi.record(visitId, {
        choice: v.choice,
        procedureId: asks.work ? (v.cProcedure ?? null) : null,
        patientConsent: asks.work ? v.cConsent === true : false,
        quotedAmountVnd: asks.work ? (v.cQuote ?? null) : null,
        followUpTaskId: asks.task ? (v.cTask ?? null) : null,
        contactAgreed: asks.contact ? v.cContact === true : false,
        note: v.cNote?.trim() ? v.cNote.trim() : null,
      }),
    onSuccess: (_r, v) => {
      setError(undefined)
      setNotice({ text: (tr) => tr('choice.recorded', { choice: tr.value('choice', v.choice) }) })
      form.resetFields()
      void queryClient.invalidateQueries({ queryKey: ['chair-choices', visitId] })
    },
    onError: (e) => {
      setNotice(undefined)
      setError(applyFieldError(form, e, (f) => FIELD_FOR[f], errorText(e)) ? undefined : errorText(e))
    },
  })

  return (
    <Drawer
      title={entry === null ? '' : t('choice.title', { patient: entry.patient })}
      open={entry !== null}
      onClose={onClose}
      afterOpenChange={(open) => {
        if (!open) {
          form.resetFields()
          setNotice(undefined)
          setError(undefined)
        }
      }}
      width={560}
      forceRender
    >
      <Form<Values> form={form} layout="vertical" initialValues={{ choice: 'KeepPlan' }} onFinish={(v) => record.mutate(v)}>
        <Form.Item name="choice" label={t('choice.what')}>
          <Radio.Group
            optionType="button"
            buttonStyle="solid"
            options={CHOICES.map((c) => ({ value: c, label: t.value('choice', c) }))}
            onChange={() => setError(undefined)}
          />
        </Form.Item>
        <Text type="secondary">{t.value('choiceHint', choice)}</Text>
        {asks.work && (
          <>
            <Form.Item name="cProcedure" label={t('choice.work')} style={{ marginTop: 16 }}>
              <Select
                showSearch
                optionFilterProp="label"
                options={(data.data?.procedures ?? []).map((p) => ({ value: p.id, label: `${p.service} — ${p.plan}` }))}
              />
            </Form.Item>
            <Form.Item name="cQuote" label={t('choice.quote')}>
              <InputNumber<number> min={0} step={50_000} style={{ width: 220 }} addonAfter="₫" />
            </Form.Item>
            <Form.Item name="cConsent" valuePropName="checked">
              <Checkbox>{t('choice.consent')}</Checkbox>
            </Form.Item>
          </>
        )}
        {asks.task && (
          <Form.Item name="cTask" label={t('choice.task')} style={{ marginTop: asks.work ? 0 : 16 }}>
            <Select allowClear showSearch optionFilterProp="label" options={(data.data?.followUpTasks ?? []).map((f) => ({ value: f.id, label: f.title }))} />
          </Form.Item>
        )}
        {asks.contact && (
          <Form.Item name="cContact" valuePropName="checked">
            <Checkbox>{t('choice.contact')}</Checkbox>
          </Form.Item>
        )}
        <Form.Item
          name="cNote"
          label={asks.noteRequired ? t('choice.note') : t('choice.noteOptional')}
          style={{ marginTop: asks.work || asks.task ? 0 : 16 }}
        >
          <Input.TextArea rows={2} />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={record.isPending}>
          {t('choice.record')}
        </Button>
      </Form>
      {error !== undefined && <Alert type="error" showIcon message={error} style={{ marginTop: 16 }} />}
      {notice !== undefined && <Alert type="success" showIcon message={notice.text(t)} style={{ marginTop: 16 }} />}

      <Title level={5} style={{ marginTop: 24 }}>
        {t('choice.history')}
      </Title>
      <History t={t} choices={data.data?.choices ?? []} />
    </Drawer>
  )
}

/** The patients at the chair (or just out of it, at checkout), each with the choices button. */
export function ChairChoicePanel({ t }: { t: T }) {
  const [target, setTarget] = useState<QueueEntry | null>(null)
  const [toDesk, setToDesk] = useState<QueueEntry | null>(null)
  const [sent, setSent] = useState<Worded<ChairsText> | undefined>(undefined)
  const queue = useQuery({ queryKey: ['visit-queue'], queryFn: () => receptionApi.queue(), refetchInterval: 10_000 })
  const here = (queue.data?.queue ?? []).filter((e) => AT_THE_CHAIR.has(e.status))

  return (
    <Card>
      <Title level={4} style={{ marginTop: 0 }}>
        {t('choice.listTitle')}
      </Title>
      <Table<QueueEntry>
        rowKey="visitId"
        dataSource={here}
        loading={queue.isLoading}
        pagination={false}
        locale={{ emptyText: t('choice.listEmpty') }}
        columns={[
          { title: t('col.patient'), dataIndex: 'patient', key: 'patient' },
          { title: t('choice.status'), key: 'status', render: (_v: unknown, e: QueueEntry) => <Tag>{e.status}</Tag> },
          {
            title: t('col.actions'),
            key: 'actions',
            render: (_v: unknown, e: QueueEntry) => (
              <Space>
                <Button size="small" type="primary" onClick={() => setTarget(e)}>
                  {t('choice.open')}
                </Button>
                {e.status === 'InChair' && (
                  <Button size="small" onClick={() => setToDesk(e)}>
                    {t('desk.open')}
                  </Button>
                )}
              </Space>
            ),
          },
        ]}
      />
      {sent !== undefined && <Alert type="success" showIcon message={sent.text(t)} style={{ marginTop: 16 }} />}
      <ChoiceDrawer t={t} entry={target} onClose={() => setTarget(null)} />
      <SendToDeskDialog
        t={t}
        entry={toDesk}
        onClose={() => setToDesk(null)}
        onDone={(n) => {
          setToDesk(null)
          setSent(n)
        }}
      />
    </Card>
  )
}
