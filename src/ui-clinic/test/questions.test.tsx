import { App as AntApp } from 'antd'
import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { queryClient } from '../src/app/queryClient'
import { forgetChanges, type OpenQuestion, type QuestionList } from '../src/features/questions/questions'
import { QuestionsPage } from '../src/features/questions/QuestionsPage'
import { EntryDialogs } from '../src/shared/desk/EntryDialog'
import { canOpen } from '../src/shared/role/viewRole'

const YES_NO = [{ value: 'Yes', label: 'Có' }, { value: 'No', label: 'Không' }]
const q = (id: string, number: string, short: string, more: Partial<OpenQuestion> = {}): OpenQuestion =>
  ({ id, number, text: `${short}?`, short, textEn: null, kind: 'YesNo', items: [], record: null, isPrivate: false, hint: null, choices: YES_NO, opensOn: 'Yes', detail: 'Mô tả', ...more })
const LIST: QuestionList = { version: 1, pages: [
  { part: 'Medical', title: 'Thuốc và dị ứng', questions: [
    q('m12', '1', 'Dị ứng thuốc', { kind: 'List', items: [{ value: 'Penicillin', label: 'Penicillin' }, { value: 'Aspirin', label: 'Aspirin' }], record: 'allergies', hint: 'Penicillin, Aspirin.' }),
    q('m8', '2', 'HIV/AIDS', { isPrivate: true }), q('m18a', '3a', 'Đang mang thai'), q('m18b', '3b', 'Đang cho con bú'),
  ] },
  { part: 'Medical', title: 'Thói quen', questions: [q('m20', '4', 'Hút thuốc')] },
  { part: 'Dental', title: 'Răng và nướu', questions: [
    q('d5', '1', 'Lần gặp nha sĩ gần nhất', { kind: 'Choice', choices: [{ value: 'Under', label: 'Dưới 6 tháng' }, { value: 'Over', label: 'Hơn 6 tháng' }], opensOn: null, detail: null }),
    q('d23', '2', 'Muốn thay đổi', { kind: 'Written', choices: [], opensOn: null }),
  ] },
] }

