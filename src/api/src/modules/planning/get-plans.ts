/**
 * The plan screens' reads: every plan with how far it is and what to do next,
 * and one plan with its items, prices, bookings and dates.
 *
 * Projections (`conventions.md` §2) — they decide no rule. What they borrow is
 * `nextStatuses` / `nextPlanStatuses`, so the UI offers exactly the moves the
 * commands accept, and `plan-summary.ts` for the derived words and numbers.
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { multiply, type Vnd } from '../../shared/money.js'
import { clinicDateOf, instantOfStored } from '../../shared/time.js'
import { canonicalStamp, nextStatuses, type ProcedureStatus } from './domain/decision-chain.js'
import { nextPlanStatuses, type PlanStatus } from './domain/plan-chain.js'
import { nextStep, progressOf, standing, type NextStep, type PlanProgress, type SummaryItem } from './domain/plan-summary.js'
import { quantityFor, resolveUnitPrice, type PricingBasis } from './domain/quote.js'
import { allergiesOf, itemsOfPlans, nextVisitsOf, openSessionsOf, planSteps, vatAddedOn, type NextVisitRow, type PlanItemRow } from './plan-reads.repository.js'
import {
  allPlans,
  getPlan,
  lastJustificationOf,
  liveDiscountOf,
  listDoctors,
  listMaterials,
  listServices,
  plansForPerson,
  pricesFor,
  teethFor,
  trailOf,
  type PlanRow,
} from './planning.repository.js'

export interface PlanSummary {
  id: string
  patientId: string
  /** The clinical record it was made in. New items go only into plans of the one in use. */
  record: { id: string; openedAt: string; inUse: boolean }
  personId: string
  patientName: string
  doctorId: string
  doctorUserId: string
  doctorName: string
  title: string
  status: string
  paymentMode: string
  startDate: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

