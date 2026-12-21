/**
 * The receptionist KPI (slice S20.3), for the payroll side: per receptionist,
 * in one month, the follow-ups they booked and how many came back, the
 * patients they registered and how many completed a first visit, and the
 * bounties those earned. Months are clinic months.
 */

import type { Transactor } from '@kpx/db'

import { clinicDateOf, instantOfStored } from '../../shared/time.js'

export interface BountyLine {
  occurredOn: string
  eventType: string
  patient: string
  appointmentId: string | null
  amountVnd: number
  settled: boolean
}

export interface ReceptionistKpi {
  staff: { id: string; name: string }
  followUpsBooked: number
  followUpsCompleted: number
  patientsRegistered: number
  firstVisitsCompleted: number
  bountiesVnd: number
  bounties: BountyLine[]
}

const monthOfStored = (stored: string) => clinicDateOf(instantOfStored(stored)).slice(0, 7)

export function getReceptionistKpi({ tx, month }: { tx: Transactor; month: string }): ReceptionistKpi[] {
  return tx.read((t) =>
    t.all<{ id: string; user_id: string; name: string }>(
      t.qb.selectFrom('staff_profile as s').innerJoin('app_user as u', 'u.id', 's.user_id').select(['s.id', 's.user_id', 'u.full_name as name'])
        .where('u.role', '=', 'Receptionist').orderBy('u.full_name'),
    ).map((r) => {
      // Appointment times are clinic wall time; the rest are stored instants.
      const booked = t.all<{ scheduled_at: string }>(t.qb.selectFrom('appointment').select('scheduled_at').where('followed_up_by', '=', r.user_id))
        .filter((a) => a.scheduled_at.slice(0, 7) === month).length
      const registered = t.all<{ created_at: string }>(t.qb.selectFrom('patient_profile').select('created_at').where('created_by', '=', r.user_id))
        .filter((p) => monthOfStored(p.created_at) === month).length
      const bounties = t.all<{ occurred_at: string; event_type: string; patient: string; appointment_id: string | null; amount: number | null; status: string | null }>(
        t.qb.selectFrom('receptionist_performance_log as l')
          .innerJoin('patient_profile as pp', 'pp.id', 'l.patient_id').innerJoin('app_user as pu', 'pu.id', 'pp.user_id')
          .leftJoin('commission_entry as ce', 'ce.performance_log_id', 'l.id')
          .select(['l.occurred_at', 'l.event_type', 'pu.full_name as patient', 'l.appointment_id', 'ce.amount', 'ce.status'])
          .where('l.receptionist_id', '=', r.id).orderBy('l.occurred_at').orderBy('l.id'),
      ).filter((b) => monthOfStored(b.occurred_at) === month).map((b) => ({
        occurredOn: clinicDateOf(instantOfStored(b.occurred_at)), eventType: b.event_type, patient: b.patient, appointmentId: b.appointment_id,
        amountVnd: Number(b.amount ?? 0), settled: b.status === 'IncludedInPayroll',
      }))
      return {
        staff: { id: r.id, name: r.name },
        followUpsBooked: booked,
        followUpsCompleted: bounties.filter((b) => b.eventType === 'SuccessfulFollowUp').length,
        patientsRegistered: registered,
        firstVisitsCompleted: bounties.filter((b) => b.eventType === 'NewPatientRegistered').length,
        bountiesVnd: bounties.reduce((s, b) => s + b.amountVnd, 0),
        bounties,
      }
    }),
  )
}
