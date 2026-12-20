/**
 * The patient app's one way to the API (slice S17): its own small wrapper, no
 * sign-in, the chosen language sent so refusals come back worded in it. The
 * error shape is the API's one shape; `code` is the contract.
 */

import { savedLang } from './i18n'

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly field?: string) {
    super(message)
  }
}

/** The API could not be reached at all — shown as "call us", not a blank page. */
export class Unreachable extends Error {}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api/public${path}`, {
      ...init,
      headers: { 'Accept-Language': savedLang(), ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    })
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

export const publicApi = {
  services: () => request<{ services: Service[] }>('/services'),
  submit: (body: NewRequest) => request<{ reference: string; status: RequestStatus }>('/booking-requests', { method: 'POST', body: JSON.stringify(body) }),
  status: (reference: string) => request<{ reference: string; status: RequestStatus }>(`/booking-requests/${encodeURIComponent(reference)}`),
}

export const formatVnd = (n: number): string => `${n.toLocaleString('vi-VN')} ₫`