function toSummary(row: PlanRow): PlanSummary {
  return {
    id: row.id,
    patientId: row.patient_id,
    record: { id: row.clinical_record_id, openedAt: canonicalStamp(row.record_opened_at), inUse: row.record_in_use === 1 },
    personId: row.person_id,
    patientName: row.patient_name,
    doctorId: row.doctor_id,
    doctorUserId: row.doctor_user_id,
    doctorName: row.doctor_name,
    title: row.title,
    status: row.status,
    paymentMode: row.payment_mode,
    startDate: row.start_date,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

/** What the plan lists add to a summary: progress, worth, and what to do next. */
export interface PlanBoardEntry extends PlanSummary, PlanProgress {
  isSpecial: boolean
  /** One status per standing item, for the segmented bar. */
  bar: ProcedureStatus[]
  next: (NextStep & { itemVi: string | null }) | null
}

interface PricedItem extends SummaryItem {
  row: PlanItemRow
  unitPriceVnd: Vnd | null
  quantity: number
  quantityAssumed: boolean
  teeth: Array<{ toothCode: string; surfaces: string | null; role: string | null }>
  nextVisit: NextVisitRow | null
}

/** Items with today's price: the frozen one once invoiced, else the price list's. Free rework costs nothing. */
function pricedItems(t: Tx, planIds: readonly string[], today: string): Map<string, PricedItem[]> {
  const rows = itemsOfPlans(t, planIds)
  const ids = rows.map((r) => r.id)
  const prices = ids.length === 0 ? [] : pricesFor(t, [...new Set(rows.map((r) => r.service_category_id))])
  const teeth = ids.length === 0 ? [] : teethFor(t, ids)
  const visits = nextVisitsOf(t, ids, today)
  const vatAdded = vatAddedOn(t, ids)
  const byPlan = new Map<string, PricedItem[]>(planIds.map((id) => [id, []]))
  for (const row of rows) {
    const own = teeth.filter((x) => x.procedure_id === row.id).map((x) => ({ toothCode: x.tooth_code, surfaces: x.surfaces, role: x.role }))
    const { quantity, assumed } = quantityFor(row.pricing_basis as PricingBasis, own, row.quantity)
    const listed = prices.filter((p) => p.service_category_id === row.service_category_id)
      .map((p) => ({ materialOptionId: p.material_option_id, unitPriceVnd: p.unit_price, effectiveFrom: p.effective_from }))
    const unitPriceVnd = row.remedy_for_failure_id !== null ? 0 : (row.unit_price ?? resolveUnitPrice(listed, row.material_option_id, today) ?? null)
    const nextVisit = visits.find((v) => v.procedure_id === row.id) ?? null
    byPlan.get(row.plan_id)?.push({
      id: row.id, name: row.service, status: row.status, row, unitPriceVnd, quantity, quantityAssumed: assumed, teeth: own,
      priceVnd: unitPriceVnd === null ? null : multiply(unitPriceVnd, quantity), vatAddedVnd: vatAdded.get(row.id) ?? 0, nextVisit, nextVisitAt: nextVisit?.scheduled_at ?? null,
    })
  }
  return byPlan
}

/** The clinic's own Vietnamese name for a service opens its description: "Niềng răng — …". */
export function vietnameseName(description: string | null): string | null {
  const name = description?.split(' — ')[0]?.trim()
  return name === undefined || name === '' || name === description ? null : name
}

function toBoard(plan: PlanRow, items: readonly PricedItem[]): PlanBoardEntry {
  const next = nextStep(plan.status, items)
  return {
    ...toSummary(plan),
    ...progressOf(items),
    isSpecial: items.some((i) => i.row.is_special === 1),
    bar: standing(items).map((i) => i.status as ProcedureStatus),
    next: next === null ? null : { ...next, itemVi: vietnameseName(items.find((i) => i.id === next.itemId)?.row.service_description ?? null) },
  }
}

/** Reads and prices the items of these plans at once, then words any one of them. */
export function boardOf(t: Tx, plans: readonly PlanRow[], today: string): (plan: PlanRow) => PlanBoardEntry {
  const items = pricedItems(t, plans.map((p) => p.id), today)
  return (plan) => toBoard(plan, items.get(plan.id) ?? [])
}

/** Every plan in the clinic, or one patient's, newest first. */
export function getPlanBoard(tx: Transactor, clock: Clock, personId: string | null): PlanBoardEntry[] {
  return tx.read((t) => {
    const plans = personId === null ? allPlans(t) : plansForPerson(t, personId)
    return plans.map(boardOf(t, plans, clinicDateOf(clock.now())))
  })
}

export interface PlanProcedure {
  id: string
  sequence: number
  serviceCategoryId: string
  /** The clinic's number for the service; null on KPX's own. */
  serviceCode: string | null
  service: string
  serviceVi: string | null
  /** The jaw or sextant it is done on. */
  area: string | null
  toothScope: string
  materialOptionId: string | null
  material: string | null
  isSpecial: boolean
  isFree: boolean
  status: ProcedureStatus
  plannedSessions: number
  sessionsDone: number
  /** A session under way: the names on it prefill the form that finishes it. */
  openSession: { id: string; performedBy: string; assistantId: string | null } | null
  teeth: Array<{ toothCode: string; surfaces: string | null; role: string | null }>
  unitPriceVnd: number | null
  quantity: number
  /** Priced per tooth or surface and none is noted yet, so one is assumed. */
  quantityAssumed: boolean
  priceVnd: number | null
  /** What an invoice from before 2026-12-28 put on top of it. 0 on any other: there the VAT is in the price. */
  vatAddedVnd: number
  doctorNote: string | null
  completedDate: string | null
  nextVisit: { id: string; date: string; time: string; durationMinutes: number; chairId: string | null; chair: string | null; doctorId: string; doctorName: string } | null
  /** What rule 10 will accept from here. */
  nextStatuses: readonly ProcedureStatus[]
}

export interface PlanDetail extends PlanBoardEntry {
  allergies: string | null
  /** The doctor's clinical justification for the special services, once written. */
  justification: string | null
  discount: { percent: number; expiresOn: string; reason: string } | null
  /** Clinic day the plan last entered each status it has been in, and why. */
  steps: Array<{ status: string; date: string; reason: string | null }>
  nextStatusesOfPlan: readonly PlanStatus[]
  procedures: PlanProcedure[]
}

/** Undefined when there is no such plan; the route turns that into a 404. */
export function getPlanDetail(tx: Transactor, clock: Clock, planId: string): PlanDetail | undefined {
  return tx.read((t) => {
    const plan = getPlan(t, planId)
    if (plan === undefined) return undefined
    const today = clinicDateOf(clock.now())
    const items = pricedItems(t, [planId], today).get(planId) ?? []
    const open = openSessionsOf(t, items.map((i) => i.id))
    const discount = liveDiscountOf(t, planId, today)
    const steps = new Map(planSteps(t, planId).map((s) => [s.to_status, { status: s.to_status, date: clinicDateOf(instantOfStored(s.decided_at)), reason: s.reason }]))
    return {
      ...toBoard(plan, items),
      allergies: allergiesOf(t, plan.patient_id),
      justification: lastJustificationOf(t, planId) ?? null,
      discount: discount === undefined ? null : { percent: discount.percent, expiresOn: discount.expires_on, reason: discount.reason },
      steps: [...steps.values()],
      nextStatusesOfPlan: nextPlanStatuses(plan.status as PlanStatus),
      procedures: items.map(({ row, nextVisit, ...item }) => {
        const session = open.find((s) => s.procedure_id === row.id)
        return {
          id: row.id, sequence: row.sequence, serviceCategoryId: row.service_category_id,
          serviceCode: row.service_code, service: row.service, serviceVi: vietnameseName(row.service_description), area: row.area, toothScope: row.tooth_scope,
          materialOptionId: row.material_option_id, material: row.material,
          isSpecial: row.is_special === 1, isFree: row.remedy_for_failure_id !== null,
          status: row.status as ProcedureStatus, plannedSessions: row.planned_sessions, sessionsDone: Number(row.sessions_done),
          openSession: session === undefined ? null : { id: session.id, performedBy: session.performed_by, assistantId: session.assistant_id },
          teeth: item.teeth, unitPriceVnd: item.unitPriceVnd, quantity: item.quantity, quantityAssumed: item.quantityAssumed, priceVnd: item.priceVnd, vatAddedVnd: item.vatAddedVnd,
          doctorNote: row.doctor_note, completedDate: row.completed_date,
          nextVisit: nextVisit === null ? null : {
            id: nextVisit.id, date: nextVisit.scheduled_at.slice(0, 10), time: nextVisit.scheduled_at.slice(11, 16), durationMinutes: nextVisit.duration_minutes,
            chairId: nextVisit.chair_id, chair: nextVisit.chair, doctorId: nextVisit.doctor_id, doctorName: nextVisit.doctor,
          },
          nextStatuses: nextStatuses(row.status as ProcedureStatus),
        }
      }),
    }
  })
}

export interface PlanningOptions {
  services: Array<{
    id: string
    name: string
    requiresMaterialChoice: boolean
    nameVi: string | null
    pricingBasis: string
    isSpecial: boolean
    /** The clinic's number for it; null on KPX's own. */
    code: string | null
    group: string | null
    /** What it is usually for (`condition_type.usual_work`), the cavity a filling is for, and the only teeth it suits. */
    usualWork: string | null
    cavityClass: string | null
    meantFor: string | null
    /** Whether it is added by choosing teeth, a jaw or a sextant, or a number (`service_category.tooth_scope`). */
    toothScope: string
    /** Today's unit price with no material chosen; null when none is in force. */
    unitPriceVnd: number | null
    /** What it leaves on the tooth when done: the chart picks a service for a finding by it. */
    resultingConditionType: string | null
  }>
  materials: Array<{ id: string; serviceCategoryId: string; name: string; unitPriceVnd: number | null }>
  doctors: Array<{ id: string; fullName: string; employmentStatus: string }>
}

/**
 * Every active material is listed, not only the chosen service's: the form
 * filters for convenience, and a mismatch is still the command's to refuse
 * (rule 14).
 */
export function getPlanningOptions(tx: Transactor, clock: Clock): PlanningOptions {
  return tx.read((t) => {
    const today = clinicDateOf(clock.now())
    const services = listServices(t)
    const prices = pricesFor(t, services.map((s) => s.id))
    const priceOf = (serviceId: string, materialId: string | null): number | null =>
      resolveUnitPrice(
        prices.filter((p) => p.service_category_id === serviceId)
          .map((p) => ({ materialOptionId: p.material_option_id, unitPriceVnd: p.unit_price, effectiveFrom: p.effective_from })),
        materialId, today,
      ) ?? null
    return {
    services: services.map((row) => ({
      nameVi: vietnameseName(row.description),
      unitPriceVnd: priceOf(row.id, null),
      id: row.id,
      name: row.name,
      requiresMaterialChoice: row.requires_material_choice === 1,
      pricingBasis: row.pricing_basis,
      isSpecial: row.is_special === 1,
      toothScope: row.tooth_scope,
      resultingConditionType: row.resulting_condition_type,
      code: row.code,
      group: row.service_group,
      usualWork: row.usual_work,
      cavityClass: row.cavity_class,
      meantFor: row.meant_for,
    })),
    materials: listMaterials(t).map((row) => ({
      id: row.id,
      serviceCategoryId: row.service_category_id,
      name: row.name,
      unitPriceVnd: priceOf(row.service_category_id, row.id),
    })),
    doctors: listDoctors(t).map((row) => ({
      id: row.id,
      fullName: row.full_name,
      employmentStatus: row.employment_status,
    })),
    }
  })
}

export interface TrailEntry {
  id: string
  fromStatus: string | null
  toStatus: string
  decidedBy: string
  decidedByName: string
  /** Canonical UTC instant, whichever spelling the row was stored in. */
  decidedAt: string
  reason: string | null
  riskExplained: boolean | null
  note: string | null
}

/** Oldest first. Sorted on the canonical stamp: the seed and API spell it differently. */
export function getProcedureTrail(tx: Transactor, procedureId: string): TrailEntry[] {
  return tx.read((t) =>
    trailOf(t, procedureId)
      .map((row) => ({
        id: row.id,
        fromStatus: row.from_status,
        toStatus: row.to_status,
        decidedBy: row.decided_by,
        decidedByName: row.decided_by_name,
        decidedAt: canonicalStamp(row.decided_at),
        reason: row.reason,
        riskExplained: row.risk_explained === null ? null : row.risk_explained === 1,
        note: row.note,
      }))
      .sort((a, b) => (a.decidedAt < b.decidedAt ? -1 : a.decidedAt > b.decidedAt ? 1 : 0)),
  )
}
