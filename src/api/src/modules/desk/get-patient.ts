/** "Bệnh nhân": the list with what is open for each, and one patient's page. */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { clinicDateOf, clinicTimeOf } from '../../shared/time.js'
import { whoIsHere, type Lane } from '../visits/who-is-here.js'
import { allPatients, appointmentsOfPerson, getPatient, invoices, openVisits, plansWithWork } from './desk.repository.js'
import { toAppointment, type AppointmentView } from './get-calendar.js'
import { depositsHeld, invoiceSummaries, unbilledPlans, type InvoiceSummary, type UnbilledPlan } from './get-money.js'

export interface PatientListEntry {
  id: string
  fullName: string
  phone: string
  owedVnd: number
  next: AppointmentView | null
  /** Where they are in the clinic now, and their place among everyone here. Null for a patient who is not. */
  here: { lane: Lane; place: number } | null
}

const AHEAD = new Set(['Scheduled', 'Confirmed'])

export function getPatientList(tx: Transactor, clock: Clock): PatientListEntry[] {
  const now = clock.now()
  const slot = `${clinicDateOf(now)} ${clinicTimeOf(now)}`
  return tx.read((t) => {
    const owed = new Map<string, number>()
    for (const i of invoices(t)) owed.set(i.person_id, (owed.get(i.person_id) ?? 0) + Number(i.balance))
    const here = new Map(whoIsHere(t).map((p, place) => [p.personId, { lane: p.lane, place }]))
    return allPatients(t).map((p) => {
      const next = appointmentsOfPerson(t, p.id).filter((a) => AHEAD.has(a.status) && a.visit_id === null && a.scheduled_at >= slot).at(-1)
      return {
        id: p.id, fullName: p.full_name, phone: p.phone, owedVnd: owed.get(p.id) ?? 0, next: next === undefined ? null : toAppointment(next),
        here: here.get(p.id) ?? null,
      }
    })
  })
}

export interface PatientPage {
  id: string
  fullName: string
  phone: string
  dateOfBirth: string | null
  referralSource: string | null
  allergies: string | null
  medications: string | null
  conditions: string | null
  inClinic: boolean
  appointments: AppointmentView[]
  invoices: InvoiceSummary[]
  unbilled: UnbilledPlan[]
  owedVnd: number
  depositVnd: number
}

export function getPatientPage(tx: Transactor, clock: Clock, personId: string): PatientPage | undefined {
  return tx.read((t) => {
    const p = getPatient(t, personId)
    if (p === undefined) return undefined
    const bills = invoiceSummaries(t, invoices(t, { personId }))
    return {
      id: p.id, fullName: p.full_name, phone: p.phone, dateOfBirth: p.date_of_birth, referralSource: p.referral_source,
      allergies: p.allergies, medications: p.current_medications, conditions: p.medical_conditions,
      inClinic: openVisits(t).some((v) => v.person_id === personId),
      appointments: appointmentsOfPerson(t, personId).map(toAppointment),
      invoices: bills,
      unbilled: plansWithWork(t).some((x) => x.person_id === personId) ? unbilledPlans(t, clinicDateOf(clock.now()), personId) : [],
      owedVnd: bills.reduce((n, b) => n + b.leftVnd, 0),
      depositVnd: depositsHeld(t).find((d) => d.personId === personId)?.remainingVnd ?? 0,
    }
  })
}
