/**
 * Patients sent to the chair (slice S8.3/S8.4): the ToChair tickets reception
 * raised, oldest first. Accepting takes the patient — the visit turns InChair
 * once the chair gate passes (rules 92–94); declining needs a reason, keeps
 * the ticket, and puts the patient back on the queue as Waiting.
 *
 * Who may answer is the API's call (rule 100 and the addressee checks); a
 * refusal is shown with its code.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Form, Input, Modal, Space, Table, Typography } from 'antd'
import { useState } from 'react'

import type { ApiError } from '../../shared/api/client'
import { errorText } from '../../shared/forms/fieldErrors'
import type { Translate, Worded } from '../../shared/i18n/messages'
import { receptionApi, type PendingHandover } from '../reception/api'
import type { chairsMessages } from './messages'

type ChairsText = typeof chairsMessages.en

const { Title, Text } = Typography

const POLL_MS = 10_000

export function HandoverList({ t }: { t: Translate<ChairsText> }) {
  const queryClient = useQueryClient()
  const [notice, setNotice] = useState<Worded<ChairsText> | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [declining, setDeclining] = useState<PendingHandover | null>(null)
  const [form] = Form.useForm<{ reason: string }>()

  const pending = useQuery({
    queryKey: ['handovers', 'pending'],
    queryFn: () => receptionApi.pendingHandovers(),
    refetchInterval: POLL_MS,
  })
  const tickets = (pending.data?.handovers ?? []).filter((h) => h.kind === 'ToChair')

  const settle = (done: Worded<ChairsText>) => {
    setError(undefined)
    setNotice(done)
    void queryClient.invalidateQueries({ queryKey: ['handovers'] })
    void queryClient.invalidateQueries({ queryKey: ['visit-queue'] })
  }
  const refuse = (e: ApiError) => {
    setNotice(undefined)
    setError(errorText(e))
  }

  const accept = useMutation<unknown, ApiError, PendingHandover>({
    mutationFn: (h) => receptionApi.acceptHandover(h.id),
    onSuccess: (_r, h) => settle({ text: (tr) => tr('handover.accepted', { patient: h.patient }) }),
    onError: refuse,
  })

  const decline = useMutation<unknown, ApiError, { ticket: PendingHandover; reason: string }>({
    mutationFn: ({ ticket, reason }) => receptionApi.declineHandover(ticket.id, reason),
    onSuccess: (_r, { ticket }) => {
      setDeclining(null)
      settle({ text: (tr) => tr('handover.declined', { patient: ticket.patient }) })
    },
    onError: (e) => {
      setDeclining(null)
      refuse(e)
    },
  })

  return (
    <Card>
      <Title level={4} style={{ marginTop: 0 }}>
        {t('handover.title')}
      </Title>
      {error !== undefined && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
      {notice !== undefined && <Alert type="success" showIcon message={notice.text(t)} style={{ marginBottom: 16 }} />}
      <Table<PendingHandover>
        rowKey="id"
        dataSource={tickets}
        loading={pending.isLoading}
        pagination={false}
        locale={{ emptyText: t('handover.empty') }}
        columns={[
          { title: t('col.patient'), dataIndex: 'patient', key: 'patient' },
          {
            title: t('col.chair'),
            key: 'chair',
            render: (_v: unknown, h: PendingHandover) =>
              `${h.chair ?? '—'}${h.appointmentTime === null ? '' : ` · ${h.appointmentTime}`}`,
          },
          {
            title: t('handover.sent'),
            key: 'sent',
            render: (_v: unknown, h: PendingHandover) => (
              <Text type="secondary">
                {t('handover.sentBy', { from: h.from, time: h.sent.time, to: h.to ?? t('handover.anyAssistant') })}
              </Text>
            ),
          },
          {
            title: t('col.actions'),
            key: 'actions',
            render: (_v: unknown, h: PendingHandover) => (
              <Space>
                <Button size="small" type="primary" loading={accept.isPending} onClick={() => accept.mutate(h)}>
                  {t('handover.accept')}
                </Button>
                <Button size="small" onClick={() => setDeclining(h)}>
                  {t('handover.decline')}
                </Button>
              </Space>
            ),
          },
        ]}
      />

      <Modal
        title={declining === null ? '' : t('handover.declineTitle', { patient: declining.patient })}
        open={declining !== null}
        onCancel={() => setDeclining(null)}
        afterClose={() => form.resetFields()}
        onOk={() => form.submit()}
        okText={t('handover.declineOk')}
        confirmLoading={decline.isPending}
        forceRender
      >
        <Form<{ reason: string }>
          form={form}
          layout="vertical"
          onFinish={(v) => decline.mutate({ ticket: declining as PendingHandover, reason: v.reason.trim() })}
        >
          <Form.Item
            label={t('handover.reason')}
            name="reason"
            rules={[{ required: true, whitespace: true, message: t('handover.ruleReason') }]}
          >
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  )
}
