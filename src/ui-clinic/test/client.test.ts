import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError, apiFetch, getHealth } from '../src/shared/api/client'
import { getActingUser } from '../src/shared/api/actingUser'
import { setLanguage } from '../src/shared/i18n/language'

function stubFetch(body: unknown, status = 200): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('apiFetch', () => {
  it('returns the parsed body on success', async () => {
    stubFetch({ status: 'ok', foreignKeys: true, journalMode: 'wal' })

    await expect(getHealth()).resolves.toEqual({
      status: 'ok',
      foreignKeys: true,
      journalMode: 'wal',
    })
  })

  it('signs every request in as the manager', async () => {
    const fetchMock = stubFetch({ status: 'ok' })

    await getHealth()

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect(new Headers(init.headers).get('X-Acting-User')).toBe('u-mgr01')
  })

  it('asks the API for wording in the language the toggle has chosen', async () => {
    const fetchMock = stubFetch({ status: 'ok' })

    await getHealth()
    setLanguage('vi')
    await getHealth()
    setLanguage('en')

    const sent = fetchMock.mock.calls.map((call) => new Headers((call[1] as RequestInit).headers).get('Accept-Language'))
    expect(sent).toEqual(['en', 'vi'])
  })

  it('unwraps { error: { code, message, field } } into an ApiError', async () => {
    stubFetch(
      {
        error: {
          code: 'DUPLICATE_VALUE',
          message: 'that value is already in use',
          field: 'nationalId',
        },
      },
      409,
    )

    const error = await apiFetch('/api/clinic/patients', { method: 'POST' }).catch(
      (thrown: unknown) => thrown,
    )

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      code: 'DUPLICATE_VALUE',
      message: 'that value is already in use',
      field: 'nationalId',
      status: 409,
    })
  })

  it('reports an unreachable API as NETWORK_ERROR rather than a raw TypeError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed')
      }),
    )

    const error = await getHealth().catch((thrown: unknown) => thrown)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ code: 'NETWORK_ERROR' })
  })
})

describe('who is signed in', () => {
  it('is the manager, whatever an older version of the app stored', () => {
    localStorage.setItem('kpx.actingUser', 'u-rec01')

    expect(getActingUser().id).toBe('u-mgr01')
  })
})
