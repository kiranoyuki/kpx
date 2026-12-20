/**
 * The reception queue of online requests (slice S17). A request is turned
 * into a real appointment through the normal booking rules, or declined with
 * a reason; either way the requester's reference changes, and reception
 * phones them, since nothing is delivered (ruling 6).
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Col, DatePicker, Form, Input, InputNumber, Modal, Radio, Row, Select, Space, Table, Tabs, Tag, TimePicker, Typography } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { useState } from 'react'

import type { ApiError } from '../../shared/api/client'
import { Actor } from '../../shared/components/Actor'
import { applyFieldError, errorText, fieldIn } from '../../shared/forms/fieldErrors'
import { useT, type Worded } from '../../shared/i18n/messages'
import { formatClinicTime } from '../billing/api'
import { schedulingApi } from '../scheduling/api'
import { PERIOD_START, requestsApi, type BookFromRequestBody, type QueuedRequest } from './api'
import { requestMessages, type RequestText } from './messages'

const { Title, Paragraph, Text } = Typography
const TABS = ['Pending', 'Booked', 'Declined'] as const

export function RequestsPage() {
  const t = useT(requestMessages)
  const [status, setStatus] = useState<(typeof TABS)[number]>('Pending')
  const [booking, setBooking] = useState<QueuedRequest | undefined>()
  const [declining, setDeclining] = useState<QueuedRequest | undefined>()
  const [notice, setNotice] = useState<Worded<RequestText> | undefined>()
  const queue = useQuery({ queryKey: ['booking-requests', status], queryFn: () => requestsApi.queue(status) })

  return (
    <>
      <Title level={2}>{t('title')}</Title>
      <Paragraph>{t('intro')}</Paragraph>
      {notice !== undefined && <Alert type="success" showIcon closable title={notice.text(t)} onClose={() => setNotice(undefined)} style={{ marginBottom: 16 }} />}
      <Tabs activeKey={status} onChange={(k) => setStatus(k as (typeof TABS)[number])} items={TABS.map((s) => ({ key: s, label: t(`tab.${s}`) }))} />
      <Table<QueuedRequest>
        rowKey="id"
        size="middle"
        loading={queue.isLoading}
        dataSource={queue.data?.requests ?? []}
        locale={{ emptyText: t('empty') }}
        pagination={{ pageSize: 20, hideOnSinglePage: true }}
        columns={[
          { title: t('col.reference'), dataIndex: 'reference', render: (r: string) => <Text code style={{ whiteSpace: 'nowrap' }}>{r}</Text> },
          {
            title: t('col.who'),
            render: (_, r) => (
              <>
                <div>{r.fullName}</div>
                <Text type="secondary">{r.phone}{r.email === null ? '' : ` · ${r.email}`}</Text>
                {r.phoneMatch !== null && <div><Tag color="blue" data-testid="phone-match">{t('match', { name: r.phoneMatch.name })}</Tag></div>}
              </>
            ),
          },
          {
            title: t('col.wants'),
            render: (_, r) => (
              <>
                <div>{t('wants', { date: r.preferredDate, period: t(`period.${r.preferredPeriod}`) })}</div>
                {r.service !== null && <Text type="secondary">{r.service}</Text>}
              </>
            ),
          },
          { title: t('col.note'), dataIndex: 'note', render: (n: string | null) => n ?? '—' },
          { title: t('col.sent'), render: (_, r) => formatClinicTime(r.submitted) },
          status === 'Pending'
            ? {
                title: t('col.actions'),
                render: (_, r) => (
                  <Space>
                    <Button type="primary" size="small" aria-label={t('book.aria', { name: r.fullName })} onClick={() => setBooking(r)}>{t('book.button')}</Button>
                    <Button size="small" danger aria-label={t('decline.aria', { name: r.fullName })} onClick={() => setDeclining(r)}>{t('decline.button')}</Button>
                  </Space>
                ),
              }
            : {
                title: t('col.outcome'),
                render: (_, r) => r.handled === null ? null : (
                  <Actor>
                    {`${r.handled.declineReason === null
                      ? t('outcome.booked', { by: r.handled.by })
                      : t('outcome.declined', { by: r.handled.by, reason: r.handled.declineReason })} · ${formatClinicTime(r.handled.at)}`}
                  </Actor>
                ),
              },
        ]}
      />
      <BookModal request={booking} onClose={() => setBooking(undefined)} onDone={(name, when) => setNotice({ text: (tr) => tr('book.done', { name, when }) })} />
      <DeclineModal request={declining} onClose={() => setDeclining(undefined)} onDone={(name) => setNotice({ text: (tr) => tr('decline.done', { name }) })} />
    </>
  )
}

interface BookValues {
  personId: string
  doctorId: string
  chairId?: string
  date: Dayjs
  time: Dayjs
  durationMinutes: number
  type: BookFromRequestBody['type']
}
const BOOK_FIELDS = ['personId', 'doctorId', 'chairId', 'date', 'time', 'durationMinutes'] as const
const NEW = 'new'

function BookModal({ request, onClose, onDone }: { request: QueuedRequest | undefined; onClose: () => void; onDone: (name: string, when: string) => void }) {
  const t = useT(requestMessages)
  const queryClient = useQueryClient()
  const [form] = Form.useForm<BookValues>()
  const options = useQuery({ queryKey: ['scheduling-options'], queryFn: schedulingApi.options, enabled: request !== undefined })
  const book = useMutation<{ scheduledAt: string }, ApiError, BookValues>({
    mutationFn: (v) => requestsApi.book(request?.id ?? '', {
      personId: v.personId === NEW ? null : v.personId, doctorId: v.doctorId, chairId: v.chairId ?? null, assistantId: null,
      date: v.date.format('YYYY-MM-DD'), time: v.time.format('HH:mm'), durationMinutes: v.durationMinutes, type: v.type,
    }),
    onSuccess: async (r) => {
      onDone(request?.fullName ?? '', r.scheduledAt.slice(0, 16))
      onClose()
      await queryClient.invalidateQueries({ queryKey: ['booking-requests'] })
    },
    onError: (error) => applyFieldError(form, error, fieldIn(BOOK_FIELDS)),
  })
  const required = [{ required: true, message: t('required') }]

  return (
    <Modal
      open={request !== undefined}
      title={request === undefined ? '' : t('book.title', { name: request.fullName, reference: request.reference })}
      okText={t('book.ok')}
      confirmLoading={book.isPending}
      onOk={() => form.submit()}
      onCancel={onClose}
      afterOpenChange={(open) => { if (!open) book.reset() }}
      destroyOnHidden
      width={620}
    >
      {request !== undefined && (
        <Form<BookValues>
          form={form}
          layout="vertical"
          onFinish={(v) => book.mutate(v)}
          initialValues={{
            personId: request.phoneMatch?.personId ?? NEW,
            date: dayjs(request.preferredDate),
            time: dayjs(`${request.preferredDate}T${PERIOD_START[request.preferredPeriod]}`),
            durationMinutes: 30,
            type: 'Consultation',
          }}
        >
          <Form.Item label={t('book.person')} name="personId">
            <Radio.Group>
              <Space direction="vertical">
                {request.phoneMatch !== null && <Radio value={request.phoneMatch.personId}>{t('book.matched', { name: request.phoneMatch.name })}</Radio>}
                <Radio value={NEW}>{t('book.newPerson', { name: request.fullName, phone: request.phone })}</Radio>
              </Space>
            </Radio.Group>
          </Form.Item>
          {/* A fixed grid: a refusal shown under one field wraps inside its column instead of pushing the others aside. */}
          <Row gutter={12}>
            <Col span={14}>
              <Form.Item label={t('book.doctor')} name="doctorId" rules={required}>
                <Select aria-label={t('book.doctor')} showSearch optionFilterProp="label"
                  options={(options.data?.doctors ?? []).filter((d) => d.bookable).map((d) => ({ value: d.id, label: d.fullName }))} />
              </Form.Item>
            </Col>
            <Col span={10}>
              <Form.Item label={t('book.chair')} name="chairId">
                <Select aria-label={t('book.chair')} allowClear
                  options={(options.data?.chairs ?? []).filter((c) => c.bookable).map((c) => ({ value: c.id, label: c.code }))} />
              </Form.Item>
            </Col>
            <Col span={7}>
              <Form.Item label={t('book.date')} name="date" rules={required}><DatePicker aria-label={t('book.date')} format="YYYY-MM-DD" style={{ width: '100%' }} /></Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label={t('book.time')} name="time" rules={required}><TimePicker aria-label={t('book.time')} format="HH:mm" minuteStep={5} style={{ width: '100%' }} /></Form.Item>
            </Col>
            <Col span={5}>
              <Form.Item label={t('book.duration')} name="durationMinutes" rules={required}><InputNumber aria-label={t('book.duration')} min={5} max={480} step={5} style={{ width: '100%' }} /></Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label={t('book.type')} name="type">
                <Select options={(['Consultation', 'Procedure', 'Followup'] as const).map((v) => ({ value: v, label: v }))} />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      )}
      {book.isError && fieldIn(BOOK_FIELDS)(book.error.field ?? '') === undefined && <Alert type="error" showIcon title={errorText(book.error)} />}
    </Modal>
  )
}

