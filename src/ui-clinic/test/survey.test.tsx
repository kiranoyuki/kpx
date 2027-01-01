import { App as AntApp } from 'antd'
import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { queryClient } from '../src/app/queryClient'
import { HealthTab } from '../src/features/people/HealthTab'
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
    // Filled in again, most answers are there from the start, so a count says nothing.
    show({ state: 'Open', answered: 41, total: 44, again: true })
    expect(screen.getByText('Filling in the health form again')).toBeInTheDocument()
    cleanup()
    show({ state: 'Signed', time: '10:24', note: 'Sai ngày sinh' })
    expect(screen.getByText(/^Health form signed at 10:24/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See the form' })).toHaveAttribute('href', '/patients/u-mai')
    expect(screen.getByText('The patient says this is wrong: Sai ngày sinh')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /form/ })).toBeNull()
  })
})

const line = (number: string, short: string, more: Partial<AnswerLine>): AnswerLine =>
  ({ id: `m${number}`, part: 'Medical', number, question: `${short}?`, short, said: 'Không', detail: '', noted: false, unclear: false, inPerson: false, isPrivate: false, ...more })
const SIGNED: NonNullable<PatientSurvey['signed']> = {
  id: 'hs-1', signedDate: '2026-12-27', signedTime: '10:24', signer: 'Guardian', signerName: 'Lê Văn Bình', signature: 'data:image/png;base64,AAAA', signedIn: 'vi', detailsNote: null, review: null, questions: 44, before: null,
  lines: [
    line('7', 'Cao huyết áp', {}), line('8', 'HIV/AIDS', { said: 'Có: từ 2019', detail: 'từ 2019', noted: true, isPrivate: true }),
    line('12', 'Dị ứng thuốc', { said: 'Có: Penicillin', detail: 'Penicillin', noted: true }), line('15', 'Dị ứng khác', { said: 'Có', noted: true, unclear: true }),
    line('16', 'Tâm thần', { isPrivate: true }), line('17', 'Nghiện', { isPrivate: true }),
  ],
}
/** What the API answers, by the end of the address; a POST to the patient's form opens one. */
const answers = (survey: PatientSurvey, more: Record<string, unknown> = {}) => {
  queryClient.setQueryData(['clinic', '/patients/u-mai/health-survey', 'en'], survey)
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const body = Object.entries({ ...more, '/health-survey': init?.method === 'POST' ? { code: 'abc-123' } : survey }).find(([end]) => url.endsWith(end))?.[1] ?? { people: [] }
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
  }))
}
const sheet = (signed: PatientSurvey['signed'], state: PatientSurvey['state'] = null) => {
  answers({ state, signed, forms: [] })
  return page(<SurveySheet personId="u-mai" patient="Trần Thị Mai" />)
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
    expect(screen.getAllByText('For the doctor and the manager')).toHaveLength(3)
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

describe('a form filled in again', () => {
  afterEach(() => setViewRole('Manager'))
  const AGAIN: typeof SIGNED = {
    ...SIGNED, id: 'hs-2', signedDate: '2027-03-10',
    before: { date: '2026-12-27', changes: [
      { part: 'Medical', number: '3', short: 'Đang dùng thuốc', was: 'Có: Amlodipine 5mg', now: 'Có: Losartan 50mg', isPrivate: false },
      { part: 'Medical', number: '8', short: 'HIV/AIDS', was: 'Không', now: 'Có', isPrivate: true },
      { part: 'Medical', number: '22', short: 'Loãng xương', was: null, now: 'Có', isPrivate: false },
      { part: 'Dental', number: '23', short: 'Muốn thay đổi', was: 'Răng trắng hơn', now: '', isPrivate: false },
    ] },
  }
  const changes = () => screen.getByRole('region', { name: /Different from last time/ })

  it('says first what is different from last time', () => {
    sheet(AGAIN)
    expect(screen.getByRole('heading', { name: 'Different from last time (27/12/2026): 4' })).toBeInTheDocument()
    const rows = [...changes().querySelectorAll('li')].map((li) => li.textContent)
    expect(rows).toEqual(['Đang dùng thuốcCó: Amlodipine 5mg → Có: Losartan 50mg', 'HIV/AIDSKhông → Có', 'Loãng xươngNew question → Có', 'Muốn thay đổiRăng trắng hơn → Left empty'])
  })

  it('reception does not see that a private answer changed', () => {
    setViewRole('Receptionist')
    sheet(AGAIN)
    expect(screen.getByRole('heading', { name: 'Different from last time (27/12/2026): 3' })).toBeInTheDocument()
    expect(changes()).not.toHaveTextContent('HIV/AIDS')
  })

  it('says so when nothing is different', () => {
    sheet({ ...AGAIN, before: { date: '2026-12-27', changes: [] } })
    expect(changes()).toHaveTextContent('Nothing has changed.')
  })

  it('is asked for from the signed form, which counts until the new one is signed', async () => {
    sheet(SIGNED)
    fireEvent.click(screen.getByRole('button', { name: 'Fill in again' }))
    expect(await link()).toHaveAttribute('href', 'http://localhost:5174/welcome/abc-123')
    expect(screen.getByText('The form of 27/12/2026 still counts until the new one is signed.')).toBeInTheDocument()
    expect(screen.getByText('Fill in again: Trần Thị Mai')).toBeInTheDocument()
  })

  it('while they fill it in, the code can be shown again', () => {
    sheet(SIGNED, { state: 'Open', answered: 41, total: 44, again: true })
    expect(screen.getByText('Filling in the health form again')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show the form again' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fill in again' })).toBeNull()
  })

  it('has no private line when the list asks nothing private', () => {
    setViewRole('Receptionist')
    sheet({ ...SIGNED, lines: SIGNED.lines.filter((l) => !l.isPrivate) })
    expect(screen.queryByText(/for the doctor and the manager only/)).toBeNull()
  })
})

