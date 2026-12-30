/** Every order in a list: whose work it is, at which labo, when it is due, when the patient comes, and what to do next. */

import { Fragment } from 'react'
import { Link } from 'react-router-dom'

import { usePeople } from '../../shared/desk/api'
import { dayOf, money, todayHere } from '../../shared/desk/format'
import { PatientLink } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { useBooking } from '../scheduling/useBooking'
import { lastTrip, type LabOrder } from './api'
import { labMessages } from './messages'
import { OrderButtons } from './OrderCard'
import { useLabWords } from './useLabWords'

const GROUPS = ['Late', 'Out', 'Back'] as const

/** `open`: in groups, by what they wait for. Otherwise one list of what is done. */
export function OrderTable({ orders, open }: { orders: readonly LabOrder[]; open: boolean }) {
  const t = useT(labMessages)
  const seesMoney = useSeesMoney()
  const columns = seesMoney ? 6 : 5
  return (
    <div className="k-scroll">
      <table className="k-labtable">
        <colgroup><col /><col className="k-c-lab" /><col className="k-c-due" /><col className="k-c-next" />{seesMoney && <col className="k-c-cost" />}<col className="k-c-act" /></colgroup>
        <thead>
          <tr>
            <th>{t('col.who')}</th><th>{t('lab')}</th><th>{t(open ? 'col.due' : 'col.back')}</th><th>{t(open ? 'col.visit' : 'col.fitted')}</th>
            {seesMoney && <th className="k-r">{t('cost')}</th>}<th><span className="k-sr">{t('col.next')}</span></th>
          </tr>
        </thead>
        <tbody>
          {open ? GROUPS.map((group) => {
            const here = orders.filter((o) => o.state === group)
            return here.length > 0 && (
              <Fragment key={group}>
                <tr className={`k-labgroup${group === 'Late' ? ' k-red' : ''}`}><th colSpan={columns} scope="rowgroup">{t(`group.${group}`)} <span>{here.length}</span></th></tr>
                {here.map((o) => <OrderRow key={o.id} order={o} />)}
              </Fragment>
            )
          }) : orders.map((o) => <OrderRow key={o.id} order={o} />)}
        </tbody>
      </table>
    </div>
  )
}

function OrderRow({ order: o }: { order: LabOrder }) {
  const t = useT(labMessages)
  const words = useLabWords()
  const seesMoney = useSeesMoney()
  const trip = lastTrip(o)
  const closed = o.state === 'Fitted' || o.state === 'Cancelled'
  return (
    <tr data-testid="lab-row">
      <td>
        <b><PatientLink id={o.personId} name={o.patient} /></b>
        <div>{words.work(o)}{o.shade !== null && `, ${t('inShade', { shade: o.shade })}`}</div>
        <Link className="k-sub" to={`/plans/${o.planId}`}>{o.plan}</Link>
        {o.trips.length > 1 && <div className="k-sub">{t('trip', { n: trip.number, why: t.value('why', trip.reason) })}</div>}
        {o.cancelReason !== null && <div className="k-sub">{t('cancelledFor', { reason: o.cancelReason })}</div>}
      </td>
      <td data-label={t('lab')}>{o.lab.name}<div className="k-sub">{t('sentAt', { date: dayOf(trip.sentOn) })}</div></td>
      <td data-label={trip.returnedOn === null ? t('col.due') : undefined}>
        <span className="k-num">{trip.returnedOn === null ? dayOf(trip.dueOn) : t('backAt', { date: dayOf(trip.returnedOn) })}</span>
        {o.state === 'Late' ? <div><b className="k-bad">{words.state(o)}</b></div> : trip.returnedOn === null && trip.dueOn === todayHere() && <div className="k-sub">{t('today')}</div>}
      </td>
      <td data-label={o.state === 'Cancelled' ? undefined : t(closed ? 'col.fitted' : 'col.visit')}>
        {!closed ? <NextVisit order={o} /> : o.fittedOn === null || o.state === 'Cancelled' ? words.state(o) : <span className="k-num">{dayOf(o.fittedOn)}</span>}
      </td>
      {seesMoney && <td className="k-r" data-label={t('cost')}>{o.costMissing ? <span className="k-flag">{t('noCostShort')}</span> : <span className="k-num">{money(o.costVnd)}</span>}</td>}
      <td><div className="k-row"><OrderButtons order={o} /></div></td>
    </tr>
  )
}

function NextVisit({ order: o }: { order: LabOrder }) {
  const t = useT(labMessages)
  const words = useLabWords()
  const book = useBooking()
  const doctorId = usePeople().find((p) => p.userId === o.doctorUserId)?.staffId
  if (o.nextVisit === null) {
    return (
      <>
        <span className="k-dim">{t('noVisit')}</span>
        {o.state === 'Back' && (
          <div><button type="button" className="k-link k-sub" onClick={() => void book({ personId: o.personId, patient: o.patient, about: t('visitFor', { work: words.work(o) }), ...(doctorId === undefined ? {} : { doctorId }) })}>{t('book')}</button></div>
        )}
      </>
    )
  }
  return <><span className="k-num">{dayOf(o.nextVisit)} {o.nextVisit.slice(11, 16)}</span>{o.missesVisit && <div><span className="k-flag k-red">{t('misses')}</span></div>}</>
}