interface Sent { from: number; pages: Array<{ part: string; title: string; questions: Array<{ id: string | null; short: string }> }> }
const sent: Sent[] = []
let answer: [number, object] = [200, { version: 2 }]
beforeEach(() => {
  queryClient.clear()
  forgetChanges()
  sent.length = 0
  answer = [200, { version: 2 }]
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') sent.push(JSON.parse(String(init.body)) as Sent)
    const [status, body] = init?.method === 'POST' ? answer : [200, url.endsWith('/health-questions') ? LIST : { people: [] }]
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const show = async () => {
  render(<MemoryRouter><AntApp><QueryClientProvider client={queryClient}><EntryDialogs><QuestionsPage /></EntryDialogs></QueryClientProvider></AntApp></MemoryRouter>)
  await screen.findByRole('heading', { name: /Thuốc và dị ứng/ })
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const part = (name: RegExp) => fireEvent.click(within(screen.getByRole('group', { name: 'Parts of the form' })).getByRole('button', { name }))
const rows = () => screen.getAllByTestId('question').map((r) => r.textContent)
const row = (text: string) => screen.getAllByTestId('question').find((r) => r.textContent?.includes(text))!
const waiting = () => screen.queryByRole('region', { name: /not applied yet/ })
/** The newest: one that is closing can still be there. */
const dialog = async () => (await screen.findAllByRole('dialog')).at(-1)!

describe('the questions new patients are asked', () => {
  it('are shown a part at a time, with what each does', async () => {
    await show()
    expect(rows()).toHaveLength(4)
    expect(row('Dị ứng thuốc?')).toHaveTextContent('1Dị ứng thuốc?Yes / No, 2 to choose fromGoes into Allergies')
    expect(row('HIV/AIDS?')).toHaveTextContent('Only the doctor and the manager see it')
    part(/Răng và nướu/)
    expect(rows()).toEqual([expect.stringContaining('Chooses one'), expect.stringContaining('Written')])
    expect(waiting()).toBeNull()
  })

  it('one is crossed out until it is applied, can be kept after all, and the others close up', async () => {
    await show()
    press('Delete: HIV/AIDS')
    expect(row('HIV/AIDS?')).toHaveTextContent('To be deleted')
    expect(row('Đang mang thai?')).toHaveTextContent(/^2a/)
    expect(row('Đang cho con bú?')).toHaveTextContent(/^2b/)
    expect(waiting()).toHaveTextContent('1 changes not applied yet')
    press('Keep: HIV/AIDS')
    expect(waiting()).toBeNull()
    expect(row('Đang mang thai?')).toHaveTextContent(/^3a/)
  })

  it('asks before deleting one that fills in the record', async () => {
    await show()
    press('Delete: Dị ứng thuốc')
    expect(await dialog()).toHaveTextContent('This question fills in Allergies in the record.')
    expect(await dialog()).toHaveTextContent('the red warning will not come from it')
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Delete the question' }))
    await waitFor(() => expect(row('Dị ứng thuốc?')).toHaveTextContent('To be deleted'))
  })

  it('move up and down; back where they were, there is nothing to apply', async () => {
    await show()
    expect(screen.getByRole('button', { name: 'Up: Dị ứng thuốc' })).toBeDisabled()
    press('Down: Dị ứng thuốc')
    expect(rows()[0]).toContain('HIV/AIDS?')
    expect(row('Dị ứng thuốc?')).toHaveTextContent('Changed')
    expect(waiting()).toHaveTextContent('1 changes')
    press('Up: Dị ứng thuốc')
    expect(waiting()).toBeNull()
  })

  it('one that is back where it was no longer counts, whatever else is waiting', async () => {
    await show()
    press('Delete: HIV/AIDS')
    press('Down: Dị ứng thuốc')
    expect(waiting()).toHaveTextContent('2 changes')
    press('Up: Dị ứng thuốc')
    expect(waiting()).toHaveTextContent('1 changes')
    expect(row('Dị ứng thuốc?')).not.toHaveTextContent('Changed')
  })

  it('a part can be added, renamed and deleted with what is in it', async () => {
    await show()
    fireEvent.click(screen.getAllByRole('button', { name: '+ Add a part' })[1]!)
    fireEvent.change(within(await dialog()).getByLabelText('Name of the part'), { target: { value: 'Niềng răng' } })
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Add' }))
    expect(await screen.findByRole('heading', { name: /Niềng răng/ })).toBeInTheDocument()
    expect(screen.getByText('This part has no questions. An empty part is not kept when the list is applied.')).toBeInTheDocument()

    part(/Thói quen/)
    press('Rename')
    fireEvent.change(within(await dialog()).getByLabelText('Name of the part'), { target: { value: 'Lối sống' } })
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('heading', { name: /Lối sống/ })).toBeInTheDocument()
    expect(waiting()).toHaveTextContent('2 changes')

    part(/Thuốc và dị ứng/)
    press('Delete the part')
    expect(await dialog()).toHaveTextContent('Its 4 questions will be deleted too.')
    expect(await dialog()).toHaveTextContent('They fill in Allergies in the record.')
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Delete the part' }))
    expect(await screen.findByText('This part will be deleted with its questions.')).toBeInTheDocument()
    press('Apply to new forms')
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ from: 1, pages: [{ title: 'Lối sống', questions: [{ id: 'm20' }] }, { title: 'Răng và nướu', questions: [{ id: 'd5' }, { id: 'd23' }] }, { title: 'Niềng răng', questions: [] }] })
  })

  it('are sent all together, as they will be asked', async () => {
    await show()
    press('Delete: HIV/AIDS')
    press('Apply to new forms')
    expect(await screen.findByText('Applied. Forms opened from now on ask these questions.')).toBeInTheDocument()
    expect(sent[0]?.pages[0]?.questions.map((x) => x.id)).toEqual(['m12', 'm18a', 'm18b'])
    expect(Object.keys(sent[0]?.pages[0]?.questions[0] ?? {}).sort()).toEqual(['id', 'isPrivate', 'items', 'kind', 'record', 'short', 'text', 'textEn'])
    expect(waiting()).toBeNull()
  })

  it('stay on the screen when they cannot be applied, with the reason', async () => {
    answer = [409, { error: { code: 'HEALTH_QUESTIONS_CHANGED', message: 'Somebody else has changed the questions', field: 'from' } }]
    await show()
    press('Delete: HIV/AIDS')
    press('Apply to new forms')
    expect(await screen.findByRole('alert')).toHaveTextContent('Somebody else has changed the questions')
    expect(row('HIV/AIDS?')).toHaveTextContent('To be deleted')
  })

  it('at least one has to be left', async () => {
    await show()
    for (const name of [/Thuốc và dị ứng/, /Thói quen/, /Răng và nướu/]) {
      part(name)
      fireEvent.click(screen.getAllByRole('button', { name: 'Delete the part' })[0]!)
      fireEvent.click(within(await dialog()).getByRole('button', { name: 'Delete the part' }))
      await screen.findByText('This part will be deleted with its questions.')
    }
    press('Apply to new forms')
    expect(await screen.findByRole('alert')).toHaveTextContent('The form needs at least one question.')
    expect(sent).toEqual([])
  })

  it('what is not applied waits when the page is left, and can be dropped', async () => {
    await show()
    press('Delete: HIV/AIDS')
    cleanup()
    await show()
    expect(row('HIV/AIDS?')).toHaveTextContent('To be deleted')
    press('Drop the changes')
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Drop the changes' }))
    await waitFor(() => expect(waiting()).toBeNull())
  })

  it('are for the doctor and the manager, not for reception', () => {
    expect([canOpen('Manager', '/questions'), canOpen('Doctor', '/questions'), canOpen('Receptionist', '/questions')]).toEqual([true, true, false])
  })
})

