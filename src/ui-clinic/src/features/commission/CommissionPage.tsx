/**
 * Commission (slice S19), for the manager and the accountant: one staff
 * member's month of commission, line by line, and the month's pay run. The
 * API decides every rule; a refusal shows as its catalogue wording.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, DatePicker, Select, Space, Table, Tag, Typography } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { useState } from 'react'

import type { ApiError } from '../../shared/api/client'
import { errorText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import { formatVnd } from '../billing/api'
import { commissionApi, type CommissionLine, type PayRunSummary } from './api'
import { commissionMessages } from './messages'

const { Title, Paragraph, Text } = Typography

export function CommissionPage() {
  const t = useT(commissionMessages)
  const queryClient = useQueryClient()
  const [staffId, setStaffId] = useState<string>()
  const [month, setMonth] = useState<Dayjs>(dayjs())
  const [opened, setOpened] = useState<number>()
  const m = month.format('YYYY-MM')
  const staff = useQuery({ queryKey: ['commission', 'staff'], queryFn: commissionApi.staff })
  const chosen = staffId ?? staff.data?.staff[0]?.id
  const lines = useQuery({ queryKey: ['commission', chosen, m], queryFn: () => commissionApi.month(chosen ?? '', m), enabled: chosen !== undefined })
  const runs = useQuery({ queryKey: ['payroll', 'runs', m], queryFn: () => commissionApi.runs(m) })
  const run = runs.data?.find((r) => r.staff.id === chosen)
  const open = useMutation<PayRunSummary & { commission?: unknown[] }, ApiError>({
    mutationFn: () => commissionApi.openRun(chosen ?? '', m),
    onSuccess: async (r) => {
      setOpened(r.commission?.length ?? 0)
      await queryClient.invalidateQueries({ queryKey: ['commission'] })
      await queryClient.invalidateQueries({ queryKey: ['payroll'] })
    },
  })
  const reset = () => { setOpened(undefined); open.reset() }

  return (
    <>
      <Title level={2}>{t('title')}</Title>
      <Paragraph type="secondary">{t('intro')}</Paragraph>
      <Space wrap style={{ marginBottom: 16 }}>
        <Select aria-label={t('staff')} style={{ width: 260 }} value={chosen} onChange={(v: string) => { setStaffId(v); reset() }}
          options={(staff.data?.staff ?? []).map((s) => ({ value: s.id, label: s.name }))} />
        <DatePicker aria-label={t('month')} picker="month" format="YYYY-MM" value={month} allowClear={false}
          onChange={(d: Dayjs | null) => { if (d !== null) { setMonth(d); reset() } }} />
      </Space>

      <Card title={t('run.title')} size="small" style={{ marginBottom: 16 }}>
        {run === undefined ? (
          <Space orientation="vertical">
            <Text>{t('run.none', { month: m })}</Text>
            <Button type="primary" disabled={chosen === undefined} loading={open.isPending} onClick={() => open.mutate()}>{t('run.open', { month: m })}</Button>
          </Space>
        ) : (
          <Space orientation="vertical">
            <Text data-testid="pay-run">
              {t(run.status === 'Draft' ? 'run.summary' : 'run.summaryFinal', { status: t(`status.${run.status}` as 'status.Draft'), from: run.periodStart, to: run.periodEnd, commission: formatVnd(run.commissionVnd), net: formatVnd(run.netPayVnd) })}
            </Text>
            {run.status === 'Draft' && <Text type="secondary">{t('run.later')}</Text>}
          </Space>
        )}
        {opened !== undefined && <Alert style={{ marginTop: 12 }} type="success" showIcon title={t('run.opened', { count: String(opened) })} />}
        {open.isError && <Alert style={{ marginTop: 12 }} type="error" showIcon title={errorText(open.error)} />}
      </Card>

      <Table<CommissionLine>
        rowKey="id"
        size="small"
        loading={lines.isLoading}
        dataSource={lines.data?.entries ?? []}
        pagination={false}
        locale={{ emptyText: t('empty') }}
        columns={[
          { title: t('col.earned'), dataIndex: 'earnedOn' },
          { title: t('col.work'), render: (_, e) => (e.sessionId === null ? t('event') : `${e.work ?? ''} · ${e.sessionId}`) },
          {
            title: t('col.rule'),
            render: (_, e) => <>{e.rule.type === 'Percentage' ? `${String(e.rule.value)}%` : `${formatVnd(e.rule.value)} ${t('fixed')}`} <Tag>{t(`scope.${e.rule.scope}`)}</Tag></>,
          },
          { title: t('col.base'), align: 'right', render: (_, e) => (e.sessionId === null ? '—' : formatVnd(e.baseVnd)) },
          { title: t('col.amount'), align: 'right', render: (_, e) => <Text strong>{formatVnd(e.amountVnd)}</Text> },
          { title: t('col.state'), render: (_, e) => (e.settled ? <Tag color="green">{t('settled')}</Tag> : <Tag color="gold">{t('pending')}</Tag>) },
        ]}
        footer={() => <Text strong data-testid="commission-total">{t('total', { month: m, amount: formatVnd(lines.data?.totalVnd ?? 0) })}</Text>}
      />
    </>
  )
}
