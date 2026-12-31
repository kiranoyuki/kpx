/**
 * The chairs along the day: who is booked where, hour by hour, who sits there now,
 * and a line at the time it is. The time of a visit is said on pressing or pointing at
 * it, which opens it as on Lịch hẹn, where the same day comes from. The chairs themselves
 * are added, renamed and removed here, by Quản lý; for anyone else it is not there on a
 * day without bookings. It is never there on a phone.
 */

import { useEffect, useRef, useState } from 'react'

import { Icon } from '../../shared/components/Icon'
import { useClinic, type Appointment, type Today } from '../../shared/desk/api'
import { minutesOf } from '../../shared/desk/format'
import { Sheet } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { useViewRole } from '../../shared/role/viewRole'
import { useLabAtVisit } from '../lab/useLabAtVisit'
import { calendarMessages } from '../scheduling/deskMessages'
import { CLOSES, OPENS } from '../scheduling/slots'
import { useAppointmentForms, type CalendarDay } from '../scheduling/useAppointmentForms'
import { AddChair, EditChair } from './ChairForms'
import { chairMessages } from './chairMessages'
import { todayMessages } from './messages'

const SHORTEST = 30
const HOURS = Array.from({ length: (CLOSES - OPENS) / 60 }, (_, i) => OPENS / 60 + i)
const along = (minutes: number): string => `${String(((minutes - OPENS) / (CLOSES - OPENS)) * 100)}%`

/** A short visit has no room for the whole name: the last word or two are what a patient is called by. */
const called = (name: string, minutes: number): string => (minutes >= 90 ? name : name.trim().split(/\s+/).slice(minutes >= 45 ? -2 : -1).join(' '))

export function ChairsToday({ day }: { day: Today }) {
  const t = useT(todayMessages)
  const c = useT(calendarMessages)
  const h = useT(chairMessages)
  const forms = useAppointmentForms()
  const labAt = useLabAtVisit()
  const plan = useClinic<CalendarDay>(`/desk/calendar?date=${day.today}`).data
  const manages = useViewRole() === 'Manager'
  /** The chair whose row is open, or `new` while one is being added. */
  const [open, setOpen] = useState<string | null>(null)
  /** The row to look at after a change: `none` is "Chưa xếp ghế". */
  const [fresh, setFresh] = useState<string | null>(null)
  const list = useRef<HTMLUListElement>(null)
  /** Whose button the keyboard goes back to once nothing is open. */
  const back = useRef<string | null>(null)
  useEffect(() => {
    if (open !== null || back.current === null) return
    list.current?.querySelector<HTMLElement>(`[data-chair="${back.current}"]`)?.focus()
    back.current = null
  }, [open])
  if (plan === undefined || (!manages && plan.appointments.length === 0)) return null

  const show = (id: string) => { setOpen(id); setFresh(null) }
  const shut = (to: string, changed: string | null = null) => { back.current = to; setOpen(null); setFresh(changed) }

  const usable = plan.chairs.filter((x) => x.status === 'Available')
  const now = minutesOf(day.now)
  const rows = [
    ...plan.chairs.map((x) => ({
      id: x.id as string | null, name: x.code, down: x.status !== 'Available', removed: x.status === 'Retired',
      sits: day.visits.find((v) => v.lane === 'InChair' && v.chair === x.code)?.patient,
    })),
    ...(plan.appointments.some((a) => a.chairId === null) ? [{ id: null, name: c('noChair'), down: false, removed: false, sits: undefined }] : []),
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
  const row = ({ id, name, down, removed, sits }: (typeof rows)[number]) => {
    if (id !== null && id === open) {
      return <EditChair key={id} chair={{ id, name }} sits={sits} close={() => shut(id)} renamed={() => shut(id, id)} removed={(today) => shut('new', today > 0 ? 'none' : null)} />
    }
    const says = <><b>{name}</b><span className="k-sub">{removed ? c('removed') : down ? c('repair') : sits ?? ''}</span></>
    return (
      <li key={id ?? 'none'} data-testid="chair-today" className={(id ?? 'none') === fresh ? 'k-chairnew' : undefined}>
        <div>
          {manages && id !== null && !removed
            ? <button type="button" className="k-chairname" data-chair={id} title={h('edit', { chair: name })} onClick={() => show(id)}>{says}<Icon name="pencil" /></button>
            : says}
        </div>
        <div className={down ? 'k-down' : undefined}>
          {plan.appointments.filter((a) => a.chairId === id).map(visit)}
          {now > OPENS && now < CLOSES && <i style={{ left: along(now) }} />}
        </div>
      </li>
    )
  }
  return (
    <section className="k-chairs">
      <Sheet title={t('chairs')}>
        <div className="k-hours" aria-hidden="true">
          {HOURS.map((hour) => <span key={hour} style={{ left: along(hour * 60) }}>{hour}:00</span>)}
          {now > OPENS && now < CLOSES && <b style={{ left: along(now) }}>{day.now}</b>}
        </div>
        <ul ref={list}>
          {rows.map(row)}
          {manages && <AddChair open={open === 'new'} show={() => show('new')} close={() => shut('new')} leave={() => setOpen(null)} added={setFresh} />}
        </ul>
      </Sheet>
    </section>
  )
}
