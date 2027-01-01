/** "Hôm nay": who is here and the next step for each, who is still to come, and what needs the manager. */

import { Button } from 'antd'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { Icon, type IconName } from '../../shared/components/Icon'
import { useToday, type Today, type VisitCard } from '../../shared/desk/api'
import { allergyOf, dayOf, longDay, money } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { Empty, Face, PageHead, PatientLink, Sheet, Waiting, Who, Whos } from '../../shared/desk/parts'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useLanguage } from '../../shared/i18n/language'
import { useT } from '../../shared/i18n/messages'
import { useMoneyForms } from '../cashier/useMoneyForms'
import { useOpenOrders } from '../lab/api'
import { LabAtVisit } from '../lab/LabAtVisit'
import { labMessages } from '../lab/messages'
import { useLabForms } from '../lab/useLabForms'
import { useLabWords } from '../lab/useLabWords'
import { SurveyLine } from '../people/SurveyLine'
import { calendarMessages } from '../scheduling/deskMessages'
import { useAppointmentForms } from '../scheduling/useAppointmentForms'
import { useBooking } from '../scheduling/useBooking'
import { useStockForms } from '../inventory/useStockForms'
import { ChairsToday } from './ChairsToday'
import { todayMessages } from './messages'
import { useVisitForms } from './useVisitForms'

/** Its picture, with the colour of what cannot wait; which one it is; what to do, more about it, and the button. */
type Todo = [IconName | `${IconName} ${'k-red' | 'k-warn'}`, string, ReactNode, ReactNode, ReactNode]

export function TodayPage() {
  const t = useT(todayMessages)
  const c = useT(calendarMessages)
  const l = useT(labMessages)
  const language = useLanguage()
  const query = useToday()
  const visits = useVisitForms()
  const appointments = useAppointmentForms()
  const stock = useStockForms()
  const book = useBooking()
  const lab = useLabForms()
  const labWords = useLabWords()
  const late = (useOpenOrders().data?.orders ?? []).filter((o) => o.state === 'Late')
  const nameOf = useServiceName()
  if (query.data === undefined) return <><PageHead title={t('title')} /><Waiting query={query} /></>
  const day = query.data

  const lane = (key: VisitCard['lane'], title: string, none: string) => {
    const here = day.visits.filter((v) => v.lane === key)
    return (
      <section className="k-lane" data-testid={`lane-${key}`}>
        <h2>{title} <span>{here.length}</span></h2>
        {here.length === 0 ? <div className="k-none">{none}</div> : here.map((v) => <Card key={v.id} visit={v} day={day} />)}
      </section>
    )
  }
  const todo: readonly Todo[] = [
    ...late.map((o): Todo => [
      'flask k-red', o.id, <>{l(o.lab.phone === null ? 'callNoPhone' : 'call', { lab: o.lab.name, phone: o.lab.phone ?? '' })} <b className="k-bad">{l('lateBy', { n: o.daysLate })}</b></>,
      <><PatientLink id={o.personId} name={o.patient} />, {labWords.work(o)}{o.nextVisit !== null && `. ${l('visitOn', { visit: `${dayOf(o.nextVisit)} ${o.nextVisit.slice(11, 16)}` })}`}</>, <Button onClick={() => lab.receive(o)}>{l('receive')}</Button>,
    ]),
    ...day.requests.map((r): Todo => ['calendar', r.id, t('request', { what: nameOf(r.service, r.serviceVi) || r.note || c('consultation') }), `${r.fullName}, ${longDay(r.preferredDate, language)}, ${c.value('period', r.preferredPeriod)}`, <Button onClick={() => appointments.bookRequest(r)}>{t('book')}</Button>]),
    ...day.followUps.map((f): Todo => ['phone', f.id, f.title, <PatientLink id={f.personId} name={f.patient} />, <Button onClick={() => visits.called(f, day.today)}>{t('logCall')}</Button>]),
    ...day.lowStock.map((i): Todo => [i.onHand > 0 ? 'box k-warn' : 'box k-red', i.id, t(i.onHand > 0 ? 'low' : 'out', { name: i.name }), t('stockLeft', { n: i.onHand, unit: i.unit, min: i.reorderAt }), <Button onClick={() => stock.receive(i)}>{stock.receiveLabel}</Button>]),
  ]
  return (
    <>
      <PageHead title={t('title')} sub={t('sub', { day: longDay(day.today, language), now: day.now, n: day.visits.length, amount: money(day.collectedVnd) })}>
        <Button onClick={() => void book()}>{t('book')}</Button>
        <Button type="primary" onClick={() => visits.receive()}>{t('receive')}</Button>
      </PageHead>
      <div className="k-today">
        <div>
          <ChairsToday day={day} />
          <div className="k-board">
            {lane('Waiting', t('waiting'), t('noWaiting'))}
            {lane('InChair', t('chair'), t('noChair'))}
            {lane('Checkout', t('desk'), t('noDesk'))}
          </div>
        </div>
        <aside>
          <Sheet title={t('todo')} extra={<Link className="k-sub" to="/follow-ups">{t('board')}</Link>}>
            {todo.length === 0 ? <Empty>{t('noTodo')}</Empty> : <ul className="k-list">{todo.map(([look, id, what, more, action]) => <li key={id} data-testid="todo"><div className="k-named"><i className={`k-do ${look.slice(look.indexOf(' ') + 1)}`}><Icon name={look.split(' ')[0] as IconName} /></i><div>{what}<div className="k-sub">{more}</div></div></div>{action}</li>)}</ul>}
          </Sheet>
          <Sheet title={t('upcoming')} extra={<Link className="k-sub" to="/calendar">{t('openCalendar')}</Link>}>
            {day.upcoming.length === 0 ? <Empty>{t('noUpcoming')}</Empty> : (
              <ul className="k-list">
                {day.upcoming.map((a) => (
                  <li key={a.id} data-testid="upcoming">
                    <div><b className="k-num">{a.time}</b> <PatientLink id={a.personId} name={a.patient} /><div className="k-sub">{[appointments.aboutOf(a), a.chair].filter(Boolean).join(', ')}</div><LabAtVisit visitId={a.id} /></div>
                    <div className="k-row">{a.time < day.now && <Button onClick={() => appointments.missed(a)}>{t('missed')}</Button>}<Button onClick={() => visits.came(a)}>{t('came')}</Button></div>
                  </li>
                ))}
              </ul>
            )}
          </Sheet>
        </aside>
      </div>
    </>
  )
}

