import { App as AntApp } from 'antd'
import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FindAnything } from '../src/app/FindAnything'
import { queryClient } from '../src/app/queryClient'
import { setViewRole } from '../src/shared/role/viewRole'

const patient = (id: string, fullName: string, phone: string, here: object | null = null) => ({ id, fullName, phone, owedVnd: 0, next: null, here })
const PATIENTS = [patient('a', 'Nguyễn Thị Lan Anh', '0912000201', { lane: 'InChair', place: 2 }), patient('b', 'Đặng Văn Đức', '0912000777')]

function Where() {
  return <output>{useLocation().pathname}</output>
}
const show = () => render(<QueryClientProvider client={queryClient}><AntApp><MemoryRouter initialEntries={['/labo']}><FindAnything /><Where /></MemoryRouter></AntApp></QueryClientProvider>)
const ctrlK = () => fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true })
const box = () => screen.findByRole('combobox', { name: 'Find a patient or a page' })
const lines = () => screen.queryAllByRole('option').map((x) => x.textContent)

beforeEach(() => {
  queryClient.clear()
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ patients: PATIENTS }), { headers: { 'content-type': 'application/json' } })))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); setViewRole('Manager') })

describe('the search from any page', () => {
  it('opens on Ctrl K with who is here, and finds a patient by name without accents or by number', async () => {
    show()
    ctrlK()
    const input = await box()
    expect(await screen.findByRole('option', { name: /Lan Anh/ })).toHaveAttribute('aria-selected', 'true')
    expect(lines()).not.toContainEqual(expect.stringContaining('Đặng Văn Đức'))

    fireEvent.change(input, { target: { value: 'duc' } })
    expect(lines()).toEqual(['Đặng Văn Đức0912 000 777'])
    fireEvent.change(input, { target: { value: '000 201' } })
    expect(lines()[0]).toContain('Lan Anh')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByText('/patients/a')).toBeInTheDocument()
  })

  it('goes to a page, chosen with the arrows; only to pages the role sees', async () => {
    setViewRole('Doctor')
    show()
    ctrlK()
    const input = await box()
    fireEvent.change(input, { target: { value: 'a' } })
    expect(lines()).toEqual(expect.arrayContaining(['Patients', 'Appointments', 'Lab']))
    expect(lines()).not.toContain('Cashier')
    fireEvent.change(input, { target: { value: 'p' } })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByText('/calendar')).toBeInTheDocument()
  })

  it('says so when nothing is found', async () => {
    show()
    ctrlK()
    fireEvent.change(await box(), { target: { value: 'zzz' } })
    expect(await screen.findByText('Nothing found.')).toBeInTheDocument()
  })
})
