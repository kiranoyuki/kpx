import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../src/app/App'
import { queryClient } from '../src/app/queryClient'
import { setSignedOut } from '../src/shared/api/actingUser'
import { getLanguage, setLanguage } from '../src/shared/i18n/language'
import { setViewRole } from '../src/shared/role/viewRole'

const ALL_GROUPS = ['people', 'scheduling', 'visits', 'followUps', 'planning', 'services', 'lab', 'clinical', 'billing', 'inventory', 'notifications', 'attendance', 'payroll', 'ledger', 'desk']
const manager = { id: 'u-mgr01', name: 'Nguyễn Thị Hương', role: 'Manager', groups: ALL_GROUPS }
const quietDay = { today: '2026-09-04', now: '10:00', collectedVnd: 1_500_000, visits: [], upcoming: [], chairs: [], requests: [], followUps: [], lowStock: [] }

const ANSWERS: Record<string, unknown> = {
  '/api/clinic/me': manager,
  '/api/health': { status: 'ok', foreignKeys: true, journalMode: 'wal' },
  '/api/clinic/desk/today': quietDay,
  '/api/clinic/desk/badges': { pendingRequests: 3, lowStock: 2 },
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
  setViewRole('Manager')
  localStorage.clear()
})

describe('App', () => {
  it('opens on Today with the eleven places the manager works in', async () => {
    api()
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Today' })).toBeInTheDocument()
    const links = screen.getByRole('navigation', { name: 'Main' }).querySelectorAll('a')
    expect([...links].map((a) => a.getAttribute('href'))).toEqual(['/', '/plans', '/patients', '/calendar', '/labo', '/cashier', '/stock', '/prices', '/staff', '/ledger', '/questions'])
    expect(await screen.findByText(/1\.500\.000 đ collected/)).toBeInTheDocument()
  })

  it('counts what is waiting beside its place, and says nothing where nothing waits', async () => {
    api()
    render(<App />)

    expect(await screen.findByRole('link', { name: /^Appointments\s*3$/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Stock\s*2$/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Treatment plans' })).toBeInTheDocument()
  })

  const places = () => [...screen.getByRole('navigation', { name: 'Main' }).querySelectorAll('a')].map((a) => a.getAttribute('href'))
  const pick = async (role: string) => {
    fireEvent.mouseDown(await screen.findByRole('combobox', { name: 'Viewing as' }))
    fireEvent.click(await screen.findByTitle(role))
  }

  it('shows the receptionist two places, and every request is still the manager’s', async () => {
    api()
    render(<App />)
    await pick('Receptionist')

    expect(places()).toEqual(['/', '/calendar', '/labo'])
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
    expect(screen.queryByTestId('inbox-badge')).not.toBeInTheDocument()
    expect(sessionStorage.getItem('kpx.viewRole')).toBe('Receptionist')
    for (const [, init] of vi.mocked(fetch).mock.calls) expect(new Headers(init?.headers).get('X-Acting-User') ?? 'u-mgr01').toBe('u-mgr01')
  })

  it('takes the doctor from a hidden page to Patients, with no Treatment plans in the menu', async () => {
    api()
    render(<App />)
    await screen.findByRole('heading', { name: 'Today' })
    await pick('Doctor')

    expect(places()).toEqual(['/patients', '/calendar', '/labo', '/ledger', '/questions'])
    expect(window.location.pathname).toBe('/patients')
  })

  it('signs out to a choice of role or the patient site, and back in', async () => {
    api()
    render(<App />)

    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    expect(screen.getByRole('heading', { name: 'Who are you coming in as?' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'I am a patient' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Role' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Enter the clinic' }))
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
