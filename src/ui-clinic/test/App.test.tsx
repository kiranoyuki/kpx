import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../src/app/App'
import { queryClient } from '../src/app/queryClient'
import { getLanguage, setLanguage } from '../src/shared/i18n/language'

const healthy = { status: 'ok', foreignKeys: true, journalMode: 'wal' }
const ALL_GROUPS = ['people', 'scheduling', 'visits', 'followUps', 'planning', 'clinical', 'billing', 'inventory', 'notifications']
const manager = { id: 'u-mgr01', name: 'Nguyễn Thị Hương', role: 'Manager', groups: ALL_GROUPS }

/** `body` answers every call but `GET /api/clinic/me`, which answers `me` (slice S14). */
function respondWith(body: unknown, status = 200, me: unknown = manager): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const isMe = String(url).endsWith('/api/clinic/me')
      return new Response(JSON.stringify(isMe ? me : body), {
        status: isMe ? 200 : status,
        headers: { 'content-type': 'application/json' },
      })
    }),
  )
}

beforeEach(() => {
  // The provider is a module singleton, so a cached answer would leak from one
  // test into the next.
  queryClient.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
  // The language is a module store, like the query client: reset it too —
  // after unmounting, or the reset re-renders a tree no test is watching.
  cleanup()
  setLanguage('en')
  localStorage.clear()
})

describe('App', () => {
  it('renders the nav and the default route', async () => {
    respondWith(healthy)
    render(<App />)

    expect(screen.getByRole('menuitem', { name: 'Overview' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Health' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Overview' })).toBeInTheDocument()
    expect(await screen.findByText('API healthy')).toBeInTheDocument()
  })

  it('draws the nav from what /me says the role reaches', async () => {
    respondWith(healthy, 200, { ...manager, id: 'u-acc01', role: 'Accountant', groups: ['people', 'followUps', 'billing'] })
    render(<App />)

    expect(await screen.findByRole('menuitem', { name: 'Billing' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Follow-ups' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Appointments' })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Chairs' })).not.toBeInTheDocument()
  })

  it('turns the health widget green from GET /api/health', async () => {
    respondWith(healthy)
    render(<App />)

    expect(await screen.findByText('API healthy')).toBeInTheDocument()
    expect(screen.getByTestId('health-status')).toHaveAttribute('data-state', 'ok')
  })

  it('shows the error code, not a blank screen, when the API refuses', async () => {
    respondWith(
      { error: { code: 'INTERNAL', message: 'internal server error' } },
      500,
    )
    render(<App />)

    // The query retries once, so the failure appears a moment after the first
    // response.
    expect(
      await screen.findByText('API · INTERNAL', undefined, { timeout: 5_000 }),
    ).toBeInTheDocument()
    expect(screen.getByTestId('health-status')).toHaveAttribute('data-state', 'error')
  })

  it('switches the whole shell to Vietnamese and remembers the choice', async () => {
    respondWith(healthy)
    render(<App />)
    expect(await screen.findByText('API healthy')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Tiếng Việt'))

    expect(screen.getByRole('menuitem', { name: 'Tổng quan' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Lịch hẹn' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Tổng quan' })).toBeInTheDocument()
    expect(screen.getByText('Khu làm việc phòng khám')).toBeInTheDocument()
    expect(screen.getByText('API hoạt động tốt')).toBeInTheDocument()
    expect(screen.getByText('đăng nhập giả lập')).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('vi')
    expect(localStorage.getItem('kpx.language')).toBe('vi')

    fireEvent.click(screen.getByText('English'))
    expect(screen.getByRole('menuitem', { name: 'Overview' })).toBeInTheDocument()
    expect(getLanguage()).toBe('en')
  })

  it('keeps an error code verbatim in Vietnamese', async () => {
    setLanguage('vi')
    respondWith({ error: { code: 'INTERNAL', message: 'internal server error' } }, 500)
    render(<App />)

    expect(
      await screen.findByText('API · INTERNAL', undefined, { timeout: 5_000 }),
    ).toBeInTheDocument()
  })
})
