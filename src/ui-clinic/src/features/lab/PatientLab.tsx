/** "Labo" on a patient's page: all their work at the labos, under the plan it belongs to. */

import { Button } from 'antd'
import type { UseQueryResult } from '@tanstack/react-query'
import { Link } from 'react-router-dom'

import type { PlanEntry } from '../../shared/desk/api'
import { planStage } from '../../shared/desk/format'
import { Empty, Sheet, Status, Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import type { ChartRecord } from '../clinical/api'
import { isLive } from '../planning/openPlan'
import { RecordTag } from '../planning/RecordPlans'
import type { LabOrder } from './api'
import { labMessages } from './messages'
import { OrderCard } from './OrderCard'
import { useLabForms } from './useLabForms'

export function PatientLab({ person, plans: query, orders: sent, records }: {
  person: { id: string; fullName: string }
  plans: UseQueryResult<{ plans: PlanEntry[] }>
  orders: UseQueryResult<{ orders: LabOrder[] }>
  records: readonly ChartRecord[] | undefined
}) {
  const t = useT(labMessages)
  const forms = useLabForms()
  if (query.data === undefined || sent.data === undefined) return <Waiting query={query.data === undefined ? query : sent} />
  const { plans } = query.data
  const { orders } = sent.data
  const canSend = plans.some(isLive)
  return (
    <Sheet
      title={<>{t('title')} <span className="k-dim">{orders.length}</span></>}
      extra={canSend && <Button type="primary" onClick={() => void forms.sendFor(person)}>{t('send')}</Button>}
    >
      {orders.length === 0 ? <Empty>{t('never')}</Empty> : plans.filter((p) => orders.some((o) => o.planId === p.id)).map((p) => (
        <section key={p.id} className="k-planorders" aria-label={p.title}>
          <header>
            <div className="k-row" style={{ gap: '4px 12px' }}><Link to={`/plans/${p.id}`}><b>{p.title}</b></Link>{records !== undefined && <RecordTag plan={p} records={records} />}<Status of="plan" value={planStage(p)} /></div>
            <Link className="k-sub" to={`/plans/${p.id}`}>{t('openPlan')}</Link>
          </header>
          {orders.filter((o) => o.planId === p.id).map((o) => <OrderCard key={o.id} order={o} />)}
        </section>
      ))}
      {!canSend && <p className="k-footnote">{t('noOpenPlan')}</p>}
    </Sheet>
  )
}
