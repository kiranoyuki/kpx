/**
 * A procedure's decisions, oldest first, each with who recorded it
 * (`procedure_decision.decided_by`, slice S14). Opened from the plan's table.
 */

import { useQuery } from '@tanstack/react-query'
import { List, Typography } from 'antd'

import { Actor } from '../../shared/components/Actor'
import { useT } from '../../shared/i18n/messages'
import { formatClinicTime } from '../billing/api'
import { planningApi } from './api'
import { planningMessages } from './messages'

export function DecisionHistory({ procedureId }: { procedureId: string }) {
  const t = useT(planningMessages)
  const decisions = useQuery({ queryKey: ['decisions', procedureId], queryFn: () => planningApi.decisions(procedureId) })
  return (
    <List
      size="small"
      loading={decisions.isLoading}
      header={<Typography.Text strong>{t('decisions.title')}</Typography.Text>}
      dataSource={decisions.data?.decisions ?? []}
      locale={{ emptyText: t('decisions.empty') }}
      renderItem={(d) => (
        <List.Item data-testid="decision">
          <span>
            {t.value('status', d.toStatus)}
            {d.reason !== null && <Typography.Text type="secondary"> — {d.reason}</Typography.Text>}
          </span>
          <Actor>{t('decisions.by', { name: d.decidedByName, at: formatClinicTime(d.decidedAt) })}</Actor>
        </List.Item>
      )}
    />
  )
}
