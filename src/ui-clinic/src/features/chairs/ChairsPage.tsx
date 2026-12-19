/**
 * The assistant's chair page (slice S8): one row per booked appointment on a
 * day, with the chair check — Preparing, Ready, or Blocked with its blocker,
 * owner and expected time — and the action to update it.
 *
 * The board polls like the reception queue, so a check made elsewhere shows
 * up without a reload. Times are the clinic wall times the API worded; the
 * page converts nothing (`conventions.md` §4). "Today" is the API's.
 */

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, DatePicker, Space, Table, Tag, Typography } from 'antd'
import type { TableProps } from 'antd'
import dayjs from 'dayjs'
import { useState } from 'react'

import { useT, type Translate, type Worded } from '../../shared/i18n/messages'
import { chairsApi, type ReadinessBoardEntry, type ReadinessCheck } from './api'
import { ChairChoicePanel } from './ChairChoicePanel'
import { HandoverList } from './HandoverList'
import { chairsMessages } from './messages'
import { ReadinessDialog } from './ReadinessDialog'

type ChairsText = typeof chairsMessages.en
type T = Translate<ChairsText>

const { Title, Paragraph, Text } = Typography

const BOARD_POLL_MS = 10_000

const READINESS_COLOR: Record<string, string> = { Preparing: 'blue', Ready: 'green', Blocked: 'orange' }

function ReadinessCell({ t, check }: { t: T; check: ReadinessCheck | null }) {
  if (check === null) return <Tag>{t('readiness.none')}</Tag>
  return (
    <div>
      <Tag color={READINESS_COLOR[check.status]}>{t.value('readiness', check.status)}</Tag>
      {check.status === 'Blocked' && <Text>{check.blockerReason}</Text>}
      <br />
      <Text type="secondary">
        {check.status === 'Blocked' && check.blockerOwner !== null && `${t('readiness.owner', { owner: check.blockerOwner })} · `}
        {check.expectedReady !== null && `${t('readiness.until', { time: check.expectedReady.time })} · `}
        {check.ready !== null && `${t('readiness.readySince', { time: check.ready.time })} · `}
        {t('readiness.checkedBy', { name: check.checkedBy, time: check.checked.time })}
      </Text>
      {check.note !== null && (
        <>
          <br />
          <Text type="secondary" italic>{check.note}</Text>
        </>
      )}
    </div>
  )
}

function columns(t: T, onSet: (entry: ReadinessBoardEntry) => void): TableProps<ReadinessBoardEntry>['columns'] {
  return [
    { title: t('col.time'), dataIndex: 'time', key: 'time', width: 72 },
    {
      title: t('col.patient'),
      key: 'patient',
      render: (_v: unknown, e: ReadinessBoardEntry) => (
        <span>
          {e.patient} <Tag>{t.value('appt', e.appointmentStatus)}</Tag>
        </span>
      ),
    },
    { title: t('col.doctor'), dataIndex: 'doctor', key: 'doctor' },
    { title: t('col.chair'), dataIndex: 'chair', key: 'chair', render: (v: string | null) => v ?? '—' },
    {
      title: t('col.readiness'),
      key: 'readiness',
      render: (_v: unknown, e: ReadinessBoardEntry) => <ReadinessCell t={t} check={e.readiness} />,
    },
    {
      title: t('col.actions'),
      key: 'actions',
      render: (_v: unknown, e: ReadinessBoardEntry) => (
        <Button size="small" onClick={() => onSet(e)}>
          {t('set.open')}
        </Button>
      ),
    },
  ]
}

export function ChairsPage() {
  const queryClient = useQueryClient()
  const t = useT(chairsMessages)
  const [date, setDate] = useState<string | undefined>(undefined)
  const [target, setTarget] = useState<ReadinessBoardEntry | null>(null)
  const [notice, setNotice] = useState<Worded<ChairsText> | undefined>(undefined)

  const board = useQuery({
    queryKey: ['chair-readiness', date],
    queryFn: () => chairsApi.board(date),
    refetchInterval: BOARD_POLL_MS,
  })

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Title level={2}>{t('title')}</Title>
        <Paragraph>{t('intro')}</Paragraph>
      </div>

      <HandoverList t={t} />

      <ChairChoicePanel t={t} />

      <Card>
        <Space size="middle" align="center" wrap style={{ marginBottom: 16 }}>
          <Title level={4} style={{ margin: 0 }}>
            {t('board.title')}
          </Title>
          <DatePicker
            aria-label={t('board.date')}
            format="YYYY-MM-DD"
            value={board.data === undefined ? null : dayjs(board.data.date)}
            allowClear={false}
            onChange={(value) => {
              if (value !== null) setDate(value.format('YYYY-MM-DD'))
            }}
          />
        </Space>
        {board.isError && <Alert type="error" showIcon message={board.error.message} />}
        {notice !== undefined && <Alert type="success" showIcon message={notice.text(t)} style={{ marginBottom: 16 }} />}
        <Table<ReadinessBoardEntry>
          rowKey="appointmentId"
          columns={columns(t, setTarget)}
          dataSource={board.data?.appointments ?? []}
          loading={board.isLoading}
          pagination={false}
          locale={{ emptyText: t('board.empty') }}
        />
      </Card>

      <ReadinessDialog
        t={t}
        entry={target}
        chairs={board.data?.chairs ?? []}
        onClose={() => setTarget(null)}
        onDone={(done) => {
          setTarget(null)
          setNotice(done)
          void queryClient.invalidateQueries({ queryKey: ['chair-readiness'] })
          void queryClient.invalidateQueries({ queryKey: ['visit-queue'] })
        }}
      />
    </Space>
  )
}
