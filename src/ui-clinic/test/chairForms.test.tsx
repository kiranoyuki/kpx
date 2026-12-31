/** Adding, renaming and removing a chair, in the list of chairs on "Hôm nay". */

import { App as AntApp } from 'antd'
import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { queryClient } from '../src/app/queryClient'
import { ChairsToday } from '../src/features/today/ChairsToday'
import type { Today } from '../src/shared/desk/api'
import { setViewRole } from '../src/shared/role/viewRole'

const day = { today: '2099-01-05', now: '10:20', visits: [{ lane: 'InChair', chair: 'Ghế 1', patient: 'Nguyễn Thị Lan Anh' }], upcoming: [], requests: [] } as unknown as Today
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

let chairs: Array<{ id: string; code: string; status: string }>
let sent: Array<[string, string, unknown]>
beforeEach(() => {
  queryClient.clear()
  chairs = [{ id: 'c1', code: 'Ghế 1', status: 'Available' }, { id: 'c2', code: 'Ghế 2', status: 'Available' }, { id: 'c9', code: 'Ghế 9', status: 'Retired' }]
  sent = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const path = String(url).replace('/api/clinic', '')
    if (path.startsWith('/desk/calendar')) return answer({ today: day.today, now: day.now, date: day.today, week: [], roster: [], chairs, appointments: [] })
    if (path.endsWith('/bookings')) return answer({ today: 1, later: 4 })
    if (!path.startsWith('/chairs')) return answer({ orders: [] })
    const body = init.body === undefined ? undefined : JSON.parse(String(init.body)) as { name: string }
    sent.push([init.method ?? 'GET', path, body])
    if (body?.name === 'Ghế 1') return answer({ error: { code: 'CHAIR_NAME_TAKEN', message: 'there is already a chair with this name', field: 'name' } }, 409)
    if (init.method === 'DELETE') { chairs = chairs.filter((c) => c.id !== 'c2'); return answer({ id: 'c2', moved: 5 }) }
    if (path === '/chairs') { chairs = [...chairs, { id: 'c3', code: body?.name ?? '', status: 'Available' }]; return answer({ id: 'c3' }, 201) }
    chairs = chairs.map((c) => (path.endsWith(c.id) ? { ...c, code: body?.name ?? '' } : c))
    return answer({ id: 'c2' })
  }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); setViewRole('Manager') })

const show = () => render(<QueryClientProvider client={queryClient}><AntApp><MemoryRouter><ChairsToday day={day} /></MemoryRouter></AntApp></QueryClientProvider>)
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const box = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Name of the chair' })
const type = (name: string) => { fireEvent.change(box(), { target: { value: name } }); fireEvent.submit(box()) }
const opened = async (chair: string) => fireEvent.click(await screen.findByTitle(`Rename or remove ${chair}`))

describe('a chair on Hôm nay', () => {
  it('is typed in under the last one, and the box stays for the next', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Add a chair' }))
    expect(box()).toHaveFocus()
    type('  ')
    expect(screen.getByRole('alert')).toHaveTextContent('This cannot be blank.')
    type('Ghế 1')
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('There is already a chair with this name.'))
    expect(box()).toHaveValue('Ghế 1')
    type('Ghế 3')
    await waitFor(() => expect(box()).toHaveValue(''))
    expect(box()).toHaveFocus()
    expect(screen.getByTitle('Rename or remove Ghế 3').closest('li')).toHaveClass('k-chairnew')
    expect(sent).toEqual([['POST', '/chairs', { name: 'Ghế 1' }], ['POST', '/chairs', { name: 'Ghế 3' }]])

    fireEvent.keyDown(box(), { key: 'Escape' })
    expect(screen.getByRole('button', { name: 'Add a chair' })).toHaveFocus()
  })

  it('pressing elsewhere closes the box, unless something is typed in it', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Add a chair' }))
    fireEvent.change(box(), { target: { value: 'Gh' } })
    fireEvent.click(document.body)
    expect(box()).toHaveValue('Gh')
    fireEvent.change(box(), { target: { value: '' } })
    fireEvent.click(document.body)
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('is renamed in its own row, and the keyboard comes back to it', async () => {
    show()
    await opened('Ghế 2')
    expect(box()).toHaveValue('Ghế 2')
    type('Phòng VIP')
    const name = await screen.findByTitle('Rename or remove Phòng VIP')
    expect(name).toHaveFocus()
    expect(name.closest('li')).toHaveClass('k-chairnew')
    expect(sent).toEqual([['POST', '/chairs/c2', { name: 'Phòng VIP' }]])
  })

  it('cannot go while somebody is in it; otherwise it says what happens to its bookings first', async () => {
    show()
    await opened('Ghế 1')
    expect(screen.getByText('Nguyễn Thị Lan Anh is in the chair, so it cannot be removed yet.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove chair' })).toBeDisabled()
    press('Close')

    await opened('Ghế 2')
    press('Remove chair')
    const ask = await screen.findByRole('group', { name: 'Remove Ghế 2?' })
    expect(ask).toHaveTextContent('Appointments: 5 (1 today, 4 on other days). They keep their day and time and move to “No chair yet”.')
    expect(sent).toEqual([])
    fireEvent.click(within(ask).getByRole('button', { name: 'Remove chair' }))
    await waitFor(() => expect(screen.queryByText('Ghế 2')).toBeNull())
    expect(sent).toEqual([['DELETE', '/chairs/c2', undefined]])
  })

  it('that was removed today is only shown, and nobody but Quản lý can change one', async () => {
    show()
    expect(await screen.findByText('Ghế 9')).toBeInTheDocument()
    expect(screen.getByText('Removed')).toBeInTheDocument()
    expect(screen.queryByTitle('Rename or remove Ghế 9')).toBeNull()
    cleanup()
    setViewRole('Receptionist')
    show()
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(screen.queryByRole('button', { name: 'Add a chair' })).toBeNull()
  })
})
