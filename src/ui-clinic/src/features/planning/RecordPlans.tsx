/** Which clinical record a plan belongs to, and which plans a record has (`decisions.md`, 2026-12-28). */

import { Button } from 'antd'
import { Link } from 'react-router-dom'

import { useClinic, type PlanEntry } from '../../shared/desk/api'
import { planStage } from '../../shared/desk/format'
import { Empty, Sheet, Status, Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import type { ChartRecord, PatientChart } from '../clinical/api'
import { recordMessages } from '../clinical/recordMessages'
import { recordName, recordPath } from '../clinical/records'
import { planMessages } from './messages'

/** "Hồ sơ 12/2026" on a plan: it opens that record. */
export function RecordTag({ plan, records }: { plan: Pick<PlanEntry, 'personId' | 'record'>; records: readonly ChartRecord[] }) {
  const r = useT(recordMessages)
  return <Link className="k-tag" to={recordPath(plan.personId, plan.record.inUse ? undefined : plan.record.id)}>{r('recordOf', { name: recordName(plan.record.openedAt, records) })}</Link>
}

/** Where services are added to this plan: on its record. One of an older record takes no more, so they go on the one in use. */
export function WhereToAdd({ plan, records }: { plan: Pick<PlanEntry, 'id' | 'personId' | 'record'>; records: readonly ChartRecord[] }) {
  const t = useT(planMessages)
  const inUse = records.find((r) => r.inUse)
  if (inUse === undefined) return null
  return <>{!plan.record.inUse && `${t('takesNoMore')} `}<Link to={plan.record.inUse ? `/plans/${plan.id}/record` : recordPath(plan.personId)}>{t('addOn', { name: recordName(inUse.openedAt, records) })}</Link></>
}

/** The plans of the record being read. `onNew`: another one beside those there; the first is made with its first service. */
export function RecordPlans({ chart, record, onNew }: { chart: PatientChart; record: ChartRecord; onNew?: (() => void) | undefined }) {
  const t = useT(planMessages)
  const query = useClinic<{ plans: PlanEntry[] }>(`/patients/${chart.personId}/plans`)
  const plans = query.data?.plans.filter((p) => p.record.id === record.id)
  return (
    <Sheet title={t('ofRecord', { name: recordName(record.openedAt, chart.records) })} extra={onNew !== undefined && plans !== undefined && plans.length > 0 && <Button onClick={onNew}>{t('new')}</Button>}>
      {plans === undefined ? <div className="k-pad"><Waiting query={query} /></div> : plans.length === 0 ? <Empty>{record.inUse ? t('noneOnRecord') : t('noneOnOld')}</Empty> : (
        <ul className="k-list">
          {plans.map((p) => (
            <li key={p.id} data-testid="record-plan">
              <div><Link to={`/plans/${p.id}`}><b>{p.title}</b></Link><div className="k-sub">{t('services', { n: p.total })}{p.open > 0 && `, ${t('undone', { n: p.open })}`}</div></div>
              <Status of="plan" value={planStage(p)} />
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}
