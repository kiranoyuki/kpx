/**
 * A patient's clinical audit trail (slice S13), newest first: who typed each
 * entry, their role, when, what the record said before and after, and why.
 * Read-only by design — the trail has no edit or delete (rule 129).
 */

import { useQuery } from '@tanstack/react-query'
import { Alert, Drawer, Empty, Space, Tag, Timeline, Typography } from 'antd'

import { useT } from '../../shared/i18n/messages'
import { clinicalApi, type ClinicalTrailEntry } from './api'
import { trailMessages } from './trailMessages'

const { Paragraph, Text } = Typography

const ACTION_COLOR: Record<string, string> = {
  Created: 'green',
  Updated: 'blue',
  Corrected: 'gold',
  EnteredInError: 'default',
}

const clinicTime = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' })

export function TrailDrawer({ personId, open, onClose }: { personId: string; open: boolean; onClose: () => void }) {
  const t = useT(trailMessages)
  const trail = useQuery({ queryKey: ['trail', personId], queryFn: () => clinicalApi.trail(personId), enabled: open })

  const item = (e: ClinicalTrailEntry) => ({
    key: e.id,
    color: ACTION_COLOR[e.action] ?? 'gray',
    content: (
      <div data-testid="trail-entry">
        <Space wrap size={4}>
          <Tag color={ACTION_COLOR[e.action]}>{t.value('action', e.action)}</Tag>
          <Tag>{t.value('entity', e.entityType)}</Tag>
          <Text type="secondary">{clinicTime.format(new Date(e.recordedAt))}</Text>
        </Space>
        <div>
          <Text strong>{e.summary}</Text>
        </div>
        {e.beforeSummary !== null && (
          <div>
            <Text type="secondary">{t('trail.before')}: </Text>
            <Text delete>{e.beforeSummary}</Text>
          </div>
        )}
        {e.afterSummary !== null && (
          <div>
            <Text type="secondary">{t('trail.after')}: </Text>
            {e.afterSummary}
          </div>
        )}
        {e.reason !== null && (
          <div>
            <Text type="secondary">{t('trail.reason')}: </Text>
            <Text italic>{e.reason}</Text>
          </div>
        )}
        <Text type="secondary">
          {t('trail.by', { name: e.recordedBy.name, role: t.value('role', e.recordedBy.role) })}
        </Text>
      </div>
    ),
  })

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size={560}
      title={t('trail.title', { patient: trail.data?.patientName ?? '' })}
    >
      <Paragraph type="secondary">{t('trail.intro')}</Paragraph>
      {trail.isError && <Alert type="error" showIcon title={trail.error.message} />}
      {trail.data !== undefined &&
        (trail.data.entries.length === 0 ? (
          <Empty description={t('trail.empty')} />
        ) : (
          <Timeline items={trail.data.entries.map(item)} />
        ))}
    </Drawer>
  )
}
