/**
 * What the manager's screens read and send. One request per screen
 * (`GET /api/clinic/desk/…`); every write goes through `send`, and the dialog
 * that sent it refreshes everything on screen, because one entry can move a
 * plan, a visit, a calendar and a bill at once.
 */

import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { apiFetch, jsonBody } from '../api/client'

export const clinicQuery = <T>(path: string | null) => ({ queryKey: ['clinic', path], queryFn: () => apiFetch<T>(`/api/clinic${path ?? ''}`) })

export function useClinic<T>(path: string | null) {
  return useQuery({
    ...clinicQuery<T>(path),
    enabled: path !== null,
    placeholderData: keepPreviousData,
    retry: 1,
  })
}

export const read = <T>(path: string): Promise<T> => apiFetch<T>(`/api/clinic${path}`)

/** `key` marks a money entry: sending it twice records it once. */
export function send<T>(path: string, body: object = {}, key?: string): Promise<T> {
  const init = jsonBody(body)
  if (key === undefined) return apiFetch<T>(`/api/clinic${path}`, init)
  return apiFetch<T>(`/api/clinic${path}`, { ...init, headers: { ...(init.headers as Record<string, string>), 'Idempotency-Key': key } })
}

export const remove = <T>(path: string): Promise<T> => apiFetch<T>(`/api/clinic${path}`, { method: 'DELETE' })

export type Role = 'Doctor' | 'Assistant' | 'Receptionist' | 'Accountant' | 'Patient' | 'Manager'

export interface StaffPerson {
  staffId: string
  userId: string
  name: string
  role: Role
  working: boolean
}
export const usePeople = () => useClinic<{ people: StaffPerson[] }>('/desk/people').data?.people ?? []

export interface Appointment {
  id: string
  personId: string
  patient: string
  date: string
  time: string
  durationMinutes: number
  status: string
  chairId: string | null
  chair: string | null
  doctorId: string
  doctor: string
  assistantId: string | null
  assistant: string | null
  notes: string | null
  service: string | null
  serviceVi: string | null
  planId: string | null
  arrived: boolean
  scheduledAt: string
}

export interface InvoiceSummary {
  id: string
  number: string | null
  status: string
  date: string
  personId: string
  patient: string
  planId: string
  plan: string
  lines: Array<{ description: string; amountVnd: number; /** The service it is for. */ procedureId: string | null }>
  discountVnd: number
  vatVnd: number
  totalVnd: number
  paidVnd: number
  leftVnd: number
}

/** What removing an item, or cancelling a plan, takes off its invoices. */
export interface Removal {
  invoices: Array<{ id: string; number: string | null; creditVnd: number; totalVnd: number; leftVnd: number }>
}

export interface UnbilledPlan {
  planId: string
  plan: string
  personId: string
  patient: string
  /** `procedureId`: null on a line that waits on a draft. */
  items: Array<{ procedureId: string | null; sessionId: string | null; sessionNumber: number | null; description: string; amountVnd: number | null; problem: string | null }>
  discountVnd: number
  /** What the invoice will come to, with the discount off. */
  amountVnd: number
}

/** Part of what `/desk/patients/:id` says. */
export interface PatientMoney {
  invoices: InvoiceSummary[]
  unbilled: UnbilledPlan[]
  owedVnd: number
  depositVnd: number
}

export interface OnlineRequest {
  id: string
  reference: string
  fullName: string
  phone: string
  preferredDate: string
  preferredPeriod: string
  service: string | null
  serviceVi: string | null
  note: string | null
  phoneMatch: { personId: string; name: string } | null
}

export interface ChairNow {
  id: string
  code: string
  available: boolean
  occupied: boolean
}

export interface VisitCard {
  id: string
  lane: 'Waiting' | 'InChair' | 'Checkout'
  personId: string
  patient: string
  allergies: string | null
  /** The form a new patient fills in; null when there is nothing to say about it. */
  survey: { state: 'Missing' } | { state: 'Open'; answered: number; total: number } | { state: 'Signed'; time: string; note: string | null } | null
  reason: string
  arrivedDate: string
  arrivedTime: string
  appointmentId: string | null
  chairId: string | null
  chair: string | null
  doctor: { userId: string; name: string } | null
  assistant: { userId: string; name: string; role: Role } | null
  deskNote: string | null
  waits: Array<{ id: string; reason: string; detail: string | null; owner: string; ownerRole: Role; expected: string | null; late: boolean }>
  plan: { id: string; title: string } | null
  owedVnd: number
  depositVnd: number
  invoice: InvoiceSummary | null
  /** The plans with work done on this visit come first. */
  unbilled: UnbilledPlan[]
  workNotInvoiced: boolean
  nothingRecorded: boolean
}

