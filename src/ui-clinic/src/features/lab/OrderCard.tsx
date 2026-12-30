/** One order: what it is for, where it stands, what to do next, and every trip to the labo. */

import { Button } from 'antd'
import { Fragment } from 'react'

import { dayOf, daysApart, money } from '../../shared/desk/format'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { inLines, type LabOrder } from './api'
import { Cost, PriceLine } from './Cost'
import { labMessages } from './messages'
import { useLabForms } from './useLabForms'
import { useLabWords } from './useLabWords'

export function OrderButtons({ order }: { order: LabOrder }) {
  const t = useT(labMessages)
  const forms = useLabForms()
  if (order.state === 'Late' || order.state === 'Out') return <Button type={order.state === 'Late' ? 'primary' : 'default'} onClick={() => forms.receive(order)}>{t('receive')}</Button>
  if (order.state === 'Cancelled') return null
  return (
    <>
      {order.planStatus !== 'Cancelled' && <Button onClick={() => forms.sendAgain(order)}>{t('again')}</Button>}
      {order.state === 'Back' && <Button type="primary" onClick={() => forms.fit(order)}>{t('fit')}</Button>}
    </>
  )
}

export function OrderCard({ order }: { order: LabOrder }) {
  const t = useT(labMessages)
  const words = useLabWords()
  const forms = useLabForms()
  const seesMoney = useSeesMoney()
  return (
    <article className="k-order" data-testid="lab-order">
      <div>
        <div>
          <h3>{words.work(order)}</h3>
          <div className="k-row k-sub" style={{ gap: '2px 14px' }}>
            <span className={`k-st k-lab${order.state}`}>{words.state(order)}</span>
            <span>{order.lab.name}</span>
            {order.shade !== null && <span>{t('shade', { shade: order.shade })}</span>}
            {seesMoney && order.state !== 'Cancelled' && <><span className="k-num">{t('costIs', { amount: money(order.costVnd) })}</span>{order.notWritten > 0 && <span className="k-flag">{t('notWritten', { n: order.notWritten })}</span>}</>}
          </div>
          {order.cancelReason !== null && <div className="k-sub">{t('cancelledFor', { reason: order.cancelReason })}</div>}
        </div>
        <div className="k-row">
          <OrderButtons order={order} />
          {order.state !== 'Cancelled' && <button type="button" className="k-link" aria-label={t('changeOf', { work: words.work(order) })} onClick={() => void forms.change(order)}>{t('change')}</button>}
        </div>
      </div>
      <div className="k-scroll">
        <table className="k-trips">
          <thead><tr><th>{t('col.trip')}</th><th>{t('col.why')}</th><th>{t('col.sent')}</th><th>{t('col.due')}</th><th>{t('col.back')}</th>{seesMoney && <th className="k-r">{t('cost')}</th>}</tr></thead>
          <tbody>
            {order.trips.map((trip) => (
              <Fragment key={trip.number}>
              <tr className={seesMoney && inLines(trip) ? 'k-has' : undefined}>
                <td className="k-num">{trip.number}</td>
                <td>{t.value('why', trip.reason)}{trip.instructions !== null && <div className="k-sub">{trip.instructions}</div>}</td>
                <td className="k-num">{dayOf(trip.sentOn)}</td>
                <td className="k-num">{dayOf(trip.dueOn)}</td>
                <td className="k-num">{trip.returnedOn === null ? <span className="k-dim">{t('notYet')}</span> : <>{dayOf(trip.returnedOn)} {trip.returnedOn > trip.dueOn && <span className="k-flag">{t('lateBy', { n: daysApart(trip.dueOn, trip.returnedOn) })}</span>}</>}</td>
                {seesMoney && <td className="k-r"><Cost of={trip} /></td>}
              </tr>
              {seesMoney && inLines(trip) && trip.prices.map((p) => (
                <tr key={p.procedureId} className="k-each"><td /><td colSpan={5}><PriceLine price={p} items={order.items} /></td></tr>
              ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  )
}
