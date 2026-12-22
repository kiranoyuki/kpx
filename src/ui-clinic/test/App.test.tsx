import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../src/app/App'
import { queryClient } from '../src/app/queryClient'
import { setSignedOut } from '../src/shared/api/actingUser'
import { getLanguage, setLanguage } from '../src/shared/i18n/language'

const ALL_GROUPS = ['people', 'scheduling', 'visits', 'followUps', 'planning', 'clinical', 'billing', 'inventory', 'notifications', 'attendance', 'payroll', 'ledger', 'desk']
const manager = { id: 'u-mgr01', name: 'Nguyễn Thị Hương', role: 'Manager', groups: ALL_GROUPS }
const quietDay = { today: '2026-09-04', now: '10:00', collectedVnd: 1_500_000, visits: [], upcoming: [], chairs: [], pendingPlans: [], requests: [], followUps: [], lowStock: [] }

const ANSWERS: Record<string, unknown> = {
  '/api/clinic/me': manager,
  '/api/health': { status: 'ok', foreignKeys: true, journalMode: 'wal' },
  '/api/clinic/desk/today': quietDay,
  '/api/clinic/desk/badges': { pendingPlans: 3, pendingRequests: 0, lowStock: 2 },
  '/api/clinic/desk/people': { people: [] },
}

/** Answers each path from the table; `down` answers everything with a 500. */
function api({ down = false } = {}): void {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const known = ANSWERS[String(url).split('?')[0] ?? '']
    const status = down ? 500 : known === undefined ? 404 : 200
    const body = status === 200 ? known : { error: { code: down ? 'INTERNAL' : 'NOT_FOUND', message: 'refused' } }
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  }))
}

beforeEach(() => {
  // The provider is a module singleton, so a cached answer would leak from one
  // test into the next.
  queryClient.clear()
  window.history.pushState({}, '', '/')
})

afterEach(() => {
  vi.unstubAllGlobals()
  // The language and the sign-in are module stores, like the query client: reset
  // them too — after unmounting, or the reset re-renders a tree no test is watching.
  cleanup()
  setLanguage('en')
  setSignedOut(false)
  localStorage.clear()
})

describe('App', () => {
  it('opens on Today with the eight places the manager works in', async () => {
    api()
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Today' })).toBeInTheDocument()
    const links = screen.getByRole('navigation', { name: 'Main' }).querySelectorAll('a')
    expect([...links].map((a) => a.getAttribute('href'))).toEqual(['/', '/plans', '/patients', '/calendar', '/cashier', '/stock', '/staff', '/ledger'])
    expect(await screen.findByText(/1\.500\.000 đ collected/)).toBeInTheDocument()
  })

  it('counts what is waiting beside its place, and says nothing where nothing waits', async () => {
    api()
    render(<App />)

    expect(await screen.findByRole('link', { name: /^Treatment plans\s*3$/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Stock\s*2$/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Appointments' })).toBeInTheDocument()
  })

  it('offers no way to act as a doctor or receptionist', async () => {
    api()
    render(<App />)

    expect(await screen.findByText('Nguyễn Thị Hương')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('signs out to a choice between manager and patient, and back in', async () => {
    api()
    render(<App />)

    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    expect(screen.getByRole('heading', { name: 'Who are you coming in as?' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Patient' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clinic manager' }))
    expect(await screen.findByRole('heading', { name: 'Today' })).toBeInTheDocument()
  })

  it('says when the API is not answering, and nothing while it is', async () => {
    api()
    const { unmount } = render(<App />)
    await screen.findByRole('heading', { name: 'Today' })
    expect(screen.queryByTestId('health-status')).not.toBeInTheDocument()
    unmount()

    queryClient.clear()
    api({ down: true })
    render(<App />)
    // The query retries once, so the failure appears a moment after the first response.
    expect(await screen.findByText('API · INTERNAL', undefined, { timeout: 5_000 })).toBeInTheDocument()
  })

  it('switches the whole shell to Vietnamese and remembers the choice', async () => {
    api()
    render(<App />)
    await screen.findByRole('heading', { name: 'Today' })

    fireEvent.click(screen.getByText('Tiếng Việt'))

    expect(screen.getByRole('heading', { name: 'Hôm nay' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sổ ghi nhận' })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('vi')
    expect(localStorage.getItem('kpx.language')).toBe('vi')

    fireEvent.click(screen.getByText('English'))
    expect(screen.getByRole('link', { name: 'Record book' })).toBeInTheDocument()
    expect(getLanguage()).toBe('en')
  })
})
