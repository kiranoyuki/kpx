import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../src/app/App'
import { queryClient } from '../src/app/queryClient'

const healthy = { status: 'ok', foreignKeys: true, journalMode: 'wal' }

function respondWith(body: unknown, status = 200): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    })),
  )
}

beforeEach(() => {
  // The provider is a module singleton, so a cached answer would leak from one
  // test into the next.
  queryClient.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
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
})
