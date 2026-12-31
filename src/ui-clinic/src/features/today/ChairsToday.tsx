/**
 * The chairs along the day: who is booked where, hour by hour, who sits there now,
 * and a line at the time it is. The time of a visit is said on pressing or pointing at
 * it, which opens it as on Lịch hẹn, where the same day comes from. It is not there on
 * a day without bookings, nor on a phone.
 */

import { useClinic, type Appointment, type Today } from '../../shared/desk/api'
import { minutesOf } from '../../shared/desk/format'
import { Sheet } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { useLabAtVisit } from '../lab/useLabAtVisit'
import { calendarMessages } from '../scheduling/deskMessages'
import { CLOSES, OPENS } from '../scheduling/slots'
import { useAppointmentForms, type CalendarDay } from '../scheduling/useAppointmentForms'
import { todayMessages } from './messages'

const SHORTEST = 30
const HOURS = Array.from({ length: (CLOSES - OPENS) / 60 }, (_, i) => OPENS / 60 + i)
const along = (minutes: number): string => `${String(((minutes - OPENS) / (CLOSES - OPENS)) * 100)}%`

/** A short visit has no room for the whole name: the last word or two are what a patient is called by. */
const called = (name: string, minutes: number): string => (minutes >= 90 ? name : name.trim().split(/\s+/).slice(minutes >= 45 ? -2 : -1).join(' '))

export function ChairsToday({ day }: { day: Today }) {
  const t = useT(todayMessages)
  const c = useT(calendarMessages)
  const forms = useAppointmentForms()
  const labAt = useLabAtVisit()
  const plan = useClinic<CalendarDay>(`/desk/calendar?date=${day.today}`).data
  if (plan === undefined || plan.appointments.length === 0) return null

  const usable = plan.chairs.filter((x) => x.status === 'Available')
  const now = minutesOf(day.now)
  const rows = [
    ...plan.chairs.map((x) => ({ id: x.id as string | null, name: x.code, down: x.status !== 'Available', sits: day.visits.find((v) => v.lane === 'InChair' && v.chair === x.code)?.patient })),
    ...(plan.appointments.some((a) => a.chairId === null) ? [{ id: null, name: c('noChair'), down: false, sits: undefined }] : []),
  ]
  const visit = (a: Appointment) => {
    const from = Math.min(Math.max(minutesOf(a.time), OPENS), CLOSES - SHORTEST)
    const until = Math.min(Math.max(minutesOf(a.time) + a.durationMinutes, from + SHORTEST), CLOSES)
    const says = `${a.time} ${a.patient}, ${forms.aboutOf(a)}`
    return (
      <button
        key={a.id} type="button" className={`k-ev k-${a.status}${labAt(a.id).missing.length > 0 ? ' k-nolab' : ''}${until - from <= 45 ? ' k-brief' : ''}`} style={{ left: along(from), width: `calc(${along(OPENS + until - from)} - 3px)` }}
        title={says} aria-label={says} onClick={() => forms.open(a, usable)}
      >
        <span>{called(a.patient, until - from)}</span>
      </button>
    )
  }
  return (
    <section className="k-chairs">
      <Sheet title={t('chairs')}>
        <div className="k-hours" aria-hidden="true">
          {HOURS.map((h) => <span key={h} style={{ left: along(h * 60) }}>{h}:00</span>)}
          {now > OPENS && now < CLOSES && <b style={{ left: along(now) }}>{day.now}</b>}
        </div>
        <ul>
          {rows.map((x) => (
            <li key={x.name} data-testid="chair-today">
              <div><b>{x.name}</b><span className="k-sub">{x.down ? c('repair') : x.sits ?? ''}</span></div>
              <div className={x.down ? 'k-down' : undefined}>
                {plan.appointments.filter((a) => a.chairId === x.id).map(visit)}
                {now > OPENS && now < CLOSES && <i style={{ left: along(now) }} />}
              </div>
            </li>
          ))}
        </ul>
      </Sheet>
    </section>
  )
}