function DeclineModal({ request, onClose, onDone }: { request: QueuedRequest | undefined; onClose: () => void; onDone: (name: string) => void }) {
  const t = useT(requestMessages)
  const queryClient = useQueryClient()
  const [form] = Form.useForm<{ reason: string }>()
  const decline = useMutation<{ status: string }, ApiError, { reason: string }>({
    mutationFn: ({ reason }) => requestsApi.decline(request?.id ?? '', reason.trim()),
    onSuccess: async () => {
      onDone(request?.fullName ?? '')
      onClose()
      await queryClient.invalidateQueries({ queryKey: ['booking-requests'] })
    },
    onError: (error) => applyFieldError(form, error, fieldIn(['reason'] as const)),
  })
  return (
    <Modal
      open={request !== undefined}
      title={request === undefined ? '' : t('decline.title', { name: request.fullName, reference: request.reference })}
      okText={t('decline.ok')}
      okButtonProps={{ danger: true }}
      confirmLoading={decline.isPending}
      onOk={() => form.submit()}
      onCancel={onClose}
      afterOpenChange={(open) => { if (!open) decline.reset() }}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" onFinish={(v) => decline.mutate(v)}>
        <Form.Item label={t('decline.reason')} name="reason" rules={[{ required: true, whitespace: true, message: t('required') }]}>
          <Input.TextArea aria-label={t('decline.reason')} rows={3} maxLength={500} />
        </Form.Item>
      </Form>
      {decline.isError && decline.error.field !== 'reason' && <Alert type="error" showIcon title={errorText(decline.error)} />}
    </Modal>
  )
}
