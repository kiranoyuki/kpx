import { App as AntApp } from 'antd'
import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { queryClient } from '../src/app/queryClient'
import { ApiError } from '../src/shared/api/client'
import type { StaffPerson } from '../src/shared/desk/api'
import { EntryDialogs } from '../src/shared/desk/EntryDialog'
import { useAsk, type EntrySpec } from '../src/shared/desk/entry'

const person = (role: StaffPerson['role'], n: number, name: string, working = true): StaffPerson => ({ staffId: `sp-${role}${String(n)}`, userId: `u-${role}${String(n)}`, name, role, working })
const PEOPLE = [person('Doctor', 1, 'Lâm'), person('Doctor', 2, 'Trần'), person('Doctor', 3, 'Mai', false), person('Receptionist', 1, 'Hà'), person('Manager', 1, 'Hương')]

function Opener({ spec }: { spec: EntrySpec }) {
  const ask = useAsk()
  return <button type="button" onClick={() => ask(spec)}>open</button>
}

function show(spec: EntrySpec): void {
  render(<AntApp><QueryClientProvider client={queryClient}><EntryDialogs><Opener spec={spec} /></EntryDialogs></QueryClientProvider></AntApp>)
  fireEvent.click(screen.getByText('open'))
}

beforeEach(() => {
  queryClient.clear()
  queryClient.setQueryData(['clinic', '/desk/people'], { people: PEOPLE })
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ people: PEOPLE }), { status: 200, headers: { 'content-type': 'application/json' } })))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const who = (value?: string | null) => ({ kind: 'who', role: 'Doctor', name: 'doneBy', ...(value === undefined ? {} : { value }) }) as const

