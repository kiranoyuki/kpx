import { App as AntApp } from 'antd'
import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { queryClient } from '../src/app/queryClient'
import type { AnswerLine, PatientSurvey } from '../src/features/people/survey'
import { SurveyLine } from '../src/features/people/SurveyLine'
import { SurveySheet } from '../src/features/people/SurveySheet'
import { useSurvey } from '../src/features/people/useSurvey'
import type { VisitCard } from '../src/shared/desk/api'
import { EntryDialogs } from '../src/shared/desk/EntryDialog'
import { setViewRole } from '../src/shared/role/viewRole'

const MAI = { personId: 'u-mai', patient: 'Trần Thị Mai' }
const Offer = () => { const { offer } = useSurvey(); return <button type="button" onClick={() => offer(MAI)}>registered</button> }
const page = (children: ReactNode) => render(<MemoryRouter><AntApp><QueryClientProvider client={queryClient}><EntryDialogs>{children}</EntryDialogs></QueryClientProvider></AntApp></MemoryRouter>)
const show = (survey: VisitCard['survey']) => page(<><SurveyLine visit={{ ...MAI, survey }} /><Offer /></>)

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
    expect(screen.getByText(/^Health form signed at 10:24/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See the form' })).toHaveAttribute('href', '/patients/u-mai')
    expect(screen.getByText('The patient says this is wrong: Sai ngày sinh')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /form/ })).toBeNull()
  })
})

const line = (number: string, short: string, more: Partial<AnswerLine>): AnswerLine =>
  ({ part: 'Medical', number, question: `${short}?`, short, said: 'Không', detail: '', noted: false, unclear: false, inPerson: false, isPrivate: false, ...more })
const SIGNED: NonNullable<PatientSurvey['signed']> = {
  id: 'hs-1', signedDate: '2026-12-27', signedTime: '10:24', signer: 'Guardian', signerName: 'Lê Văn Bình', signature: 'data:image/png;base64,AAAA', signedIn: 'vi', detailsNote: null, review: null,
  lines: [
    line('7', 'Cao huyết áp', {}), line('8', 'HIV/AIDS', { said: 'Có: từ 2019', detail: 'từ 2019', noted: true, isPrivate: true }),
    line('12', 'Dị ứng thuốc', { said: 'Có: Penicillin', detail: 'Penicillin', noted: true }), line('15', 'Dị ứng khác', { said: 'Có', noted: true, unclear: true }),
  ],
}
const sheet = (signed: PatientSurvey['signed']) => {
  queryClient.setQueryData(['clinic', '/patients/u-mai/health-survey', 'en'], { state: null, signed })
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(url.endsWith('/health-survey') ? { state: null, signed } : { people: [] }), { status: 200, headers: { 'content-type': 'application/json' } })))
  return page(<SurveySheet personId="u-mai" />)
}

describe('the signed form on the patient\'s page', () => {
  afterEach(() => setViewRole('Manager'))

  it('shows the doctor what to notice, and every answer with the signature when asked', () => {
    setViewRole('Doctor')
    sheet(SIGNED)
    expect(screen.getByText('Signed by Lê Văn Bình for the patient, 10:24 on 27/12/2026')).toBeInTheDocument()
    expect(screen.getByText('Penicillin')).toBeInTheDocument()
    expect(screen.getByText('Said nothing more')).toBeInTheDocument()
    expect(screen.getByText('từ 2019')).toBeInTheDocument()
    expect(screen.queryByText('Cao huyết áp')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'See all 44 answers and the signature' }))
    expect(screen.getByText('Cao huyết áp?')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Signature' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gone through with the patient' })).toBeInTheDocument()
  })

  it('reception is told there are answers it does not see, and never what they are', () => {
    setViewRole('Receptionist')
    const { container } = sheet(SIGNED)
    fireEvent.click(screen.getByRole('button', { name: 'See all 44 answers and the signature' }))
    expect(container).not.toHaveTextContent('từ 2019')
    expect(screen.queryByText('HIV/AIDS')).toBeNull()
    expect(screen.getByText('Questions 8, 16 and 17 are for the doctor and the manager only.')).toBeInTheDocument()
    expect(screen.getByText('For the doctor and the manager')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Gone through with the patient' })).toBeNull()
  })

  it('says when it was signed in English', () => {
    sheet({ ...SIGNED, signer: 'Patient', signerName: null, signedIn: 'en' })
    expect(screen.getByText('Signed by the patient (in English), 10:24 on 27/12/2026')).toBeInTheDocument()
  })

  it('is folded once the doctor has gone through it, and is not there without a signed form', () => {
    sheet({ ...SIGNED, review: { by: 'Trần Văn Minh', date: '2026-12-27', time: '10:31' } })
    expect(screen.getByText('Trần Văn Minh went through it with the patient, 10:31 on 27/12/2026')).toBeInTheDocument()
    expect(screen.queryByText('Penicillin')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'See the form' }))
    expect(screen.getByText('Penicillin')).toBeInTheDocument()
    cleanup()
    queryClient.clear()
    sheet(null)
    expect(screen.queryByTestId('survey')).toBeNull()
  })
})
