/**
 * Payroll (slice S20), for the manager and the accountant: a month's pay runs,
 * what is in each, approval and payment, adjustments, and the receptionist
 * KPI. The API decides every rule; a refusal shows as its catalogue wording,
 * on the field it names where the form has one.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Col, DatePicker, Descriptions, Form, Input, InputNumber, Modal, Radio, Row, Select, Space, Table, Tag, Typography } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { useState } from 'react'

import { useMe } from '../../shared/api/access'
import type { ApiError } from '../../shared/api/client'
import { applyFieldError, errorText, fieldIn } from '../../shared/forms/fieldErrors'
import { useT, type Worded } from '../../shared/i18n/messages'
import { formatClinicTime, formatVnd } from '../billing/api'
import { figuresOf, payrollApi, type AdjustmentInput, type PayRun, type PayRunSummary, type ReceptionistKpi } from './api'
import { payrollMessages, type PayrollText } from './messages'

const { Title, Paragraph, Text } = Typography
type Notice = Worded<PayrollText> | undefined
const STATUS_COLOR = { Draft: 'gold', Approved: 'blue', Paid: 'green' } as const

export function PayrollPage() {
  const t = useT(payrollMessages)
  const queryClient = useQueryClient()
  const [month, setMonth] = useState<Dayjs>(dayjs())
  const [staffId, setStaffId] = useState<string>()
  const [runId, setRunId] = useState<string>()
  const [adjusting, setAdjusting] = useState(false)
  const [notice, setNotice] = useState<Notice>()
  const m = month.format('YYYY-MM')
  const staff = useQuery({ queryKey: ['payroll', 'staff', m], queryFn: () => payrollApi.staff(m) })
  const runs = useQuery({ queryKey: ['payroll', 'runs', m], queryFn: () => payrollApi.runs(m) })
  const refresh = async (n: Notice, id?: string) => {
    setNotice(n)
    if (id !== undefined) setRunId(id)
    await queryClient.invalidateQueries({ queryKey: ['payroll'] })
  }
  const open = useMutation<PayRun, ApiError>({
    mutationFn: () => payrollApi.open(staffId ?? '', m),
    onSuccess: (r) => refresh({ text: (tr) => tr('done.opened', { name: r.staff.name }) }, r.id),
  })

  return (
    <>
      <Title level={2}>{t('title')}</Title>
      <Paragraph type="secondary">{t('intro')}</Paragraph>
      <Space wrap style={{ marginBottom: 16 }}>
        <DatePicker aria-label={t('month')} picker="month" format="YYYY-MM" value={month} allowClear={false}
          onChange={(d: Dayjs | null) => { if (d !== null) { setMonth(d); setRunId(undefined); setNotice(undefined) } }} />
        <Select aria-label={t('staff')} placeholder={t('staff')} style={{ width: 240 }} value={staffId} onChange={setStaffId}
          options={(staff.data?.staff ?? []).map((s) => ({ value: s.id, label: s.name }))} />
        <Button type="primary" disabled={staffId === undefined} loading={open.isPending} onClick={() => { setNotice(undefined); open.mutate() }}>{t('open')}</Button>
        <Button onClick={() => { setNotice(undefined); setAdjusting(true) }}>{t('adjust')}</Button>
      </Space>
      {open.isError && <Alert type="error" showIcon title={errorText(open.error)} style={{ marginBottom: 12 }} />}
      {notice !== undefined && <Alert type="success" showIcon closable title={notice.text(t)} onClose={() => setNotice(undefined)} style={{ marginBottom: 12 }} />}

      <Table<PayRunSummary>
        rowKey="id" size="small" pagination={false} loading={runs.isLoading} dataSource={runs.data ?? []}
        locale={{ emptyText: t('empty') }}
        rowClassName={(r) => (r.id === runId ? 'ant-table-row-selected' : '')}
        onRow={(r) => ({ onClick: () => { setRunId(r.id); setNotice(undefined) }, style: { cursor: 'pointer' } })}
        columns={[
          { title: t('col.staff'), render: (_, r) => r.staff.name },
          { title: t('col.status'), render: (_, r) => <Tag color={STATUS_COLOR[r.status]}>{t(`status.${r.status}`)}</Tag> },
          { title: t('col.hours'), align: 'right', render: (_, r) => (r.hoursWorked === 0 ? '—' : String(r.hoursWorked)) },
          { title: t('col.base'), align: 'right', render: (_, r) => formatVnd(r.basePayVnd) },
          { title: t('col.commission'), align: 'right', render: (_, r) => formatVnd(r.commissionVnd) },
          { title: t('col.credits'), align: 'right', render: (_, r) => formatVnd(r.creditsVnd) },
          { title: t('col.debits'), align: 'right', render: (_, r) => formatVnd(r.debitsVnd) },
          { title: t('col.net'), align: 'right', render: (_, r) => <Text strong>{formatVnd(r.netPayVnd)}</Text> },
        ]}
      />
      <RunDetail runId={runId} onDone={refresh} />
      <KpiPanel month={m} />
      <AdjustmentModal open={adjusting} staff={staff.data?.staff ?? []} onClose={() => setAdjusting(false)}
        onDone={(inRun) => { setAdjusting(false); void refresh({ text: (tr) => tr(inRun ? 'done.adjustedRun' : 'done.adjustedLater') }) }} />
    </>
  )
}

function RunDetail({ runId, onDone }: { runId: string | undefined; onDone: (n: Notice) => Promise<void> }) {
  const t = useT(payrollMessages)
  const me = useMe()
  const queryClient = useQueryClient()
  const run = useQuery({ queryKey: ['payroll', 'run', runId], queryFn: () => payrollApi.run(runId ?? ''), enabled: runId !== undefined })
  const act = useMutation<PayRun, ApiError, 'gather' | 'approve' | 'pay'>({
    mutationFn: (what) => {
      const r = run.data as PayRun
      return what === 'gather' ? payrollApi.gather(r.id) : what === 'approve' ? payrollApi.approve(r.id, figuresOf(r)) : payrollApi.pay(r.id)
    },
    onSuccess: (r, what) => onDone({ text: (tr) => (what === 'gather' ? tr('done.gathered') : what === 'approve' ? tr('done.approved', { net: formatVnd(r.netPayVnd) }) : tr('done.paid')) }),
    // A refused approval means the figures moved. The refusal undid its own gathering, so
    // gather again (the run is still a draft) and show the figures as they are now.
    onError: async (e, what) => {
      if (what === 'approve' && e.code.endsWith('_MISMATCH') && run.data !== undefined) await payrollApi.gather(run.data.id).catch(() => undefined)
      await queryClient.invalidateQueries({ queryKey: ['payroll'] })
    },
  })
  if (runId === undefined) return <Paragraph type="secondary" style={{ marginTop: 16 }}>{t('run.pick')}</Paragraph>
  const r = run.data
  if (r === undefined) return null
  const manager = me.data?.role === 'Manager'
  const confirmApproval = () => Modal.confirm({
    title: t('confirm.title', { name: r.staff.name }), content: t('confirm.body', { net: formatVnd(r.netPayVnd) }), okText: t('confirm.ok'),
    onOk: () => act.mutate('approve'),
  })
  const none = <Text type="secondary">{t('run.none')}</Text>
  return (
    <Card style={{ marginTop: 16 }} data-testid="pay-run-detail"
      title={<Space>{t('run.title', { name: r.staff.name, from: r.periodStart, to: r.periodEnd })}<Tag color={STATUS_COLOR[r.status]}>{t(`status.${r.status}`)}</Tag></Space>}
      extra={
        <Space>
          {r.status === 'Draft' && <Button onClick={() => act.mutate('gather')} loading={act.isPending && act.variables === 'gather'}>{t('run.gather')}</Button>}
          {r.status === 'Draft' && manager && <Button type="primary" onClick={confirmApproval}>{t('run.approve')}</Button>}
          {r.status === 'Approved' && <Button type="primary" onClick={() => act.mutate('pay')}>{t('run.pay')}</Button>}
        </Space>
      }>
      {act.isError && <Alert type="error" showIcon title={errorText(act.error)} style={{ marginBottom: 12 }} />}
      {r.status === 'Draft' && !manager && <Alert type="info" showIcon title={t('run.approveOnlyManager')} style={{ marginBottom: 12 }} />}
      <Descriptions size="small" column={{ xs: 1, sm: 3 }} bordered>
        <Descriptions.Item label={t('col.hours')}>{t('hours', { h: String(r.hoursWorked) })}</Descriptions.Item>
        <Descriptions.Item label={t('col.base')}>{formatVnd(r.basePayVnd)}</Descriptions.Item>
        <Descriptions.Item label={t('col.commission')}>{formatVnd(r.commissionVnd)}</Descriptions.Item>
        <Descriptions.Item label={t('col.credits')}>{formatVnd(r.creditsVnd)}</Descriptions.Item>
        <Descriptions.Item label={t('col.debits')}>{formatVnd(r.debitsVnd)}</Descriptions.Item>
        <Descriptions.Item label={t('col.net')}><Text strong data-testid="net-pay">{formatVnd(r.netPayVnd)}</Text></Descriptions.Item>
      </Descriptions>
      {r.approvedAt !== null && <Paragraph type="secondary" style={{ marginTop: 8 }}>{t('run.approvedBy', { by: r.approvedByName ?? r.approvedBy ?? '', at: formatClinicTime(r.approvedAt) })}{r.paidAt !== null && ` · ${t('run.paidAt', { at: formatClinicTime(r.paidAt) })}`}</Paragraph>}
      <Row gutter={16} style={{ marginTop: 12 }}>
        <Col xs={24} md={6}>
          <Title level={5}>{t('run.shifts', { count: String(r.shifts.length) })}</Title>
          {r.shifts.length === 0 ? none : r.shifts.map((s) => <div key={s.id}>{s.date} · {t('hours', { h: String(Math.round((s.minutes / 60) * 100) / 100) })}</div>)}
        </Col>
        <Col xs={24} md={8}>
          <Title level={5}>{t('run.commission', { count: String(r.commission.length) })}</Title>
          {r.commission.length === 0 ? none : r.commission.map((e) => <div key={e.id}>{e.earnedOn} · {e.sessionId ?? e.source} · {formatVnd(e.amountVnd)}</div>)}
        </Col>
        <Col xs={24} md={10}>
          <Title level={5}>{t('run.adjustments', { count: String(r.adjustments.length) })}</Title>
          {r.adjustments.length === 0 ? none : r.adjustments.map((a) => (
            <div key={a.id}><Tag color={a.direction === 'Credit' ? 'green' : 'red'}>{t(a.direction === 'Credit' ? 'credit' : 'debit')}</Tag>{formatVnd(a.amountVnd)} · {a.reason}</div>
          ))}
        </Col>
      </Row>
    </Card>
  )
}

const ADJUST_FIELDS = ['staffId', 'direction', 'amountVnd', 'reason'] as const

function AdjustmentModal({ open, staff, onClose, onDone }: { open: boolean; staff: Array<{ id: string; name: string }>; onClose: () => void; onDone: (inRun: boolean) => void }) {
  const t = useT(payrollMessages)
  const [form] = Form.useForm<AdjustmentInput>()
  const save = useMutation<{ payRunId: string | null }, ApiError, AdjustmentInput>({
    mutationFn: payrollApi.adjust,
    onSuccess: (a) => { form.resetFields(); onDone(a.payRunId !== null) },
    onError: (e) => { applyFieldError(form, e, fieldIn(ADJUST_FIELDS)) },
  })
  const required = [{ required: true, message: t('required') }]
  return (
    <Modal open={open} title={t('adjust.title')} onCancel={onClose} okText={t('adjust.save')} confirmLoading={save.isPending} onOk={() => form.submit()} destroyOnHidden>
      <Paragraph type="secondary">{t('adjust.intro')}</Paragraph>
      <Form form={form} layout="vertical" initialValues={{ direction: 'Credit' }} onFinish={(v) => save.mutate({ ...v, reason: v.reason.trim() })}>
        <Form.Item label={t('staff')} name="staffId" rules={required}>
          <Select aria-label={t('staff')} options={staff.map((s) => ({ value: s.id, label: s.name }))} />
        </Form.Item>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item label={t('adjust.direction')} name="direction" rules={required}>
              <Radio.Group options={[{ value: 'Credit', label: t('credit') }, { value: 'Debit', label: t('debit') }]} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item label={t('adjust.amount')} name="amountVnd" rules={required}>
              <InputNumber aria-label={t('adjust.amount')} min={1} step={10_000} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item label={t('adjust.reason')} name="reason" rules={[{ required: true, whitespace: true, message: t('required') }]}>
          <Input.TextArea aria-label={t('adjust.reason')} rows={2} maxLength={1000} />
        </Form.Item>
      </Form>
      {save.isError && fieldIn(ADJUST_FIELDS)(save.error.field ?? '') === undefined && <Alert type="error" showIcon title={errorText(save.error)} />}
    </Modal>
  )
}

function KpiPanel({ month }: { month: string }) {
  const t = useT(payrollMessages)
  const kpi = useQuery({ queryKey: ['payroll', 'kpi', month], queryFn: () => payrollApi.kpi(month) })
  return (
    <Card title={t('kpi.title')} size="small" style={{ marginTop: 16 }}>
      <Table<ReceptionistKpi> rowKey={(k) => k.staff.id} size="small" pagination={false} dataSource={kpi.data ?? []} loading={kpi.isLoading}
        columns={[
          { title: t('col.staff'), render: (_, k) => k.staff.name },
          { title: t('kpi.booked'), align: 'right', dataIndex: 'followUpsBooked' },
          { title: t('kpi.kept'), align: 'right', dataIndex: 'followUpsCompleted' },
          { title: t('kpi.registered'), align: 'right', dataIndex: 'patientsRegistered' },
          { title: t('kpi.firstVisits'), align: 'right', dataIndex: 'firstVisitsCompleted' },
          { title: t('kpi.bounties'), align: 'right', render: (_, k) => formatVnd(k.bountiesVnd) },
        ]}
      />
    </Card>
  )
}