describe('the entry dialog', () => {
  it('saves with nobody named: a role never stops an entry', async () => {
    const submit = vi.fn(async () => undefined)
    show({ title: 'Entry', ok: 'Save it', fields: [who(null)], submit })

    fireEvent.click(await screen.findByRole('button', { name: 'Save it' }))
    await waitFor(() => expect(submit).toHaveBeenCalledWith({ doneBy: undefined }))
  })

  it('offers the last person recorded in the role next time', async () => {
    const submit = vi.fn(async () => undefined)
    show({ title: 'Entry', ok: 'Save it', fields: [who('u-Doctor2')], submit })
    fireEvent.click(await screen.findByRole('button', { name: 'Save it' }))
    await waitFor(() => expect(submit).toHaveBeenCalledWith({ doneBy: 'u-Doctor2' }))
    cleanup()

    const again = vi.fn(async () => undefined)
    show({ title: 'Entry', ok: 'Save it', fields: [who()], submit: again })
    fireEvent.click(await screen.findByRole('button', { name: 'Save it' }))
    await waitFor(() => expect(again).toHaveBeenCalledWith({ doneBy: 'u-Doctor2' }))
  })

  it('stops a blank required field before sending', async () => {
    const submit = vi.fn(async () => undefined)
    show({ title: 'Entry', ok: 'Save it', fields: [{ kind: 'text', name: 'title', label: 'Name' }, { kind: 'number', name: 'n', label: 'Count', value: 1 }], submit })

    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save it' }))
    expect(await screen.findByText('This cannot be blank.')).toBeInTheDocument()
    expect(submit).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Crown' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save it' }))
    await waitFor(() => expect(submit).toHaveBeenCalledWith({ title: 'Crown', n: 1 }))
  })

  it('an amount taken out again is no amount, and 0 is one', async () => {
    const submit = vi.fn(async () => undefined)
    show({ title: 'Entry', ok: 'Save it', fields: [{ kind: 'money', name: 'price', label: 'Price', optional: true }, { kind: 'money', name: 'paid', label: 'Paid' }], submit })
    const box = (label: string) => screen.getByLabelText(new RegExp(`^${label}`))
    const type = (label: string, value: string) => { fireEvent.change(box(label), { target: { value } }); fireEvent.blur(box(label)) }

    await screen.findByLabelText(/^Price/)
    type('Price', '500000')
    expect(box('Price')).toHaveValue('500.000')
    for (const label of ['Price', 'Paid']) { type(label, '1'); type(label, '') }
    fireEvent.click(screen.getByRole('button', { name: 'Save it' }))
    expect(await screen.findByText('This cannot be blank.')).toBeInTheDocument()
    type('Paid', '0')
    fireEvent.click(screen.getByRole('button', { name: 'Save it' }))
    await waitFor(() => expect(submit).toHaveBeenCalledWith({ price: null, paid: 0 }))
  })

  it('a reason takes one press, or is typed; nothing is said against it before it is saved without one', async () => {
    const submit = vi.fn(async () => undefined)
    show({ title: 'Entry', ok: 'Save it', fields: [{ kind: 'quick', name: 'reason', label: 'Reason', options: ['By mistake', 'Changed'] }], submit })
    const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

    await screen.findByRole('group', { name: 'Reason' })
    press('By mistake')
    press('Other')
    expect(screen.queryByText('This cannot be blank.')).toBeNull()
    press('Save it')
    expect(await screen.findByText('This cannot be blank.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Say why'), { target: { value: 'Broken' } })
    await waitFor(() => expect(screen.queryByText('This cannot be blank.')).toBeNull())
    press('Changed')
    expect(screen.queryByLabelText('Say why')).toBeNull()
    expect(screen.getByRole('button', { name: 'Changed' })).toHaveAttribute('aria-pressed', 'true')
    press('Save it')
    await waitFor(() => expect(submit).toHaveBeenCalledWith({ reason: 'Changed' }))
  })

  it('puts a refusal on the field it names, or at the foot, and stays open', async () => {
    const refuse = vi.fn()
      .mockRejectedValueOnce(new ApiError('BAD_TIME', 'the chair is taken', 409, 'title'))
      .mockRejectedValueOnce(new ApiError('CLOSED', 'the plan is closed', 409))
    show({ title: 'Entry', ok: 'Save it', fields: [{ kind: 'text', name: 'title', label: 'Name', value: 'x' }], submit: refuse })

    fireEvent.click(await screen.findByRole('button', { name: 'Save it' }))
    expect(await screen.findByText('The chair is taken.')).toHaveClass('ant-form-item-explain-error')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'y' } })
    fireEvent.click(screen.getByRole('button', { name: /Save it/ }))
    expect(await screen.findByText('The plan is closed.')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('a choice filled in from the start brings its own fields, filled in too', async () => {
    const submit = vi.fn(async () => undefined)
    const seen: unknown[] = []
    show({
      title: 'Entry', ok: 'Save it', submit,
      fields: (v) => { seen.push(v['material']); return [{ kind: 'text', name: 'service', label: 'Service', value: 'filling' }, v['service'] === 'filling' && { kind: 'text', name: 'material', label: 'Material', value: 'composite' }] },
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Save it' }))
    await waitFor(() => expect(submit).toHaveBeenCalledWith({ service: 'filling', material: 'composite' }))
    expect(seen.at(-1)).toBe('composite')
  })

  it('one of a few boxes: nothing is chosen for you, and what is chosen is sent as it is', async () => {
    const submit = vi.fn(async () => undefined)
    const options = [{ value: 'TryIn', label: 'Tried in', note: 'No extra cost.' }, { value: 'LabFault', label: "The lab's mistake" }]
    show({ title: 'Entry', ok: 'Save it', fields: [{ kind: 'boxes', one: true, name: 'reason', label: 'Why', options }], submit })
    fireEvent.click(await screen.findByRole('button', { name: 'Save it' }))
    expect(await screen.findByText('This cannot be blank.')).toBeInTheDocument()
    expect(submit).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('radio', { name: /Tried in/ }))
    fireEvent.click(screen.getByRole('radio', { name: /The lab's mistake/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Save it' }))
    await waitFor(() => expect(submit).toHaveBeenCalledWith({ reason: 'LabFault' }))
  })
})
