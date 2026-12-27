import { App as AntApp } from 'antd'
import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { queryClient } from '../src/app/queryClient'
import { SurveyLine } from '../src/features/people/SurveyLine'
import { useSurvey } from '../src/features/people/useSurvey'
import type { VisitCard } from '../src/shared/desk/api'
import { EntryDialogs } from '../src/shared/desk/EntryDialog'

const MAI = { personId: 'u-mai', patient: 'Trần Thị Mai' }
const Offer = () => { const { offer } = useSurvey(); return <button type="button" onClick={() => offer(MAI)}>registered</button> }
const show = (survey: VisitCard['survey']) =>
  render(<AntApp><QueryClientProvider client={queryClient}><EntryDialogs><SurveyLine visit={{ ...MAI, survey } as VisitCard} /><Offer /></EntryDialogs></QueryClientProvider></AntApp>)

const fetched = vi.fn(async (url: string) => new Response(JSON.stringify(url.endsWith('/health-survey') ? { code: 'abc-123' } : { people: [] }), { status: 200, headers: { 'content-type': 'application/json' } }))
beforeEach(() => { queryClient.clear(); fetched.mockClear(); vi.stubGlobal('fetch', fetched) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const link = () => screen.findByRole('link', { name: 'Open on this device' })

describe('the health form at the desk', () => {
  it('one press opens the form and shows the code to scan', async () => {
    show({ state: 'Missing' })
    expect(screen.getByText('Health form not filled in')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Health form' }))
    expect(await link()).toHaveAttribute('href', 'http://localhost:5174/welcome/abc-123')
    expect(fetched).toHaveBeenCalledWith('/api/clinic/patients/u-mai/health-survey', expect.anything())
  })

  it('is offered after registering, and made only when they say yes', async () => {
    show(null)
    fireEvent.click(screen.getByText('registered'))
    expect(await screen.findByText(/Ask Trần Thị Mai to fill in the health form now/)).toBeInTheDocument()
    expect(fetched).not.toHaveBeenCalledWith(expect.stringContaining('health-survey'), expect.anything())
    fireEvent.click(screen.getByRole('button', { name: 'Health form' }))
    expect(await link()).toBeInTheDocument()
  })

  it('says how far they are, when they signed, and what they say is wrong', () => {
    show({ state: 'Open', answered: 12, total: 44 })
    expect(screen.getByText('Filling in the health form, 12 of 44')).toBeInTheDocument()
    cleanup()
    show({ state: 'Signed', time: '10:24', note: 'Sai ngày sinh' })
    expect(screen.getByText('Health form signed at 10:24')).toBeInTheDocument()
    expect(screen.getByText('The patient says this is wrong: Sai ngày sinh')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /form/ })).toBeNull()
  })
})
