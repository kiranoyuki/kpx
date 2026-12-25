import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { signInPatient, signOutPatient } from '../src/actingPatient'
import type { TreatmentPlan } from '../src/api'
import { App } from '../src/App'

const PLAN: TreatmentPlan = {
  id: 'plan-a', title: 'Full smile rehabilitation', status: 'Draft', doctorName: 'Dr Minh', paymentMode: 'Upfront', updatedAt: '2026-12-01T10:00:00Z',
  procedures: [
    { id: 'procedure-a', sequence: 1, service: 'Implant placement', material: 'Titanium fixture', status: 'Accepted' },
    { id: 'procedure-b', sequence: 2, service: 'Final crown', material: null, status: 'Proposed' },
  ],
  specialServices: [{ service: 'Bone graft', reason: 'Insufficient bone volume' }],
  discounts: [
    { id: 'discount-pending', title: 'Percentage', status: 'Pending', reason: 'Family of staff', reviewNote: null, reviewedByName: null, reviewedAt: null },
    { id: 'discount-approved', title: 'FixedAmount', status: 'Approved', reason: 'Ten years with the clinic', reviewNote: 'Approved at 10%', reviewedByName: 'Manager Hương', reviewedAt: '2026-12-02T09:30:00Z' },
  ],
}

function respond(plans: TreatmentPlan[] = [PLAN]) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const actor = new Headers(init?.headers).get('X-Acting-User')
    if (url === '/api/public/mock-patients') {
      return Response.json({ patients: [{ id: 'patient-a', name: 'Alice Nguyễn' }, { id: 'patient-b', name: 'Bob Trần' }] })
    }
    if (actor !== 'patient-a') return Response.json({ error: { code: 'FORBIDDEN', message: 'wrong patient' } }, { status: 403 })
    if (url === '/api/patient/me') return Response.json({ id: 'patient-a', name: 'Alice Nguyễn' })
    if (url === '/api/patient/plans') return Response.json({ plans })
    throw new TypeError('Failed to fetch')
  })
}

function openPortal() {
  localStorage.setItem('kpx.patient.language', 'en')
  window.history.pushState({}, '', '/portal')
  return render(<App />)
}

async function choosePatient(name: string) {
  fireEvent.mouseDown(await screen.findByRole('combobox', { name: 'Patient' }))
  fireEvent.click(await screen.findByTitle(name))
}

afterEach(() => {
  signOutPatient()
  vi.unstubAllGlobals()
  localStorage.clear()
  window.history.pushState({}, '', '/')
})

describe('the patient treatment-plan portal', () => {
  it('signs in a dynamically loaded mock patient, persists the choice, and signs out', async () => {
    const fetchMock = respond()
    vi.stubGlobal('fetch', fetchMock)
    const view = openPortal()

    expect(screen.getByRole('button', { name: 'Mock sign-in' })).toBeDisabled()
    expect(screen.queryByText(PLAN.title)).not.toBeInTheDocument()
    await choosePatient('Alice Nguyễn')
    fireEvent.click(screen.getByRole('button', { name: 'Mock sign-in' }))

    expect(await screen.findByText('Viewing records for Alice Nguyễn.')).toBeInTheDocument()
    expect(localStorage.getItem('kpx.patient.actingUser')).toBe('patient-a')
    expect(screen.getByText(PLAN.title)).toBeInTheDocument()

    view.unmount()
    render(<App />)
    expect(await screen.findByText('Viewing records for Alice Nguyễn.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('combobox', { name: 'Patient' })).toBeInTheDocument()
    expect(screen.queryByText(PLAN.title)).not.toBeInTheDocument()
    expect(localStorage.getItem('kpx.patient.actingUser')).toBeNull()
  })

  it('shows the stage of a plan, its procedures, why a special service is recommended, and its discounts', async () => {
    vi.stubGlobal('fetch', respond())
    signInPatient('patient-a')
    openPortal()

    const card = await screen.findByTestId('treatment-plan')
    expect(within(card).getByText('Awaiting your decision')).toBeInTheDocument()
    expect(within(card).getByText('Dr Minh')).toBeInTheDocument()
    expect(within(card).getAllByTestId('plan-procedure')).toHaveLength(2)
    expect(within(card).getByText('1. Implant placement')).toBeInTheDocument()
    expect(within(card).getByText('Material: Titanium fixture')).toBeInTheDocument()
    expect(within(card).getByTestId('plan-special')).toHaveTextContent('Bone graftInsufficient bone volume')
    expect(within(card).getAllByTestId('plan-discount')).toHaveLength(2)
    expect(within(card).getAllByText('Not reviewed yet')).toHaveLength(3)
    expect(within(card).getByText('Approved at 10%')).toBeInTheDocument()
    expect(within(card).getByText('Manager Hương')).toBeInTheDocument()
  })

  it('asks nothing of the patient while the plan has nothing standing in it', async () => {
    const declined = PLAN.procedures.map((p) => ({ ...p, status: 'Declined' }))
    vi.stubGlobal('fetch', respond([{ ...PLAN, id: 'empty', procedures: [] }, { ...PLAN, id: 'declined', procedures: declined }]))
    signInPatient('patient-a')
    openPortal()

    expect(await screen.findAllByText('Being prepared')).toHaveLength(2)
    expect(screen.queryByText('Awaiting your decision')).not.toBeInTheDocument()
  })

  it('shows an empty account without inventing a plan', async () => {
    vi.stubGlobal('fetch', respond([]))
    signInPatient('patient-a')
    openPortal()

    expect(await screen.findByText('You do not have any treatment plans yet.')).toBeInTheDocument()
    expect(screen.queryByTestId('treatment-plan')).not.toBeInTheDocument()
  })

  it('shows API refusals and unreachable failures readably', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/api/patient/me') return Response.json({ id: 'patient-a', name: 'Alice Nguyễn' })
      if (new Headers(init?.headers).get('X-Acting-User') !== 'patient-a') throw new TypeError('missing owner')
      return Response.json({ error: { code: 'PLANS_REFUSED', message: 'Plans are temporarily restricted' } }, { status: 403 })
    }))
    signInPatient('patient-a')
    const view = openPortal()
    expect(await screen.findByText('Plans are temporarily restricted')).toBeInTheDocument()

    view.unmount()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    render(<App />)
    expect(await screen.findByText(/028 3822 1177/)).toBeInTheDocument()
  })
})
