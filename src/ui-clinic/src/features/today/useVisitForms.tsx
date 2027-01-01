/** The visit, in one entry per step: checked in, waiting on something, seated, at the desk, finished. */

import { useQueryClient } from '@tanstack/react-query'

import { ApiError } from '../../shared/api/client'
import { send, usePatientList, usePeople, type Appointment, type ChairNow, type Today, type VisitCard } from '../../shared/desk/api'
import { text, useAsk } from '../../shared/desk/entry'
import { minutesOf, money, shiftDay, timeOf } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { useNow } from '../../shared/desk/useNow'
import { useT } from '../../shared/i18n/messages'
import { useMoneyForms } from '../cashier/useMoneyForms'
import { usePatientForms } from '../people/usePatientForms'
import { useAppointmentForms } from '../scheduling/useAppointmentForms'
import { todayMessages } from './messages'

const REASONS = ['ChairNotReady', 'MissingSupplies', 'LabNotBack', 'DoctorBusy', 'PaymentPending', 'NewIssueAssessment', 'Other'] as const

export function useVisitForms() {
  const t = useT(todayMessages)
  const d = useT(deskMessages)
  const ask = useAsk()
  const now = useNow()
  const people = usePeople()
  const patients = usePatientList().data?.patients ?? []
  const { register } = usePatientForms()
  const { aboutOf } = useAppointmentForms()
  const cash = useMoneyForms()
  const queryClient = useQueryClient()
  const desk = { kind: 'who', role: 'Receptionist', name: 'doneBy' } as const

  return {
    receive: () => ask({
      title: t('receive'), ok: t('receiveOk'), done: t('received'),
      intro: <>{t('noRecord')} <button type="button" className="k-link" onClick={() => register()}>{t('register')}</button></>,
      fields: [
        { kind: 'select', name: 'personId', label: t('f.patient'), blank: d('dialog.choosePatient'), options: patients.map((p) => ({ value: p.id, label: `${p.fullName}, ${p.phone}` })) },
        { kind: 'text', name: 'reason', label: t('f.reason') }, desk,
      ],
      submit: (v) => send('/visits', v),
    }),
    came: (a: Appointment) => {
      const what = aboutOf(a)
      ask({
        title: t('cameTitle'), ok: t('receiveOk'), done: t('received'), intro: t('cameIntro', { patient: a.patient, time: a.time, what }), fields: [desk],
        submit: (v) => send('/visits', { ...v, personId: a.personId, appointmentId: a.id, reason: what }),
      })
    },
    wait: (v: VisitCard, clock: string) => ask({
      title: t('wait'), ok: t('waitOk'), done: t('waitSaved'), intro: v.patient,
      fields: [
        { kind: 'select', name: 'reason', label: d('dialog.reason'), value: 'ChairNotReady', options: REASONS.map((r) => ({ value: r, label: t(`reason.${r}`) })) },
        { kind: 'text', name: 'detail', label: t('detail'), optional: true },
        { kind: 'time', name: 'expectedTime', label: t('until'), half: true, optional: true, value: timeOf(Math.min(minutesOf(clock) + 15, 23 * 60 + 55)) },
        { kind: 'select', name: 'ownerId', label: t('owner'), half: true, value: (people.find((p) => p.role === 'Assistant' && p.working) ?? people[0])?.userId, options: people.filter((p) => p.working).map((p) => ({ value: p.userId, label: `${p.name}, ${d.value('role', p.role)}` })) },
      ],
      submit: (x) => send(`/visits/${v.id}/waits`, x),
    }),
    release: (v: VisitCard) => now(async () => { for (const w of v.waits) await send(`/visit-waits/${w.id}/resolve`, { note: t('resolvedNote') }) }, t('resolved')),
    seat: (v: VisitCard, chairs: readonly ChairNow[], booked?: Appointment) => {
      const free = chairs.filter((c) => c.available && !c.occupied)
      const doctor = people.find((p) => p.staffId === booked?.doctorId)?.userId
      ask({
        title: t('seat'), ok: t('seatOk'), done: t('seated'), intro: `${v.patient}: ${v.reason}`,
        fields: [
          { kind: 'select', name: 'chairId', label: d('dialog.chair'), value: (free.find((c) => c.id === (v.chairId ?? booked?.chairId)) ?? free[0])?.id, options: free.map((c) => ({ value: c.id, label: c.code })) },
          { kind: 'who', role: 'Doctor', name: 'doctorUserId', value: v.doctor?.userId ?? doctor }, { kind: 'who', role: 'Assistant', name: 'assistantUserId' },
        ],
        submit: (x) => send(`/visits/${v.id}/seat`, x),
      })
    },
    toDesk: (v: VisitCard) => ask({
      title: t('toDesk'), ok: t('deskOk'), done: t('atDesk'), intro: t('deskIntro', { patient: v.patient }),
      fields: [{ kind: 'area', name: 'note', label: t('deskNote'), optional: true }, { kind: 'who', role: 'Assistant', name: 'assistantUserId', value: v.assistant?.userId ?? null }],
      submit: (x) => send(`/visits/${v.id}/leave-chair`, x),
    }),
    finish: (v: VisitCard, today: string) => {
      let opened = false
      const bill = v.workNotInvoiced ? v.unbilled[0] : undefined
      const unpriced = bill?.items.every((i) => i.problem === 'LINE_PRICE_NOT_SET') === true
      // Also when the doctor writes the work down after this card was drawn: the API refuses, and the question appears.
      let askWhy = bill !== undefined
      ask({
        title: t('finishTitle'), ok: t(bill === undefined ? 'finish' : 'finishUnbilled'), done: t('finished'),
        intro: (
          <>
            {v.owedVnd > 0 ? t('owes', { patient: v.patient, amount: money(v.owedVnd) }) : v.patient}
            {bill !== undefined ? (
              <div className="k-notice">{t('notInvoiced', { what: bill.items.map((i) => i.description).join('; ') })} <button type="button" className="k-link" onClick={() => cash.bill(bill)}>{t('bill')}</button></div>
            ) : v.unbilled.length > 0 && <div>{t('unbilled')}</div>}
            {v.nothingRecorded && <div className="k-notice">{t('askDoctor')}</div>}
          </>
        ),
        fields: () => [
          askWhy && { kind: 'text', name: 'notInvoicedReason', label: t('whyNotInvoiced'), value: unpriced ? t('noPrice') : null },
          { kind: 'text', name: 'call', label: t('call'), optional: true }, { kind: 'date', name: 'due', label: t('due'), value: shiftDay(today, 2), optional: true }, desk,
        ],
        submit: async ({ call, due, doneBy, notInvoicedReason }) => {
          // The call first: once the visit is closed there is no second press of this button.
          if (text(call) !== undefined && !opened) {
            const owner = text(doneBy) ?? people.find((p) => p.role === 'Manager')?.userId
            await send('/follow-up-tasks', { personId: v.personId, taskType: 'AfterCareCall', title: call, ownerId: owner, dueDate: text(due) ?? shiftDay(today, 1), dueTime: '09:00', doneBy })
            opened = true
          }
          try {
            return await send(`/visits/${v.id}/finish`, { doneBy, notInvoicedReason })
          } catch (error) {
            if (error instanceof ApiError && error.code === 'VISIT_WORK_NOT_INVOICED') {
              askWhy = true
              void queryClient.invalidateQueries()
            }
            throw error
          }
        },
      })
    },
    called: (f: Today['followUps'][number], today: string) => {
      let logged = false
      ask({
        title: t('logCall'), ok: d('save'), done: t('called'), intro: <>{f.patient}, <a href={`tel:${f.phone}`}>{f.phone}</a><br />{f.title}</>,
        fields: (v) => [
          { kind: 'select', name: 'result', label: t('result'), half: true, value: 'done', options: (['done', 'none', 'later'] as const).map((r) => ({ value: r, label: t(`result.${r}`) })) },
          v['result'] !== undefined && v['result'] !== 'done' && { kind: 'date', name: 'nextDate', label: t('nextCall'), half: true, value: shiftDay(today, 1) },
          { kind: 'area', name: 'note', label: d('dialog.note'), optional: true }, { ...desk, label: t('caller') },
        ],
        submit: async ({ result, nextDate, note, doneBy }) => {
          const said = text(note) ?? t('callNote')
          if (!logged) {
            await send(`/follow-up-tasks/${f.id}/attempts`, {
              channel: 'Phone', outcome: result === 'done' ? 'Reached' : result === 'none' ? 'NoAnswer' : 'CallbackRequested', note: said, doneBy,
              ...(result === 'done' ? {} : { nextDate, nextTime: '09:00' }),
            })
            logged = true
          }
          if (result === 'done') await send(`/follow-up-tasks/${f.id}/status`, { status: 'Done', outcome: said, doneBy })
        },
      })
    },
  }
}
