/**
 * The booking dialog: prefilled with the doctor's nearest free slot, and
 * refilled when the doctor changes, unless the time was picked on the calendar.
 */

import { read, send, usePatientList, usePeople, type ChairNow, type Today } from '../../shared/desk/api'
import { number, text, useAsk, type Field, type Values } from '../../shared/desk/entry'
import { longDay } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { useLanguage } from '../../shared/i18n/language'
import { useT } from '../../shared/i18n/messages'
import { calendarMessages } from './deskMessages'
import type { PickedSlot } from './slots'

export interface Booking {
  /** Books the plan's item, not just a time. */
  procedureId?: string
  /** Books an online request, which closes it. */
  requestId?: string
  personId?: string
  patient?: string
  doctorId?: string
  minutes?: number
  /** What it is for, shown or prefilled. */
  about?: string
  /** The time picked on the calendar. It stays: no patient or doctor chosen after moves it. */
  slot?: PickedSlot
  /** The earliest day to offer. */
  from?: string
  title?: string
  intro?: string
  /** Something the plan needs to know before it is booked. */
  ask?: Field | false
}

interface Slot { date: string; time: string; chairId: string | null }

export function useBooking() {
  const t = useT(calendarMessages)
  const d = useT(deskMessages)
  const language = useLanguage()
  const ask = useAsk()
  const people = usePeople()
  const patients = usePatientList().data?.patients ?? []

  const slotFor = (doctorId: string, minutes: number, b: Booking, personId = b.personId) =>
    read<Slot>(`/desk/free-slot?${new URLSearchParams({
      doctorId, durationMinutes: String(minutes), ...(b.from === undefined ? {} : { from: b.from }), ...(personId === undefined ? {} : { personId }),
    }).toString()}`)

  return async (b: Booking = {}) => {
    const doctors = people.filter((p) => p.role === 'Doctor' && p.working)
    const doctorId = b.slot === undefined ? (doctors.find((p) => p.staffId === b.doctorId)?.staffId ?? doctors[0]?.staffId) : b.slot.doctorId
    const minutes = b.slot?.minutes ?? b.minutes ?? 60
    const [slot, now] = await Promise.all([b.slot ?? (doctorId === undefined ? undefined : slotFor(doctorId, minutes, b)), read<Today>('/desk/today')])
    const picked = b.slot === undefined ? undefined : (
      <>
        <div>{t('slotIntro', { day: longDay(b.slot.date, language), time: b.slot.time, chair: now.chairs.find((c) => c.id === b.slot?.chairId)?.code ?? t('noChair') })}</div>
        {b.slot.doctorId === undefined && <div className="k-notice">{t('nobodyFree', { time: b.slot.time })}</div>}
      </>
    )
    ask({
      title: b.title ?? t('bookTitle'), ok: t('book'), done: t('booked'),
      intro: b.intro ?? picked ?? [b.patient, b.procedureId === undefined ? undefined : b.about, t('bookIntro')].filter(Boolean).join('. ').replace('..', '.'),
      fields: [
        b.ask,
        b.personId === undefined && b.requestId === undefined && {
          kind: 'select', name: 'personId', label: t('f.patient'), blank: d('dialog.choosePatient'), options: patients.map((p) => ({ value: p.id, label: `${p.fullName}, ${p.phone}` })),
        },
        { kind: 'text', name: 'notes', label: b.procedureId === undefined ? t('about') : d('dialog.note'), value: b.procedureId === undefined ? b.about : undefined, optional: b.procedureId !== undefined },
        { kind: 'date', name: 'date', half: true, value: slot?.date },
        { kind: 'time', name: 'time', half: true, value: slot?.time },
        { kind: 'number', name: 'durationMinutes', label: d('dialog.minutes'), half: true, value: minutes, min: 5 },
        { kind: 'select', name: 'chairId', label: d('dialog.chair'), half: true, optional: true, value: slot?.chairId, options: chairOptions(now.chairs) },
        { kind: 'who', role: 'Doctor', name: 'doctorId', as: 'staff', value: doctorId ?? null, required: true },
        { kind: 'who', role: 'Assistant', name: 'assistantId', as: 'staff', value: null },
        { kind: 'who', role: 'Receptionist', name: 'doneBy', label: t('bookedBy') },
      ],
      onChange: (changed, v, set) => {
        const chosen = text(v['doctorId'])
        if (b.slot !== undefined || chosen === undefined || !('doctorId' in changed || 'personId' in changed)) return
        void slotFor(chosen, number(v['durationMinutes']) || minutes, b, text(v['personId'])).then((s) => set({ date: s.date, time: s.time, chairId: s.chairId ?? undefined }))
      },
      submit: (v: Values) => {
        if (b.procedureId !== undefined) return send(`/procedures/${b.procedureId}/appointments`, v)
        if (b.requestId !== undefined) return send(`/booking-requests/${b.requestId}/book`, { ...v, ...(b.personId === undefined ? {} : { personId: b.personId }) })
        return send('/appointments', { personId: b.personId, ...v })
      },
    })
  }
}

export const chairOptions = (chairs: readonly ChairNow[]) => chairs.filter((c) => c.available).map((c) => ({ value: c.id, label: c.code }))
