import { App as AntApp } from 'antd'
import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { queryClient } from '../src/app/queryClient'
import { EntryDialogs } from '../src/shared/desk/EntryDialog'
import { ChairsToday } from '../src/features/today/ChairsToday'
import type { Today } from '../src/shared/desk/api'
import { setViewRole } from '../src/shared/role/viewRole'

const visit = (id: string, patient: string, time: string, chairId: string | null, status = 'Scheduled') => ({
  id, patient, time, chairId, status, personId: id, date: '2099-01-05', scheduledAt: `2099-01-05 ${time}:00`, durationMinutes: 60, chair: chairId, doctor: 'Trần Văn Minh', doctorId: 'd1', service: null, serviceVi: null, notes: 'Đau răng', planId: null, arrived: false,
})
const CHAIRS = [{ id: 'c1', code: 'Ghế 1', status: 'Available' }, { id: 'c2', code: 'Ghế 2', status: 'Maintenance' }]
const day = { today: '2099-01-05', now: '10:20', visits: [{ lane: 'InChair', chair: 'Ghế 1', patient: 'Nguyễn Thị Lan Anh' }], upcoming: [], requests: [] } as unknown as Today

let appointments: unknown[] | null = []
const show = () => render(<QueryClientProvider client={queryClient}><AntApp><MemoryRouter><EntryDialogs><ChairsToday day={day} /></EntryDialogs></MemoryRouter></AntApp></QueryClientProvider>)

beforeEach(() => {
  queryClient.clear()
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (!String(url).includes('/desk/calendar')) return new Response(JSON.stringify({ orders: [] }), { headers: { 'content-type': 'application/json' } })
    if (appointments === null) return new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'none' } }), { status: 404, headers: { 'content-type': 'application/json' } })
    return new Response(JSON.stringify({ today: day.today, now: day.now, date: day.today, week: [], roster: [], chairs: CHAIRS, appointments }), { headers: { 'content-type': 'application/json' } })
  }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); setViewRole('Manager') })

describe('the chairs on Hôm nay', () => {
  it('shows each visit on its chair, who sits there now, and what has no chair yet', async () => {
    appointments = [visit('a', 'Bùi Thanh Hà', '10:30', 'c1'), { ...visit('b', 'Vũ Minh Khang', '17:30', null), durationMinutes: 30 }]
    show()
    const rows = await screen.findAllByTestId('chair-today')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent('Ghế 1Nguyễn Thị Lan AnhThanh Hà')
    expect(rows[1]).toHaveTextContent('Ghế 2Out of use')
    expect(rows[2]).toHaveTextContent('No chair yetKhang')
    // 10:30 is a quarter of the way from 08:00 to 18:00.
    expect(within(rows[0] as HTMLElement).getByRole('button', { name: /Đau răng/ })).toHaveStyle({ left: '25%' })

    fireEvent.click(screen.getByRole('button', { name: '10:30 Bùi Thanh Hà, Đau răng' }))
    expect(await screen.findByRole('dialog')).toHaveTextContent('10:30–11:30')
  })

  it.each([['on a day without bookings, for Lễ tân', []], ['when the calendar does not answer', null]])('is not there %s', async (_, booked) => {
    if (booked !== null) setViewRole('Receptionist')
    appointments = booked
    show()
    await vi.waitFor(() => expect(queryClient.getQueryCache().getAll().some((q) => q.state.fetchStatus === 'idle' && q.state.status !== 'pending' && JSON.stringify(q.queryKey).includes('/desk/calendar'))).toBe(true), { timeout: 5000 })
    expect(screen.queryByText('The chairs today')).toBeNull()
  })
})
