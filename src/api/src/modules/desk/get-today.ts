/** "Hôm nay": who is in the clinic and what each needs next, who is still expected, and what is waiting on the manager. */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { addDays, clinicDateOf, clinicTimeOf, instantOfStored } from '../../shared/time.js'
import { surveyState, type SurveyState } from '../health-survey/survey-state.js'
import { openCounts } from '../lab/lab.repository.js'
import { chairsInUse } from '../scheduling/chairs.repository.js'
import { laneOf, type Lane } from '../visits/who-is-here.js'
import { getRequestQueue, type QueuedRequest } from '../waitlist/get-request-queue.js'
import { hasPaymentFollowUp, visitWorkOf } from '../visits/checkout.repository.js'
import { daySpan } from './clinic-day.js'
import {
  appointmentsBetween, collectedBetween, dueFollowUps, invoices, lowStock, openPlanOf, openVisits, openWaits,
} from './desk.repository.js'
import { toAppointment, type AppointmentView } from './get-calendar.js'
import { depositsHeld, invoiceSummaries, unbilledPlans, type InvoiceSummary, type UnbilledPlan } from './get-money.js'

export interface VisitCard {
  id: string
  lane: Lane
  personId: string
  patient: string
  allergies: string | null
  /** The health survey, while there is something to say about it. */
  survey: SurveyState | null
  reason: string
  /** Clinic day and time they came in; an old visit left open shows its day. */
  arrivedDate: string
  arrivedTime: string
  appointmentId: string | null
  chairId: string | null
  chair: string | null
  doctor: { userId: string; name: string } | null
  assistant: { userId: string; name: string; role: string } | null
  deskNote: string | null
  waits: Array<{ id: string; reason: string; detail: string | null; owner: string; ownerRole: string; expected: string | null; late: boolean }>
  plan: { id: string; title: string } | null
  owedVnd: number
  depositVnd: number
  invoice: InvoiceSummary | null
  /** The plans with work done on this visit come first. */
  unbilled: UnbilledPlan[]
  /** Work done on this visit is on no invoice and nobody owns it: finishing asks for one, or for a reason. */
  workNotInvoiced: boolean
  /** Nothing done or charged on this visit is written down yet. */
  nothingRecorded: boolean
}

export interface Today {
  today: string
  now: string
  collectedVnd: number
  visits: VisitCard[]
  upcoming: AppointmentView[]
  chairs: Array<{ id: string; code: string; available: boolean; occupied: boolean }>
  requests: QueuedRequest[]
  followUps: Array<{ id: string; title: string; personId: string; patient: string; phone: string }>
  lowStock: Array<{ id: string; name: string; unit: string; onHand: number; reorderAt: number }>
}

export function getToday(tx: Transactor, clock: Clock): Today {
  const now = clock.now()
  const today = clinicDateOf(now)
  const requests = getRequestQueue(tx, 'Pending').requests
  return tx.read((t) => {
    const span = daySpan(today)
    const waits = openWaits(t)
    const seated = openVisits(t)
    const deposits = depositsHeld(t)
    const visits = seated.map((v): VisitCard => {
      const arrived = instantOfStored(v.arrived_at)
      const work = visitWorkOf(t, v.id)
      const ofThisVisit = (u: UnbilledPlan): number => (work.uninvoicedPlanIds.includes(u.planId) ? 0 : 1)
      const bills = invoices(t, { personId: v.person_id }).filter((i) => Number(i.balance) > 0)
      return {
        id: v.id, lane: laneOf(v.status), personId: v.person_id, patient: v.patient, allergies: v.allergies, survey: surveyState(t, v.person_id, now), reason: v.reason,
        arrivedDate: clinicDateOf(arrived), arrivedTime: clinicTimeOf(arrived), appointmentId: v.appointment_id, chairId: v.chair_id, chair: v.chair,
        doctor: v.doctor_user_id === null ? null : { userId: v.doctor_user_id, name: v.doctor ?? '' },
        assistant: v.assistant_user_id === null ? null : { userId: v.assistant_user_id, name: v.assistant ?? '', role: v.assistant_role ?? '' },
        deskNote: v.desk_note,
        waits: waits.filter((w) => w.visit_id === v.id).map((w) => {
          const due = w.expected_ready_at === null ? null : instantOfStored(w.expected_ready_at)
          return {
            id: w.id, reason: w.reason, detail: w.detail, owner: w.owner, ownerRole: w.owner_role,
            expected: due === null ? null : clinicTimeOf(due), late: due !== null && due < now,
          }
        }),
        plan: openPlanOf(t, v.person_id) ?? null,
        owedVnd: bills.reduce((n, i) => n + Number(i.balance), 0),
        depositVnd: deposits.find((d) => d.personId === v.person_id)?.remainingVnd ?? 0,
        invoice: invoiceSummaries(t, bills.slice(0, 1))[0] ?? null,
        unbilled: unbilledPlans(t, today, v.person_id).sort((a, b) => ofThisVisit(a) - ofThisVisit(b)),
        workNotInvoiced: work.uninvoicedPlanIds.length > 0 && !hasPaymentFollowUp(t, v.id),
        nothingRecorded: !work.recorded,
      }
    })
    return {
      today, now: clinicTimeOf(now), collectedVnd: collectedBetween(t, span.from, span.until), visits,
      upcoming: appointmentsBetween(t, today, addDays(today, 1))
        .filter((a) => (a.status === 'Scheduled' || a.status === 'Confirmed') && a.visit_id === null).map(toAppointment),
      chairs: chairsInUse(t).map((c) => ({
        id: c.id, code: c.code, available: c.status === 'Available', occupied: seated.some((v) => v.status === 'InChair' && v.chair_id === c.id),
      })),
      requests,
      followUps: dueFollowUps(t, span.until).map((f) => ({ id: f.id, title: f.title, personId: f.person_id, patient: f.patient, phone: f.phone })),
      lowStock: lowStock(t).map((i) => ({ id: i.id, name: i.name, unit: i.unit, onHand: Number(i.on_hand), reorderAt: Number(i.reorder_at) })),
    }
  })
}

/** The numbers beside the menu. */
export function getBadges(tx: Transactor, clock: Clock): { pendingRequests: number; lowStock: number; lateLabOrders: number } {
  const pendingRequests = getRequestQueue(tx, 'Pending').requests.length
  return tx.read((t) => ({ pendingRequests, lowStock: lowStock(t).length, lateLabOrders: openCounts(t, clinicDateOf(clock.now())).late }))
}
