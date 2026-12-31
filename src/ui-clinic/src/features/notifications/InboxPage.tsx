/**
 * The inbox (slice S16): what was sent to me and to my role, read once; a
 * page to a colleague; and the reminders owed to patients, which nothing
 * delivers yet (`decisions.md`, ruling 6) — so the desk can see them.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Form, Input, List, Modal, Select, Space, Table, Tabs, Tag, Typography } from 'antd'
import { useState } from 'react'

import type { ApiError } from '../../shared/api/client'
import { Actor } from '../../shared/components/Actor'
import { applyFieldError, errorText, fieldIn } from '../../shared/forms/fieldErrors'
import { useT, type Worded } from '../../shared/i18n/messages'
import { formatClinicTime } from '../billing/api'
import { notificationsApi, TYPE_COLOR, type InboxEntry, type PatientNotice, type SendBody } from './api'
import { notificationMessages, type NotificationText } from './messages'

const { Title, Paragraph, Text } = Typography
const FIELDS = ['recipientId', 'title', 'body'] as const

export function InboxPage() {
  const t = useT(notificationMessages)
  const queryClient = useQueryClient()
  const inbox = useQuery({ queryKey: ['inbox'], queryFn: notificationsApi.inbox })
  const [paging, setPaging] = useState(false)
  const [notice, setNotice] = useState<Worded<NotificationText> | undefined>()

  const read = useMutation<{ readAt: string }, ApiError, string>({
    mutationFn: notificationsApi.read,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['inbox'] }),
  })

  return (
    <>
      <Title level={2}>{t('title')}</Title>
      <Paragraph>{t('intro')}</Paragraph>
      {notice !== undefined && <Alert type="success" showIcon closable title={notice.text(t)} onClose={() => setNotice(undefined)} style={{ marginBottom: 16 }} />}
      <Tabs
        tabBarExtraContent={<Button type="primary" onClick={() => setPaging(true)}>{t('send.button')}</Button>}
        items={[
          {
            key: 'mine',
            label: <span data-testid="inbox-unread">{t('tab.mine')} · {t('unread', { count: inbox.data?.unread ?? 0 })}</span>,
            children: (
              <List
                loading={inbox.isLoading}
                dataSource={inbox.data?.entries ?? []}
                locale={{ emptyText: t('empty') }}
                renderItem={(e) => <Entry entry={e} onRead={() => read.mutate(e.id)} reading={read.isPending && read.variables === e.id} />}
              />
            ),
          },
          { key: 'patients', label: t('tab.patients'), children: <PatientNotices /> },
        ]}
      />
      {read.isError && <Alert type="error" showIcon title={errorText(read.error)} />}
      <PageModal open={paging} onClose={() => setPaging(false)} onSent={(name) => setNotice({ text: (tr) => tr('send.done', { name }) })} />
    </>
  )
}

function Entry({ entry: e, onRead, reading }: { entry: InboxEntry; onRead: () => void; reading: boolean }) {
  const t = useT(notificationMessages)
  // An announcement has no single reader: it stays listed and is never marked read.
  const unread = e.addressed === 'direct' && !e.isRead
  return (
    <List.Item
      data-testid="inbox-entry"
      style={{ background: unread ? 'var(--soft)' : undefined, paddingInline: 12 }}
      actions={unread
        ? [<Button key="read" size="small" loading={reading} onClick={onRead} aria-label={t('read.aria', { title: e.title })}>{t('read.button')}</Button>]
        : e.addressed === 'direct' ? [<Text key="read" type="secondary">{t('read.done')}</Text>] : []}
    >
      <List.Item.Meta
        title={(
          <Space>
            <Tag color={TYPE_COLOR[e.type]}>{t(`type.${e.type}`)}</Tag>
            <Text strong={unread}>{e.title}</Text>
            {e.addressed === 'broadcast' && <Tag>{t('toRole')}</Tag>}
          </Space>
        )}
        description={(
          <>
            <div>{e.body}</div>
            <Actor>{`${t('from', { sender: e.sender })} · ${formatClinicTime(e.sent)}`}</Actor>
          </>
        )}
      />
    </List.Item>
  )
}

function PatientNotices() {
  const t = useT(notificationMessages)
  const notices = useQuery({ queryKey: ['patient-notices'], queryFn: notificationsApi.patientNotices })
  return (
    <>
      <Paragraph type="secondary">{t('patients.intro')}</Paragraph>
      <Table<PatientNotice>
        rowKey="id"
        size="small"
        loading={notices.isLoading}
        dataSource={notices.data?.notices ?? []}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        onRow={() => ({ 'data-testid': 'patient-notice' }) as React.HTMLAttributes<HTMLElement>}
        columns={[
          { title: t('col.patient'), dataIndex: 'patient' },
          {
            title: t('col.what'),
            render: (_, n) => (
              <>
                <Tag color={TYPE_COLOR[n.type]}>{t(`type.${n.type}`)}</Tag> <Text strong>{n.title}</Text>
                <div><Text type="secondary">{n.body}</Text></div>
              </>
            ),
          },
          { title: t('col.from'), render: (_, n) => (n.sender === 'system' ? t('system') : n.sender) },
          { title: t('col.sent'), render: (_, n) => formatClinicTime(n.sent) },
        ]}
      />
    </>
  )
}

function PageModal({ open, onClose, onSent }: { open: boolean; onClose: () => void; onSent: (name: string) => void }) {
  const t = useT(notificationMessages)
  const queryClient = useQueryClient()
  const [form] = Form.useForm<SendBody>()
  const recipients = useQuery({ queryKey: ['notification-recipients'], queryFn: notificationsApi.recipients, enabled: open })
  const send = useMutation<{ id: string }, ApiError, SendBody>({
    mutationFn: (v) => notificationsApi.send({ ...v, title: v.title.trim(), body: v.body.trim() }),
    onSuccess: async (_, v) => {
      onSent(recipients.data?.recipients.find((r) => r.id === v.recipientId)?.name ?? '')
      onClose()
      await queryClient.invalidateQueries({ queryKey: ['inbox'] })
    },
    onError: (error) => applyFieldError(form, error, fieldIn(FIELDS)),
  })
  const required = [{ required: true, whitespace: true, message: t('required') }]

  return (
    <Modal
      open={open}
      title={t('send.title')}
      okText={t('send.ok')}
      confirmLoading={send.isPending}
      onOk={() => form.submit()}
      onCancel={onClose}
      afterOpenChange={(isOpen) => { if (!isOpen) send.reset() }}
      destroyOnHidden
    >
      <Form<SendBody> form={form} layout="vertical" initialValues={{ type: 'Page' }} onFinish={(v) => send.mutate(v)}>
        <Form.Item label={t('field.recipient')} name="recipientId" rules={[{ required: true, message: t('required') }]}>
          <Select
            aria-label={t('field.recipient')}
            showSearch
            optionFilterProp="label"
            options={(recipients.data?.recipients ?? []).map((r) => ({ value: r.id, label: `${r.name} — ${r.role}` }))}
          />
        </Form.Item>
        <Form.Item label={t('field.type')} name="type">
          <Select aria-label={t('field.type')} options={(['Page', 'Alert'] as const).map((k) => ({ value: k, label: t(`type.${k}`) }))} />
        </Form.Item>
        <Form.Item label={t('field.title')} name="title" rules={required}><Input aria-label={t('field.title')} maxLength={200} /></Form.Item>
        <Form.Item label={t('field.body')} name="body" rules={required}><Input.TextArea aria-label={t('field.body')} rows={3} maxLength={2000} /></Form.Item>
      </Form>
      {send.isError && fieldIn(FIELDS)(send.error.field ?? '') === undefined && <Alert type="error" showIcon title={errorText(send.error)} />}
    </Modal>
  )
}
