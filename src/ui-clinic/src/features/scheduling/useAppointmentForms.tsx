/** One appointment: look at it, move it, cancel it, or record that nobody came. */

import { Link } from 'react-router-dom'

import { read, send, type Appointment, type ChairNow, type OnlineRequest } from '../../shared/desk/api'
import { useAsk, type Field } from '../../shared/desk/entry'
import { clinicNow, longDay, minutesOf, timeOf } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { Status } from '../../shared/desk/parts'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useLanguage } from '../../shared/i18n/language'
import { useT } from '../../shared/i18n/messages'
import { LabAtVisit } from '../lab/LabAtVisit'
import { calendarMessages } from './deskMessages'
import { useBooking } from './useBooking'

export interface CalendarDay {
  today: string
  now: string
  date: string
  week: Array<{ date: string; appointments: number }>
  chairs: Array<{ id: string; code: string; status: string }>
  roster: Array<{ doctorId: string; doctor: string; from: string; until: string }>
  appointments: Appointment[]
}

export function useAppointmentForms() {
  const t = useT(calendarMessages)
  const d = useT(deskMessages)
  const language = useLanguage()
  const ask = useAsk()
  const nameOf = useServiceName()
  const book = useBooking()
  const desk = (label?: string): Field => ({ kind: 'who', role: 'Receptionist', name: 'doneBy', ...(label === undefined ? {} : { label }) })
  /** What was on screen, so a change made meanwhile is noticed (rule 132). */
  const seen = (a: Appointment) => ({ expectedScheduledAt: a.scheduledAt, expectedChairId: a.chairId })

  const cancel = (a: Appointment) => ask({
    title: t('cancel'), ok: t('cancel'), danger: true, done: t('cancelled'), intro: a.patient, fields: [{ kind: 'area', name: 'reason' }, desk()],
    submit: (v) => send(`/appointments/${a.id}/cancel`, { ...v, ...seen(a) }),
  })
  const missed = (a: Appointment) => ask({
    title: t('missedTitle'), ok: t('missedOk'), done: t('missedDone'), intro: `${a.patient}, ${a.time}`, fields: [{ kind: 'area', name: 'reason', label: t('contacted') }, desk()],
    submit: (v) => send(`/appointments/${a.id}/no-show`, { ...v, ...seen(a) }),
  })
  const aboutOf = (a: Appointment): string => nameOf(a.service, a.serviceVi) || a.notes || t('consultation')

  const open = (a: Appointment, chairs: ReadonlyArray<Pick<ChairNow, 'id' | 'code'>>) => {
    const movable = ['Scheduled', 'Confirmed'].includes(a.status) && !a.arrived
    const past = `${a.date} ${a.time}` < clinicNow()
    ask({
      title: a.patient, ok: t('move'), done: t('moved'),
      intro: (
        <>
          <div>{aboutOf(a)}</div>
          <div>{longDay(a.date, language)}, {a.time}–{timeOf(minutesOf(a.time) + a.durationMinutes)}, {a.chair ?? t('noChair')}, {a.doctor}</div>
          <div><Status of="appt" value={a.status} />{a.planId !== null && <> <Link to={`/plans/${a.planId}`}>{t('seePlan')}</Link></>}</div>
          <LabAtVisit visitId={a.id} />
        </>
      ),
      fields: movable ? [
        { kind: 'date', name: 'date', half: true, value: a.date }, { kind: 'time', name: 'time', half: true, value: a.time },
        { kind: 'select', name: 'chairId', label: d('dialog.chair'), half: true, optional: true, value: chairs.some((c) => c.id === a.chairId) ? a.chairId : null, options: chairs.map((c) => ({ value: c.id, label: c.code })) },
        { kind: 'text', name: 'reason' }, desk(t('movedBy')),
      ] : [],
      ...(movable ? { submit: (v: object) => send(`/appointments/${a.id}/reschedule`, { ...v, ...seen(a) }), others: [{ label: t('cancel'), run: () => cancel(a) }, ...(past ? [{ label: t('missed'), run: () => missed(a) }] : [])] } : {}),
    })
  }

  return {
    aboutOf, open, cancel, missed,
    /** From somewhere that knows only which appointment it is. */
    openOn: async (date: string, id: string) => {
      const day = await read<CalendarDay>(`/desk/calendar?date=${date}`)
      const a = day.appointments.find((x) => x.id === id)
      if (a !== undefined) open(a, day.chairs.filter((c) => c.status === 'Available'))
    },
    bookRequest: (r: OnlineRequest) => void book({
      requestId: r.id, ...(r.phoneMatch === null ? {} : { personId: r.phoneMatch.personId }), about: nameOf(r.service, r.serviceVi) || r.note || t('consultation'), from: r.preferredDate, title: t('bookRequest'),
      intro: t('requestIntro', { name: r.fullName, phone: r.phone, day: longDay(r.preferredDate, language), period: t.value('period', r.preferredPeriod) }),
    }),
    declineRequest: (r: OnlineRequest) => ask({
      title: t('declineTitle'), ok: t('decline'), danger: true, done: t('declined'), intro: r.fullName, fields: [{ kind: 'area', name: 'reason' }, desk()],
      submit: (v) => send(`/booking-requests/${r.id}/decline`, v),
    }),
  }
}
