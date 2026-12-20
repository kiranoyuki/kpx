import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { App } from '../src/App'

/** Answers by URL, the way the API would. */
function respond(routes: Record<string, [number, unknown]>) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const hit = Object.entries(routes).find(([path]) => String(url).endsWith(path))
    if (hit === undefined) throw new TypeError('Failed to fetch')
    return new Response(JSON.stringify(hit[1][1]), { status: hit[1][0], headers: { 'Content-Type': 'application/json' } })
  }))
}

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  window.history.pushState({}, '', '/')
})

const check = async (reference: string) => {
  window.history.pushState({}, '', '/check')
  render(<App />)
  fireEvent.change(await screen.findByLabelText(/Mã yêu cầu|Reference/), { target: { value: reference } })
  fireEvent.click(screen.getByRole('button', { name: /Kiểm tra|Check/ }))
}

describe('the patient app', () => {
  it('opens in Vietnamese, with the way to ask for an appointment up front', async () => {
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Nha khoa gần bạn, lịch hẹn theo ý bạn' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gửi yêu cầu đặt lịch' })).toBeInTheDocument()
  })

  it('a reference tells the status, and only the status', async () => {
    respond({ '/booking-requests/B3N8-RT5W': [200, { reference: 'B3N8-RT5W', status: 'Booked' }] })
    await check('B3N8-RT5W')
    expect(await screen.findByTestId('request-status')).toHaveTextContent('Đã đặt lịch')
  })

  it('a wrong reference shows the clinic\'s answer, in the chosen language', async () => {
    localStorage.setItem('kpx.patient.language', 'en')
    respond({ '/booking-requests/ZZZZ': [404, { error: { code: 'REQUEST_REFERENCE_UNKNOWN', message: 'no request has that reference' } }] })
    await check('ZZZZ')
    expect(await screen.findByText('no request has that reference')).toBeInTheDocument()
  })

  it('with the API down, it says to call — not a blank page', async () => {
    respond({})
    await check('B3N8-RT5W')
    expect(await screen.findByText(/028 3822 1177/)).toBeInTheDocument()
  })
})
