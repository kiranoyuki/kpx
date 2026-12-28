/**
 * The one place the clinic app talks to the API.
 *
 * The API has exactly one error shape (`shared/errors/handler.ts`):
 *
 * ```json
 * { "error": { "code": "…", "message": "…", "field": "…" } }
 * ```
 *
 * So the wrapper unwraps it into an `ApiError` and every caller handles a real
 * object rather than poking at `response.json()` and guessing. `code` is the
 * contract (`conventions.md` §8); `message` is presentation and may be
 * rephrased, so UI that must branch does it on the code.
 *
 * The mock acting-user header is attached here and nowhere else: one request
 * path means one place to remove it when real auth arrives.
 *
 * So is `Accept-Language`: the API words its refusals in the language the
 * toggle has chosen, while the code stays the same in both.
 */

import { getLanguage } from '../i18n/language'
import { defineMessages, translate } from '../i18n/messages'
import { actingUserHeaders } from './actingUser'

const t = translate(
  defineMessages({
    en: { unreachable: 'the API could not be reached' },
    vi: { unreachable: 'không kết nối được tới API' },
  }),
)

export interface HealthResponse {
  status: string
  foreignKeys: boolean
  journalMode: string
}

export class ApiError extends Error {
  readonly code: string
  readonly status: number | undefined
  readonly field: string | undefined

  constructor(
    code: string,
    message: string,
    status?: number,
    field?: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.field = field
  }
}

interface ErrorEnvelope {
  error?: {
    code?: string
    message?: string
    field?: string
  }
}

/**
 * `apiFetch('/api/health')` → typed body, or an `ApiError`.
 *
 * A network failure is an `ApiError` too, under `NETWORK_ERROR`, so the UI has
 * one failure type to render. The original cause stays attached for the
 * console; it is never rendered as a stack.
 */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  const response = await request(path, { ...init, headers })
  return (await response.json().catch(() => undefined)) as T
}

/** A file, such as a patient's picture. An address in `<img src>` would not say who asks for it. */
export const apiFile = async (path: string): Promise<Blob> => (await request(path)).blob()

/** The answer, or the refusal thrown. */
async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set('Accept-Language', getLanguage())
  for (const [name, value] of Object.entries(actingUserHeaders())) {
    if (!headers.has(name)) headers.set(name, value)
  }

  let response: Response
  try {
    response = await fetch(path, { ...init, headers })
  } catch (cause) {
    throw new ApiError('NETWORK_ERROR', t('unreachable'), undefined, undefined, {
      cause,
    })
  }
  if (response.ok) return response

  const error = ((await response.json().catch(() => undefined)) as ErrorEnvelope | undefined)?.error
  throw new ApiError(
    error?.code ?? `HTTP_${String(response.status)}`,
    error?.message ?? response.statusText,
    response.status,
    error?.field,
  )
}

/** `apiFetch(path, jsonBody({ … }))` — a JSON POST. */
export function jsonBody(body: unknown): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
}

export function getHealth(): Promise<HealthResponse> {
  return apiFetch<HealthResponse>('/api/health')
}
