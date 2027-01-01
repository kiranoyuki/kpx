/**
 * "Nhân sự": everyone work is recorded for, with this month's work, commission
 * and an estimate of their pay. The payslip itself is still payroll's to
 * compute and approve; this is the running figure before that.
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { addDays, clinicDateOf, instantOfStored, toLocalDate } from '../../shared/time.js'
import { entriesPerPerson } from '../ledger/ledger.repository.js'
import { weeklyHours } from '../people/people.repository.js'
import { hasRecords } from '../people/staff-records.js'
import { lastApprovedDay } from '../payroll/payroll.repository.js'
import { monthOf, spanOf } from './clinic-day.js'
import { adjustmentsBetween, allStaff, bookedWith, commissionBetween, hoursBetween, wagesAfter, wagesOf, wagesOn, type StaffRow } from './desk.repository.js'

export interface StaffEntry {
  id: string
  userId: string
  fullName: string
  phone: string
  role: string
  employmentStatus: string
  /** Still working here: offered first when naming who did something. */
  working: boolean
  entries: number
  commissionVnd: number
  payVnd: number
  /** In force today. */
  wage: { type: 'Monthly' | 'Hourly'; rateVnd: number } | null
  /** The first one that will take its place. */
  nextWage: { type: 'Monthly' | 'Hourly'; rateVnd: number; from: string } | null
  minutes: number
  baseVnd: number
}

export interface StaffPage extends StaffEntry {
  month: string
  email: string | null
  joinDate: string
  /** Their last day, once they have left. */
  endDate: string | null
  specialty: string | null
  licenseNumber: string | null
  /** The newest first. One can start on a day to come. */
  wages: Array<{ type: 'Monthly' | 'Hourly'; rateVnd: number; from: string; reason: string | null; state: 'Next' | 'Now' | 'Past' }>
  /** The first day a new wage can start: the job's first, or the day after the last approved pay. */
  wageOpenFrom: string
  /** A doctor's hours every week, Monday first; 0 is Sunday. */
  hours: Array<{ weekday: number; from: string; until: string }>
  /** Appointments still to come with them, for the manager to move when they leave. */
  booked: Array<{ id: string; date: string; time: string; patient: string }>
  /** Nothing is recorded for them, so the name can still be deleted. */
  canDelete: boolean
  commission: Array<{ date: string; patient: string | null; service: string | null; baseVnd: number; amountVnd: number }>
  adjustments: Array<{ reason: string; amountVnd: number }>
}

const WORKING = new Set(['Active', 'Intern'])

function monthFacts(t: Tx, clock: Clock) {
  const today = clinicDateOf(clock.now())
  const { first, next } = monthOf(today)
  const span = spanOf(first, next)
  return {
    month: first.slice(0, 7),
    entries: entriesPerPerson(t, span.from, span.until),
    wages: wagesOn(t, today),
    nextWages: wagesAfter(t, today),
    hours: hoursBetween(t, first, next),
    commission: commissionBetween(t, span.from, span.until),
    adjustments: adjustmentsBetween(t, span.from, span.until),
  }
}

function toEntry(s: StaffRow, m: ReturnType<typeof monthFacts>): StaffEntry {
  const wage = m.wages.find((w) => w.staff_id === s.id)
  const next = m.nextWages.find((w) => w.staff_id === s.id)
  const hours = m.hours.find((h) => h.staff_id === s.id)
  const working = WORKING.has(s.employment_status)
  const commissionVnd = m.commission.filter((c) => c.staff_id === s.id).reduce((n, c) => n + Number(c.amount), 0)
  const adjusted = m.adjustments.filter((a) => a.staff_id === s.id).reduce((n, a) => n + (a.direction === 'Credit' ? 1 : -1) * Number(a.amount), 0)
  const baseVnd = wage === undefined ? 0 : wage.wage_type === 'Hourly' ? Number(hours?.pay ?? 0) : working ? Number(wage.rate) : 0
  return {
    id: s.id, userId: s.user_id, fullName: s.full_name, phone: s.phone, role: s.role, employmentStatus: s.employment_status, working,
    entries: m.entries.get(s.user_id) ?? 0, commissionVnd, payVnd: baseVnd + commissionVnd + adjusted,
    wage: wage === undefined ? null : { type: wage.wage_type, rateVnd: Number(wage.rate) },
    nextWage: next === undefined ? null : { type: next.wage_type, rateVnd: Number(next.rate), from: next.effective_from }, minutes: Number(hours?.minutes ?? 0), baseVnd,
  }
}

export function getStaffList(tx: Transactor, clock: Clock): { month: string; staff: StaffEntry[] } {
  return tx.read((t) => {
    const m = monthFacts(t, clock)
    return { month: m.month, staff: allStaff(t).map((s) => toEntry(s, m)) }
  })
}

export function getStaffPage(tx: Transactor, clock: Clock, staffId: string): StaffPage | undefined {
  return tx.read((t) => {
    const s = allStaff(t).find((x) => x.id === staffId)
    if (s === undefined) return undefined
    const m = monthFacts(t, clock)
    const today = clinicDateOf(clock.now())
    const wages = wagesOf(t, s.id)
    const inForce = wages.find((w) => w.effective_from <= today)
    const approved = lastApprovedDay(t, s.id)
    const afterApproved = approved === null ? s.join_date : addDays(toLocalDate(approved), 1)
    return {
      ...toEntry(s, m), month: m.month,
      email: s.email, joinDate: s.join_date, endDate: s.end_date, specialty: s.specialty, licenseNumber: s.license_number,
      wages: wages.map((w) => ({
        type: w.wage_type, rateVnd: Number(w.rate), from: w.effective_from, reason: w.reason, state: w.effective_from > today ? 'Next' : w === inForce ? 'Now' : 'Past',
      })),
      wageOpenFrom: afterApproved > s.join_date ? afterApproved : s.join_date,
      hours: weeklyHours(t, s.id).map(({ weekday, from, until }) => ({ weekday, from, until })),
      booked: bookedWith(t, s.id, today).map((a) => ({ id: a.id, date: a.scheduled_at.slice(0, 10), time: a.scheduled_at.slice(11, 16), patient: a.patient })),
      canDelete: s.role !== 'Manager' && !hasRecords(t, s),
      commission: m.commission.filter((c) => c.staff_id === s.id).map((c) => ({
        date: clinicDateOf(instantOfStored(c.earned_at)), patient: c.patient, service: c.service, baseVnd: Number(c.commission_base), amountVnd: Number(c.amount),
      })),
      adjustments: m.adjustments.filter((a) => a.staff_id === s.id).map((a) => ({ reason: a.reason, amountVnd: (a.direction === 'Credit' ? 1 : -1) * Number(a.amount) })),
    }
  })
}

/** Who can be named on an entry, everyone who ever worked here, those still working first. */
export function getPeople(tx: Transactor): Array<{ staffId: string; userId: string; name: string; role: string; working: boolean }> {
  return tx.read((t) =>
    allStaff(t).map((s) => ({ staffId: s.id, userId: s.user_id, name: s.full_name, role: s.role, working: WORKING.has(s.employment_status) }))
      .sort((a, b) => Number(b.working) - Number(a.working)),
  )
}
