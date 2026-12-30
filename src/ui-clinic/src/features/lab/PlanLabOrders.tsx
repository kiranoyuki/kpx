import { Button } from 'antd'

import type { PlanPageData } from '../../shared/desk/api'
import { money } from '../../shared/desk/format'
import { Empty, Sheet, Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { useLabOrders } from './api'
import { labMessages } from './messages'
import { OrderCard } from './OrderCard'
import { useLabForms } from './useLabForms'

/** On a plan's own page: its work at the labos. A closed plan that never sent any has nothing to say here. */
export function PlanLabOrders({ plan, live }: { plan: PlanPageData; live: boolean }) {
  const t = useT(labMessages)
  const forms = useLabForms()
  const seesMoney = useSeesMoney()
  const query = useLabOrders({ planId: plan.id })
  if (query.data === undefined) return <Sheet title={t('title')} pad><Waiting query={query} /></Sheet>
  const { orders } = query.data
  if (orders.length === 0 && !live) return null
  return (
    <Sheet
      title={<>{t('title')} <span className="k-dim">{orders.length}</span></>}
      extra={(
        <div className="k-row" style={{ gap: '8px 14px' }}>
          {seesMoney && orders.length > 0 && <span className="k-sub">{t('totalCost')} <b className="k-num">{money(orders.reduce((sum, o) => sum + (o.state === 'Cancelled' ? 0 : o.costVnd), 0))}</b></span>}
          {live && <Button onClick={() => forms.send(plan, orders)}>{t('send')}</Button>}
        </div>
      )}
    >
      {plan.status === 'Completed' && <p className="k-sub" style={{ padding: '12px 16px 0' }}>{t('onlyAgain')}</p>}
      {orders.length === 0 ? <Empty>{t('noneOnPlan')}</Empty> : orders.map((o) => <OrderCard key={o.id} order={o} />)}
    </Sheet>
  )
}