function Card({ visit: v, day }: { visit: VisitCard; day: Today }) {
  const t = useT(todayMessages)
  const d = useT(deskMessages)
  const visits = useVisitForms()
  const cash = useMoneyForms()
  const booked = day.upcoming.find((a) => a.id === v.appointmentId)
  const owing = v.invoice
  const allergy = allergyOf(v.allergies)
  const unbilled = v.unbilled[0]
  return (
    <article className="k-card" data-testid="visit-card">
      <div className="k-named"><Face name={v.patient} /><div><h3><PatientLink id={v.personId} name={v.patient} /></h3><div className="k-sub">{v.reason}</div></div></div>
      {allergy !== null && <div><span className="k-flag k-red">{d('allergy', { what: allergy })}</span></div>}
      <SurveyLine visit={v} />
      {v.waits.map((w) => (
        <div key={w.id} className="k-notice">
          {w.expected === null ? t.value('reason', w.reason) : t('expected', { reason: t.value('reason', w.reason), time: w.expected })}{w.late && <b> ({t('late')})</b>}
          {w.detail !== null && <div className="k-sub">{w.detail}</div>}
          <div className="k-sub" style={{ marginTop: 4 }}><Who role={w.ownerRole} name={w.owner} /></div>
        </div>
      ))}
      {v.lane === 'InChair' && <><div className="k-sub">{v.chair}</div><Whos people={[v.doctor === null ? [] : [{ role: 'Doctor' as const, name: v.doctor.name }], v.assistant === null ? [] : [v.assistant]].flat()} /></>}
      {v.lane === 'Checkout' && (
        <>
          {v.deskNote !== null && <div className="k-sub">{v.deskNote}</div>}
          <div>{v.owedVnd > 0 ? <>{t('left')} <b className="k-num">{money(v.owedVnd)}</b></> : unbilled !== undefined ? <>{t('toBill')}{unbilled.amountVnd > 0 ? <> <b className="k-num">{money(unbilled.amountVnd)}</b></> : `, ${t('unpriced')}`}</> : v.nothingRecorded ? <span className="k-flag">{t('notRecorded')}</span> : t('settled')}</div>
        </>
      )}
      {v.plan !== null && <div className="k-sub">{t('plan')}: <Link to={`/plans/${v.plan.id}`}>{v.plan.title}</Link></div>}
      <div className="k-row">
        {v.lane === 'Waiting' && (v.waits.length > 0
          ? <Button type="primary" onClick={() => void visits.release(v)}>{t('waitDone')}</Button>
          : <><Button type="primary" onClick={() => visits.seat(v, day.chairs, booked)}>{t('seat')}</Button><Button onClick={() => visits.wait(v, day.now)}>{t('wait')}</Button></>)}
        {v.lane === 'InChair' && <Button type="primary" onClick={() => visits.toDesk(v)}>{t('toDesk')}</Button>}
        {v.lane === 'Checkout' && (
          <>
            {owing !== null && owing.leftVnd > 0 ? <Button type="primary" onClick={() => void cash.collect(owing)}>{t('collect')}</Button>
              : unbilled !== undefined && <Button type="primary" onClick={() => cash.bill(unbilled)}>{t('bill')}</Button>}
            <Button type={(owing !== null && owing.leftVnd > 0) || unbilled !== undefined ? 'default' : 'primary'} onClick={() => visits.finish(v, day.today)}>{t('finish')}</Button>
          </>
        )}
        <span className="k-dim k-sub k-num">{t('arrived', { time: v.arrivedTime })}</span>
      </div>
    </article>
  )
}