export interface Today {
  today: string
  now: string
  collectedVnd: number
  visits: VisitCard[]
  upcoming: Appointment[]
  chairs: ChairNow[]
  requests: OnlineRequest[]
  followUps: Array<{ id: string; title: string; personId: string; patient: string; phone: string }>
  lowStock: Array<{ id: string; name: string; unit: string; onHand: number; reorderAt: number }>
}
/** Asks again by itself while a patient is filling in their form: they do that on another screen. */
export const useToday = () => useQuery({
  ...clinicQuery<Today>('/desk/today'), placeholderData: keepPreviousData, retry: 1,
  refetchInterval: (query) => (query.state.data?.visits.some((v) => v.survey?.state === 'Open') === true ? 10_000 : false),
})

/** Where a patient is in the clinic now: the columns of "Hôm nay". */
export type Lane = 'Waiting' | 'InChair' | 'Checkout'

export interface PatientEntry {
  id: string
  fullName: string
  phone: string
  owedVnd: number
  next: Appointment | null
  /** Null for a patient who is not in the clinic; `place` is the order of everyone who is. */
  here: { lane: Lane; place: number } | null
}
export const usePatientList = () => useClinic<{ patients: PatientEntry[] }>('/desk/patients')

export interface PlanEntry {
  id: string
  personId: string
  /** The clinical record it was made in, for good. */
  record: { id: string; openedAt: string; inUse: boolean }
  patientName: string
  doctorId: string
  doctorUserId: string
  doctorName: string
  title: string
  status: string
  paymentMode: string
  notes: string | null
  createdAt: string
  done: number
  total: number
  open: number
  valueVnd: number
  isSpecial: boolean
  bar: string[]
  next: { kind: string; itemId: string | null; item: string | null; itemVi: string | null; at: string | null } | null
}

/** A plan in the list of every plan: whose it is to call, and the service a search found it by. */
export interface PlanListEntry extends PlanEntry {
  patientPhone: string
  matchedService: { name: string; nameVi: string | null } | null
  lane: Lane | null
}

/** One page of the plans a tab and a search leave; `counts` says what the search leaves in every tab. */
export interface PlanList {
  plans: PlanListEntry[]
  page: number
  perPage: number
  total: number
  counts: Record<string, number>
  /** Patients in the clinic now. */
  inClinic: number
  /** Of those, the ones with no open plan, and their plans in the tabs of ended ones. */
  hereWithoutPlan: Array<{ personId: string; fullName: string; phone: string; lane: Lane; ended: { Completed: number; Cancelled: number } }>
}

export interface PlanItem {
  id: string
  serviceCode: string | null
  service: string
  serviceVi: string | null
  area: string | null
  toothScope: string
  material: string | null
  isSpecial: boolean
  isFree: boolean
  status: string
  plannedSessions: number
  sessionsDone: number
  openSession: { id: string; performedBy: string; assistantId: string | null } | null
  teeth: Array<{ toothCode: string; surfaces: string | null; role: string | null }>
  /** What the price is multiplied by: pieces, teeth or surfaces. */
  quantity: number
  unitPriceVnd: number | null
  priceVnd: number | null
  /** VAT an invoice from before 2026-12-28 put on top of the price; otherwise 0. */
  vatAddedVnd: number
  doctorNote: string | null
  nextVisit: { id: string; date: string; time: string; durationMinutes: number; chairId: string | null; chair: string | null; doctorId: string; doctorName: string } | null
}

export interface PlanPageData extends PlanEntry {
  allergies: string | null
  justification: string | null
  discount: { percent: number; expiresOn: string; reason: string } | null
  steps: Array<{ status: string; date: string; reason: string | null }>
  procedures: PlanItem[]
}

export interface PlanningOptions {
  /** The clinic's own, in its order; one can be empty. */
  groups: Array<{ id: string; name: string }>
  services: Array<{
    id: string
    /** The clinic's own number, DV00049; null on KPX's consultation. */
    code: string | null
    name: string
    nameVi: string | null
    group: string | null
    toothScope: string
    pricingBasis: string
    isSpecial: boolean
    unitPriceVnd: number | null
    /** What it leaves on the tooth once done; null for nothing. */
    resultingConditionType: string | null
    /** What it is usually for, in the words of a condition's own; then the cavity (I to V) and the only teeth. */
    usualWork: string | null
    cavityClass: string | null
    meantFor: string | null
  }>
}

export interface LedgerPerson {
  userId: string
  name: string
  role: Role
  entryKind: string | null
  wasName: string | null
}

export interface LedgerEntry {
  id: string
  kind: string
  entryId: string
  date: string
  time: string
  personId: string | null
  patient: string | null
  planId: string | null
  event: string
  fromEvent: string | null
  subject: string | null
  subjectVi: string | null
  detail: string | null
  number: number | null
  total: number | null
  amountVnd: number | null
  note: string | null
  reason: string | null
  riskExplained: boolean
  people: LedgerPerson[]
  correctionReason: string | null
}