describe('the tab for the medical history', () => {
  const PATIENT = { id: 'u-mai', fullName: 'Trần Thị Mai', phone: '0912 000 333', allergies: 'Penicillin', medications: null, conditions: null }
  const FORMS = [{ id: 'hs-2', date: '2027-03-10', time: '09:00', signer: 'Patient' as const, signerName: null }, { id: 'hs-1', date: '2026-12-27', time: '10:24', signer: 'Guardian' as const, signerName: 'Lê Văn Bình' }]
  const tab = (survey: PatientSurvey) => { answers(survey, { '/desk/patients/u-mai': PATIENT, '/health-surveys/hs-1': SIGNED }); return page(<HealthTab personId="u-mai" patient="Trần Thị Mai" />) }

  it('lists every form, and an earlier one can only be looked at', async () => {
    tab({ state: null, signed: { ...SIGNED, id: 'hs-2', signedDate: '2027-03-10', signer: 'Patient', signerName: null }, forms: FORMS })
    const times = screen.getByRole('region', { name: 'Every form' })
    expect([...times.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['10/03/2027Signed by the patientIn use', '27/12/2026Signed by Lê Văn Bình for the patientEarlier formSee'])

    fireEvent.click(screen.getByRole('button', { name: 'See: 27/12/2026' }))
    expect(await screen.findByText('An earlier form, only to look at. The record uses a newer one.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Health form of 27/12/2026' })).toBeInTheDocument()
    expect(screen.getByText('Cao huyết áp?')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fill in again' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Gone through with the patient' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Back to the form in use' }))
    expect(screen.getByRole('button', { name: 'Fill in again' })).toBeInTheDocument()
  })

  it('with one form there is no list of them', () => {
    tab({ state: null, signed: SIGNED, forms: [FORMS[1]!] })
    expect(screen.queryByRole('region', { name: 'Every form' })).toBeNull()
  })

  it('asks for the first form in one place', async () => {
    tab({ state: { state: 'Missing' }, signed: null, forms: [] })
    expect(await screen.findByText('This patient has not filled in the form')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Change the questions' })).toHaveAttribute('href', '/questions')
    fireEvent.click(screen.getByRole('button', { name: 'Health form' }))
    expect(await link()).toBeInTheDocument()
  })

  it('reception is not offered to change the questions', async () => {
    setViewRole('Receptionist')
    tab({ state: { state: 'Missing' }, signed: null, forms: [] })
    expect(await screen.findByText('This patient has not filled in the form')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Change the questions' })).toBeNull()
    setViewRole('Manager')
  })
})