describe('one question', () => {
  const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
  const save = (name = 'Save') => press(name)
  /** What the patient will see, beside the boxes. */
  const seen = () => screen.getByRole('region', { name: 'The patient will see' })
  const last = () => { press('Apply to new forms'); return waitFor(() => { expect(sent).toHaveLength(1); return sent[0]!.pages }) }

  it('is added at the end of the part, and shown as the patient will see it while it is typed', async () => {
    await show()
    press('+ Add a question')
    type('Question', 'Bạn có bị loãng xương không?')
    expect(seen()).toHaveTextContent('Bạn có bị loãng xương không?')
    expect(within(seen()).getAllByRole('radio').map((r) => r.parentElement?.textContent)).toEqual(['Có', 'Không'])
    fireEvent.click(within(seen()).getByRole('radio', { name: 'Có' }))
    expect(within(seen()).getByLabelText('Mô tả')).toBeInTheDocument()
    type('Short name for the doctor', 'Loãng xương')
    type(/^English/, 'Do you have osteoporosis?')
    save('Add')
    expect(rows().at(-1)).toMatch(/^4Bạn có bị loãng xương không\?Yes \/ NoNew/)
    const pages = await last()
    expect(pages[0]?.questions.at(-1)).toEqual({ id: null, text: 'Bạn có bị loãng xương không?', short: 'Loãng xương', textEn: 'Do you have osteoporosis?', kind: 'YesNo', items: [], record: null, isPrivate: false })
  })

  it('needs its words; without a short name it takes its own first words', async () => {
    await show()
    press('+ Add a question')
    save('Add')
    expect(screen.getByText('Type the question.')).toBeInTheDocument()
    type('Question', 'Bạn có bị loãng xương hoặc đang dùng thuốc điều trị loãng xương không?')
    save('Add')
    expect((await last())[0]?.questions.at(-1)?.short).toBe('Bạn có bị loãng xương hoặc đang dùng thuốc…')
  })

  it('can offer a list to choose from, which needs something in it', async () => {
    await show()
    press('+ Add a question')
    type('Question', 'Bạn có dị ứng với kim loại không?')
    fireEvent.click(screen.getByRole('radio', { name: 'Yes / No, and choose from a list' }))
    save('Add')
    expect(screen.getByText('Add at least one.')).toBeInTheDocument()
    type('Choice 1', 'Niken')
    press('+ Add one')
    type('Choice 2', 'Crom')
    press('+ Add one')
    expect(seen()).toHaveTextContent('Niken, Crom.')
    fireEvent.click(within(seen()).getByRole('radio', { name: 'Có' }))
    expect(within(seen()).getAllByRole('checkbox')).toHaveLength(2)
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'When the answer is “Có”, write it in the record' }))
    fireEvent.click(await screen.findByTitle('Allergies (shows the red warning)'))
    save('Add')
    expect(row('kim loại')).toHaveTextContent('Yes / No, 2 to choose fromGoes into Allergies')
    expect((await last())[0]?.questions.at(-1)).toMatchObject({ kind: 'List', items: [{ value: null, label: 'Niken' }, { value: null, label: 'Crom' }], record: 'allergies' })
  })

  it('reworded keeps what it is; opened and saved as it was, nothing waits', async () => {
    await show()
    press('Change: Dị ứng thuốc')
    expect(screen.getByLabelText('Choice 2')).toHaveValue('Aspirin')
    save()
    expect(waiting()).toBeNull()
    press('Change: Dị ứng thuốc')
    type('Question', 'Bạn có dị ứng thuốc nào sau đây không?')
    press('Delete choice 2')
    save()
    expect(row('thuốc nào sau đây')).toHaveTextContent('Changed')
    expect((await last())[0]?.questions[0]).toEqual({ id: 'm12', text: 'Bạn có dị ứng thuốc nào sau đây không?', short: 'Dị ứng thuốc', textEn: null, kind: 'List', items: [{ value: 'Penicillin', label: 'Penicillin' }], record: 'allergies', isPrivate: false })
  })

  it('moves to another part', async () => {
    await show()
    press('Change: HIV/AIDS')
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Part' }))
    fireEvent.click(await screen.findByTitle('Thói quen'))
    save()
    expect(await screen.findByRole('heading', { name: /Thói quen/ })).toBeInTheDocument()
    expect(rows()).toEqual([expect.stringContaining('Hút thuốc?'), expect.stringContaining('HIV/AIDS?')])
    expect(waiting()).toHaveTextContent('1 changes')
  })

  it('a private one can be told in person, and never goes into the record', async () => {
    await show()
    press('Change: Dị ứng thuốc')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Only the doctor and the manager see the answer' }))
    expect(within(seen()).getAllByRole('radio').map((r) => r.parentElement?.textContent)).toEqual(['Có', 'Không', 'Nói riêng với bác sĩ'])
    expect(screen.queryByRole('combobox', { name: /write it in the record/ })).toBeNull()
    save()
    expect((await last())[0]?.questions[0]).toMatchObject({ isPrivate: true, record: null })
  })

  it('a written one has nothing to choose, and one with answers of its own keeps them', async () => {
    await show()
    press('Change: Đang mang thai')
    fireEvent.click(screen.getByRole('radio', { name: 'Written by the patient' }))
    expect(within(seen()).queryAllByRole('radio')).toEqual([])
    expect(within(seen()).getByRole('textbox')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    part(/Răng và nướu/)
    press('Change: Lần gặp nha sĩ gần nhất')
    expect(screen.queryByRole('radio', { name: 'Written by the patient' })).toBeNull()
    expect(within(seen()).getAllByRole('radio')).toHaveLength(2)
  })

  it('the whole list can be tried on a phone before it is applied, and nothing is sent', async () => {
    await show()
    press('Delete: HIV/AIDS')
    press('Try it on a phone')
    const phone = await screen.findByRole('region', { name: 'The form on a phone' })
    expect(phone).toHaveTextContent('Trang 1/3')
    expect(phone).not.toHaveTextContent('HIV/AIDS')
    fireEvent.click(within(phone).getAllByRole('radio', { name: 'Có' })[0]!)
    fireEvent.click(within(phone).getByRole('checkbox', { name: 'Penicillin' }))
    fireEvent.click(within(phone).getByRole('button', { name: 'Tiếp' }))
    expect(phone).toHaveTextContent('Hút thuốc?')
    fireEvent.click(within(phone).getByRole('button', { name: 'Quay lại' }))
    expect(within(phone).getByRole('checkbox', { name: 'Penicillin' })).toBeChecked()
    expect(sent).toEqual([])
  })
})
