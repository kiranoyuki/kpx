/**
 * The patient app's one way to the API: public requests and the explicitly
 * mocked patient portal share error handling, but only patient requests carry
 * the acting-user header. The error shape is the API's one shape; `code` is the contract.
 */

import { getActingPatientId } from './actingPatient'
import { savedLang } from './i18n'

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly field?: string) {
    super(message)
  }
}

/** The API could not be reached at all — shown as "call us", not a blank page. */
export class Unreachable extends Error {}

async function request<T>(path: string, init: RequestInit = {}, prefix = '/api/public'): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('Accept-Language', savedLang())
  if (init.body !== undefined) headers.set('Content-Type', 'application/json')
  let response: Response
  try {
    response = await fetch(`${prefix}${path}`, { ...init, headers })
  } catch {
    throw new Unreachable()
  }
  const body: unknown = await response.json().catch(() => undefined)
  if (response.ok) return body as T
  const error = (body as { error?: { code?: string; message?: string; field?: string } } | undefined)?.error
  if (error?.code === undefined) throw new Unreachable()
  throw new ApiError(response.status, error.code, error.message ?? error.code, error.field)
}

export interface Service { id: string; name: string; description: string | null; fromPriceVnd: number | null }
export type Period = 'Morning' | 'Afternoon' | 'Evening'
export interface NewRequest {
  fullName: string; phone: string; email?: string; preferredDate: string; preferredPeriod: Period; serviceCategoryId?: string; note?: string
}
export type RequestStatus = 'Pending' | 'Booked' | 'Declined' | 'Withdrawn'
export interface MockPatient { id: string; name: string }
/** `PendingApproval` is no longer given to a plan; one may keep it from before. */
export type PlanStatus = 'Draft' | 'PendingApproval' | 'Active' | 'Completed' | 'Cancelled'
export type ApprovalStatus = 'Pending' | 'Approved' | 'Rejected'
export interface PlanDiscount {
  id: string; title: string; status: ApprovalStatus
  reason: string; reviewNote: string | null; reviewedByName: string | null; reviewedAt: string | null
}
export interface TreatmentPlan {
  id: string; title: string; status: PlanStatus; doctorName: string; paymentMode: 'Upfront' | 'PerSession'; updatedAt: string
  procedures: Array<{ id: string; sequence: number; service: string; material: string | null; status: string }>
  /** Why the doctor recommends each special service. */
  specialServices: Array<{ service: string; reason: string }>
  discounts: PlanDiscount[]
}

export interface SurveyOption { value: string; label: string }
/** One question of the clinic's form. The API words it and says what may be answered; `opensOn` is the choice that opens the options and the box. */
export interface SurveyQuestion {
  id: string; number: string; text: string; short: string; hint: string | null; choices: SurveyOption[]; opensOn: string | null
  options: SurveyOption[]; detail: string | null; notice: string[]; isPrivate: boolean
}
export interface SurveyPage { part: 'Medical' | 'Dental'; title: string; questions: SurveyQuestion[] }
export interface SurveyAnswer { choice: string | null; options: string[]; detail: string }
export type SurveyAnswers = Record<string, SurveyAnswer>
export interface SurveyForm {
  patient: { fullName: string; phone: string; dateOfBirth: string | null; doctor: string | null }
  today: string; pages: SurveyPage[]; answers: SurveyAnswers
  /** The form they signed before: its day, and what of it this one started with. */
  previous: { date: string; answers: SurveyAnswers } | null
}
export interface SignedSurvey { answers: SurveyAnswers; detailsNote: string | null; signer: 'Patient' | 'Guardian'; signerName: string | null; signature: string }

export const publicApi = {
  services: () => request<{ services: Service[] }>('/services'),
  submit: (body: NewRequest) => request<{ reference: string; status: RequestStatus }>('/booking-requests', { method: 'POST', body: JSON.stringify(body) }),
  status: (reference: string) => request<{ reference: string; status: RequestStatus }>(`/booking-requests/${encodeURIComponent(reference)}`),
  survey: (code: string) => request<SurveyForm>(`/health-surveys/${encodeURIComponent(code)}`),
  saveSurvey: (code: string, answers: SurveyAnswers) => request<{ answered: number; total: number }>(`/health-surveys/${encodeURIComponent(code)}/answers`, { method: 'POST', body: JSON.stringify({ answers }) }),
  signSurvey: (code: string, body: SignedSurvey) => request<{ signed: true }>(`/health-surveys/${encodeURIComponent(code)}/sign`, { method: 'POST', body: JSON.stringify(body) }),
  mockPatients: () => request<{ patients: MockPatient[] }>('/mock-patients'),
}

function patientRequest<T>(path: string): Promise<T> {
  const id = getActingPatientId()
  return request<T>(path, { headers: id === null ? {} : { 'X-Acting-User': id } }, '/api/patient')
}

/** Ownership is resolved by the API from this header; callers supply no patient or plan id. */
export const patientApi = {
  me: () => patientRequest<{ id: string; name: string }>('/me'),
  plans: () => patientRequest<{ plans: TreatmentPlan[] }>('/plans'),
}

export const formatVnd = (n: number): string => `${n.toLocaleString('vi-VN')} ₫`
