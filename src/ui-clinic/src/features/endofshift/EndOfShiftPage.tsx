/**
 * The end-of-shift checklist (slice S12, TT08: "Cuối ca rà hàng chờ, thanh
 * toán chưa xác nhận, việc chờ labo và các cuộc gọi còn mở"): four piles —
 * open waits, unconfirmed payments, lab work outstanding, open calls — each
 * row with its owner and the next due time, overdue first. Which item goes in
 * which pile is the API's (`domain/end-of-shift.ts`); the page only shows it.
 */

import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Card, Space, Table, Tag, Typography } from 'antd'
import { Link } from 'react-router-dom'

import { errorText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import { endOfShiftApi, SWEEPS, type SweepRow } from './api'
import { endOfShiftMessages } from './messages'

const { Title, Paragraph, Text } = Typography

export function EndOfShiftPage() {
  const t = useT(endOfShiftMessages)
  const sweep = useQuery({ queryKey: ['end-of-shift'], queryFn: () => endOfShiftApi.get() })

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Title level={2}>{t('title')}</Title>
        <Paragraph>{t('intro')}</Paragraph>
        <Space>
          {sweep.data !== undefined && <Text type="secondary">{t('asOf', { date: sweep.data.now.date, time: sweep.data.now.time })}</Text>}
          <Button size="small" loading={sweep.isFetching} onClick={() => void sweep.refetch()}>{t('refresh')}</Button>
        </Space>
      </div>
      {sweep.isError && <Alert type="error" showIcon message={errorText(sweep.error)} />}
      {SWEEPS.map((pile) => {
        const rows = sweep.data?.sweeps[pile] ?? []
        return (
          <Card
            key={pile}
            title={<span>{t(`sweep.${pile}`)} <Tag color={rows.length === 0 ? 'green' : 'orange'}>{rows.length}</Tag></span>}
          >
            <Table<SweepRow>
              rowKey="id"
              size="small"
              dataSource={rows}
              loading={sweep.isLoading}
              pagination={false}
              locale={{ emptyText: t('sweep.clear') }}
              columns={[
                { title: t('col.patient'), dataIndex: 'patient', key: 'patient', width: 200 },
                {
                  title: t('col.what'),
                  key: 'what',
                  render: (_v: unknown, r: SweepRow) => (
                    <span>
                      <Tag>{t.value('what', r.what)}</Tag>
                      {r.detail}
                      <Text type="secondary"> · {t(`kind.${r.kind}`)}</Text>
                    </span>
                  ),
                },
                { title: t('col.owner'), dataIndex: 'owner', key: 'owner', width: 180 },
                {
                  title: t('col.next'),
                  key: 'next',
                  width: 220,
                  render: (_v: unknown, r: SweepRow) =>
                    r.nextDue === null
                      ? <Tag color="red">{t('noTime')}</Tag>
                      : <span>{r.nextDue.date} {r.nextDue.time} {r.overdue && <Tag color="red">{t('overdue')}</Tag>}</span>,
                },
                {
                  key: 'open',
                  width: 130,
                  render: (_v: unknown, r: SweepRow) => (
                    <Link to={r.kind === 'task' ? '/follow-ups' : '/reception'}>
                      <Button size="small">{t(r.kind === 'task' ? 'open.task' : 'open.wait')}</Button>
                    </Link>
                  ),
                },
              ]}
            />
          </Card>
        )
      })}
    </Space>
  )
}
