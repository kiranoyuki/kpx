import { useLabOrders, isOpenOrder, type LabOrder } from './api'
import { labMessages } from './messages'
import { useLabWords } from './useLabWords'
import { useT } from '../../shared/i18n/messages'

/** Beside a service: the labo its work is at, or came back from and is not fitted yet. */
export function WhereAtLab({ procedureId, orders }: { procedureId: string; orders: readonly LabOrder[] }) {
  const words = useLabWords()
  const order = orders.find((o) => isOpenOrder(o) && o.items.some((i) => i.id === procedureId))
  return order === undefined ? null : <span className={order.state === 'Late' ? 'k-bad' : undefined}>{words.where(order)}</span>
}

/** Under a service: the labo's items it was last sent with. */
export function LabItems({ procedureId, orders }: { procedureId: string; orders: readonly LabOrder[] }) {
  const t = useT(labMessages)
  const its = orders.filter((o) => o.state !== 'Cancelled' && o.items.some((i) => i.id === procedureId))
  const made = (its.find(isOpenOrder) ?? its[0])?.trips[0]?.prices.filter((p) => p.procedureId === procedureId && p.item !== null) ?? []
  return made.length === 0 ? null : <div className="k-sub" data-testid="lab-items">{t('itemsAre', { items: made.map((p) => [p.units > 1 && p.units, p.item].filter(Boolean).join(' ')).join(', ') })}</div>
}

/** Before a plan is finished or cancelled: its work that is still at a labo, or back and not fitted. It warns, and stops nothing. */
export function LabWorkLeft({ planId }: { planId: string }) {
  const t = useT(labMessages)
  const words = useLabWords()
  const left = (useLabOrders({ planId }).data?.orders ?? []).filter(isOpenOrder)
  if (left.length === 0) return null
  return <div className="k-notice" data-testid="lab-work-left" style={{ marginTop: 10 }}>{left.map((o) => <div key={o.id}>{t(o.state === 'Back' ? 'leftBack' : 'leftAt', { work: words.work(o), where: words.where(o) })}</div>)}</div>
}
