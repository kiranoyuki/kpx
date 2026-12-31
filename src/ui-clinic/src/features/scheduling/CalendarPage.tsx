/** "Lịch hẹn": the week at a glance, the day by chair to book into, and the online requests waiting. */

import { Button } from 'antd'
import { Link, useSearchParams } from 'react-router-dom'

import { useClinic, useToday, type Appointment } from '../../shared/desk/api'
import { dayMonth, longDay, minutesOf, shiftDay, timeOf, todayHere, weekday } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { Empty, PageHead, Sheet, Waiting } from '../../shared/desk/parts'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useLanguage } from '../../shared/i18n/language'
import { useT } from '../../shared/i18n/messages'
import { labMessages } from '../lab/messages'
import { useLabAtVisit } from '../lab/useLabAtVisit'
import { calendarMessages } from './deskMessages'
import { CLOSES, freeTimes, goneUntil, OPENS, slotAt, STEP } from './slots'
import { useAppointmentForms, type CalendarDay } from './useAppointmentForms'
import { useBooking } from './useBooking'

const HOUR = 70
const HOURS = [9, 10, 11, 12, 13, 14, 15, 16, 17]
const top = (minutes: number): number => ((minutes - OPENS) / 60) * HOUR

export function CalendarPage() {
  const t = useT(calendarMessages)
  const d = useT(deskMessages)
  const language = useLanguage()
  const [params] = useSearchParams()
  const date = /^\d{4}-\d\d-\d\d$/.test(params.get('date') ?? '') ? (params.get('date') ?? '') : todayHere()
  const query = useClinic<CalendarDay>(`/desk/calendar?date=${date}`)
  const requests = useToday().data?.requests ?? []
  const forms = useAppointmentForms()
  const book = useBooking()
  const nameOf = useServiceName()
  const labAt = useLabAtVisit()
  const l = useT(labMessages)
  if (query.data === undefined) return <><PageHead title={t('title')} /><Waiting query={query} /></>

  const day = query.data
  const usable = day.chairs.filter((c) => c.status === 'Available')
  const columns = [
    ...day.chairs.map((c) => ({ id: c.id as string | null, name: c.code, down: c.status !== 'Available', removed: c.status === 'Retired' })),
    ...(day.appointments.some((a) => a.chairId === null) ? [{ id: null, name: t('noChair'), down: false, removed: false }] : []),
  ]
  const now = minutesOf(day.now)
  /** An empty quarter hour: press it to book from there. "Đặt lịch" is the way in for the keyboard. */
  const free = (chairId: string | null, chair: string) => freeTimes(day, chairId).map((at) => {
    const slot = slotAt(day, chairId, at)
    return (
      <button key={at} type="button" className="k-free" tabIndex={-1} aria-label={t('bookAt', { time: slot.time, chair })} style={{ top: top(at), height: top(OPENS + STEP) }} onClick={() => void book({ slot })}>
        <span className={slot.minutes < 30 ? 'k-short' : undefined} style={{ height: top(OPENS + slot.minutes) - 3 }}>{t('slot', { time: timeOf(at), n: slot.minutes })}</span>
      </button>
    )
  })
  const event = (a: Appointment) => {
    const start = Math.min(Math.max(minutesOf(a.time), OPENS), CLOSES - 20)
    // Said on the first line, in place of the minutes: a short visit shows no other.
    const missing = labAt(a.id).missing.length > 0
    const lines = a.durationMinutes < 40 ? ' k-brief' : a.durationMinutes < 60 ? ' k-two' : ''
    return (
      <button key={a.id} type="button" className={`k-ev k-${a.status}${missing ? ' k-nolab' : ''}${lines}`} style={{ top: top(start) + 1, height: Math.max((a.durationMinutes / 60) * HOUR - 3, 24) }} onClick={() => forms.open(a, usable)}>
        <span><b className="k-num">{a.time}</b> {missing ? <b className="k-bad">{l('missesShort')}</b> : t('minutesShort', { n: a.durationMinutes })}</span><span>{a.patient}</span><span>{forms.aboutOf(a)}</span>
      </button>
    )
  }
  return (
    <>
      <PageHead
        title={t('title')}
        sub={`${longDay(day.date, language)}. ${day.roster.length === 0 ? t('nobody') : t('working', { who: day.roster.map((r) => `${r.doctor} ${r.from}–${r.until}`).join('; ') })}`}
      >
        <Link className="k-btn" to={`/calendar?date=${shiftDay(day.date, -7)}`}>{t('prev')}</Link>
        <Link className="k-btn" to="/calendar">{d('today')}</Link>
        <Link className="k-btn" to={`/calendar?date=${shiftDay(day.date, 7)}`}>{t('next')}</Link>
        <Button type="primary" onClick={() => void book(day.date > day.today ? { from: day.date } : {})}>{t('book')}</Button>
      </PageHead>
      <nav className="k-days" aria-label={t('pick')}>
        {day.week.map((w) => (
          <Link key={w.date} to={`/calendar?date=${w.date}`} aria-current={w.date === day.date ? 'date' : undefined}>
            <b>{weekday(w.date, language).replace('Thứ ', 'T. ')}</b> <span className="k-num">{dayMonth(w.date)}</span>
            <div className="k-dim k-sub">{w.appointments > 0 ? t('count', { n: w.appointments }) : t('free')}</div>
          </Link>
        ))}
      </nav>
      <div className="k-split">
        <Sheet scroll>
          <div className="k-cal" style={{ gridTemplateColumns: `48px repeat(${String(columns.length)}, minmax(150px, 1fr))` }}>
            <div className="k-top" style={{ borderLeft: 0 }} />
            {columns.map((c) => <div key={c.name} className="k-top">{c.name}{c.down && <small>{t(c.removed ? 'removed' : 'repair')}</small>}</div>)}
            <div className="k-hrs">{HOURS.map((h) => <span key={h} style={{ top: top(h * 60) }}>{h}:00</span>)}</div>
            {columns.map((c) => (
              <div key={c.name} className={`k-col${c.down ? ' k-down' : ''}`}>
                {!c.down && <div className="k-past" style={{ height: top(goneUntil(day)) }} />}
                {!c.down && free(c.id, c.name)}
                {day.appointments.filter((a) => a.chairId === c.id).map(event)}
                {day.date === day.today && now > OPENS && now < CLOSES && <div className="k-now" style={{ top: top(now) }} />}
              </div>
            ))}
          </div>
        </Sheet>
        <aside className="k-stack">
          <Sheet title={t('online')} extra={<Link className="k-sub" to="/requests">{t('allRequests')}</Link>}>
            {requests.length === 0 ? <Empty>{t('noRequests')}</Empty> : (
              <ul className="k-list">
                {requests.map((r) => (
                  <li key={r.id} data-testid="online-request">
                    <div>
                      <b>{r.fullName}</b> <span className="k-sub k-num">{r.phone}</span>
                      <div className="k-sub">{r.service === null ? '' : `${nameOf(r.service, r.serviceVi)}. `}{longDay(r.preferredDate, language)}, {t.value('period', r.preferredPeriod)}</div>
                      {r.note !== null && <div className="k-sub">“{r.note}”</div>}
                    </div>
                    <div className="k-row"><Button type="primary" onClick={() => forms.bookRequest(r)}>{t('book')}</Button><Button onClick={() => forms.declineRequest(r)}>{t('decline')}</Button></div>
                  </li>
                ))}
              </ul>
            )}
          </Sheet>
          <p className="k-sub"><Link to="/appointments">{t('byDay')}</Link></p>
        </aside>
      </div>
    </>
  )
}
