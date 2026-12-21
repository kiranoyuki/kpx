import { afterEach, describe, expect, it, vi } from 'vitest'

import { signInPatient, signOutPatient } from '../src/actingPatient'
import { patientApi, publicApi } from '../src/api'

function stubFetch(body: unknown = {}) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function sent(call: unknown[] | undefined) {
  return { url: String(call?.[0]), headers: new Headers((call?.[1] as RequestInit | undefined)?.headers) }
}

afterEach(() => {
  signOutPatient()
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe('patient portal API boundaries', () => {
  it('never sends the acting patient on public requests', async () => {
    const fetchMock = stubFetch({ patients: [], services: [] })
    signInPatient('patient-a')

    await publicApi.mockPatients()
    await publicApi.services()

    for (const call of fetchMock.mock.calls) {
      expect(sent(call).url.startsWith('/api/public/')).toBe(true)
      expect(sent(call).headers.has('X-Acting-User')).toBe(false)
    }
  })

  it('uses the selected patient for me and plans, without an ownership input', async () => {
    const fetchMock = stubFetch({ id: 'patient-a', name: 'Alice', plans: [] })
    signInPatient('patient-a')

    await patientApi.me()
    await patientApi.plans()

    expect(sent(fetchMock.mock.calls[0]).url).toBe('/api/patient/me')
    expect(sent(fetchMock.mock.calls[1]).url).toBe('/api/patient/plans')
    for (const call of fetchMock.mock.calls) expect(sent(call).headers.get('X-Acting-User')).toBe('patient-a')
  })

  it('changes ownership when the signed-in patient changes', async () => {
    const fetchMock = stubFetch({ plans: [] })
    signInPatient('patient-a')
    await patientApi.plans()
    signInPatient('patient-b')
    await patientApi.plans()

    expect(sent(fetchMock.mock.calls[0]).headers.get('X-Acting-User')).toBe('patient-a')
    expect(sent(fetchMock.mock.calls[1]).headers.get('X-Acting-User')).toBe('patient-b')
  })
})
