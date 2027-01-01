import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { SurveyForm, SurveyQuestion } from '../src/api'
import { App } from '../src/App'

const YES_NO = [{ value: 'Yes', label: 'Có' }, { value: 'No', label: 'Không' }]
const q = (id: string, number: string, text: string, more: Partial<SurveyQuestion> = {}): SurveyQuestion =>
  ({ id, number, text, short: `${text} (ngắn)`, hint: null, choices: YES_NO, opensOn: 'Yes', options: [], detail: 'Mô tả', notice: ['Yes'], isPrivate: false, ...more })
const FORM: SurveyForm = {
  patient: { fullName: 'Trần Thị Mai', phone: '0912 000 333', dateOfBirth: '1988-03-14', doctor: null }, today: '2026-12-27', answers: {}, previous: null,
  pages: [
    { part: 'Medical', title: 'Thuốc và dị ứng', questions: [q('m1', '1', 'Dị ứng thuốc?', { options: [{ value: 'Penicillin', label: 'Penicillin' }] }), q('m2', '2', 'HIV?', { isPrivate: true })] },
    { part: 'Dental', title: 'Lần trước', questions: [q('d1', '1', 'Nghiến răng?'), q('d2', '2', 'Muốn thay đổi gì?', { choices: [], opensOn: null, notice: [] })] },
  ],
}

const sent: Array<[string, Record<string, unknown>]> = []
/** The API: the form, and what each write answers. */
function api(form: [number, unknown], sign: [number, unknown] = [200, { signed: true }]) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const [status, body] = init?.method !== 'POST' ? form : String(url).endsWith('/sign') ? sign : [200, { answered: 0, total: 4 }]
    if (init?.method === 'POST') sent.push([String(url).split('/').at(-1) ?? '', JSON.parse(String(init.body)) as Record<string, unknown>])
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  }))
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const pick = (question: string, answer: string) => {
  const group = screen.getByRole('radiogroup', { name: new RegExp(question.replace('?', '\\?')) })
  fireEvent.click([...group.querySelectorAll('label')].find((l) => l.textContent === answer)!.querySelector('input')!)
}
const open = () => { window.history.pushState({}, '', '/welcome/abc'); render(<App />) }

beforeEach(() => {
  sent.length = 0
  // None of these exist in jsdom.
  Element.prototype.scrollIntoView = () => undefined
  window.scrollTo = () => undefined
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,AAAA'
  Element.prototype.setPointerCapture = () => undefined
})
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); window.history.pushState({}, '', '/') })

describe('the new patient\'s form', () => {
  it('greets them by name, goes page by page, and is sent once signed', async () => {
    api([200, FORM])
    open()
    expect(await screen.findByRole('heading', { name: 'Xin chào, Trần Thị Mai!' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).toBeNull()
    press('Bắt đầu')
    expect(screen.getByText('14/03/1988')).toBeInTheDocument()
    press('Có chỗ chưa đúng')
    fireEvent.change(screen.getByLabelText('Chỗ nào chưa đúng?'), { target: { value: 'Sai số điện thoại' } })
    press('Đúng rồi, tiếp tục')

    // Nothing to describe until "Có", and no way on with a question left.
    expect(screen.queryByLabelText('Mô tả')).toBeNull()
    pick('Dị ứng thuốc?', 'Có')
    fireEvent.click(screen.getByLabelText('Penicillin'))
    press('Tiếp')
    expect(screen.getByRole('status')).toHaveTextContent('Còn 1 câu chưa trả lời')
    expect(screen.getByText('Chỉ bác sĩ và quản lý đọc câu trả lời này.')).toBeInTheDocument()
    pick('HIV?', 'Không')
    press('Tiếp')
    expect(sent.at(-1)).toEqual(['answers', { answers: { m1: { choice: 'Yes', options: ['Penicillin'], detail: '' }, m2: { choice: 'No', options: [], detail: '' } } }])

    // The written one may stay empty.
    pick('Nghiến răng?', 'Không')
    press('Tiếp')
    expect(screen.getByText('Dị ứng thuốc? (ngắn)').parentElement).toHaveTextContent('Penicillin')
    expect(screen.queryByText('Nghiến răng? (ngắn)')).toBeNull()
    expect(screen.getByText('Đã trả lời 4/4')).toBeInTheDocument()

    press('Ký và gửi')
    expect(screen.getByRole('status')).toHaveTextContent('Xin ký tên vào khung')
    fireEvent.click(screen.getByLabelText('Cha mẹ, người giám hộ'))
    press('Ký và gửi')
    expect(screen.getByRole('status')).toHaveTextContent('Xin ghi họ tên người ký')
    fireEvent.change(screen.getByLabelText('Họ tên người ký'), { target: { value: 'Lê Văn Bình' } })
    const pad = screen.getByRole('img', { name: 'Khung ký tên' })
    fireEvent.pointerDown(pad)
    fireEvent.pointerUp(pad)
    press('Ký và gửi')
    expect(await screen.findByRole('heading', { name: 'Cảm ơn bạn!' })).toBeInTheDocument()
    expect(sent.at(-1)).toMatchObject(['sign', { detailsNote: 'Sai số điện thoại', signer: 'Guardian', signerName: 'Lê Văn Bình', signature: 'data:image/png;base64,AAAA' }])
    expect(window.location.hash).toBe('')
  })

  it('carries on where a closed phone left it', async () => {
    api([200, { ...FORM, answers: { m1: { choice: 'No', options: [], detail: '' }, m2: { choice: 'No', options: [], detail: '' } } }])
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Tiếp tục' }))
    expect(screen.getByRole('heading', { name: 'Lần trước' })).toBeInTheDocument()
  })

  it('in English everything is, the questions are asked for in English, and the answers stay', async () => {
    api([200, { ...FORM, answers: { m1: { choice: 'No', options: [], detail: '' }, m2: { choice: 'No', options: [], detail: '' } } }])
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'English' }))
    expect(await screen.findByRole('heading', { name: 'Hello, Trần Thị Mai!' })).toBeInTheDocument()
    const asked = vi.mocked(fetch).mock.calls.at(-1)?.[1]
    expect(new Headers(asked?.headers).get('Accept-Language')).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    press('Carry on')
    expect(screen.getByText('Questions 1 to 2 of 2')).toBeInTheDocument()
    expect(screen.getByText('2 of 4 answered')).toBeInTheDocument()
  })

  it('"Sửa" goes back to the question, with its answer', async () => {
    api([200, { ...FORM, answers: { m1: { choice: 'Yes', options: [], detail: 'Nổi mẩn' }, m2: { choice: 'No', options: [], detail: '' }, d1: { choice: 'No', options: [], detail: '' } } }])
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Tiếp tục' }))
    press('Sửa: Dị ứng thuốc? (ngắn)')
    expect(screen.getByLabelText('Mô tả')).toHaveValue('Nổi mẩn')
  })

  it.each([[409, 'HEALTH_SURVEY_SIGNED', 'Phiếu này đã được ký'], [404, 'HEALTH_SURVEY_LINK_UNKNOWN', 'Phiếu này không còn mở']])('a link that is over says so: %s', async (status, code, title) => {
    api([status, { error: { code, message: 'x' } }])
    open()
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument()
  })

  it('keeps everything on screen when signing cannot be sent', async () => {
    api([200, { ...FORM, answers: Object.fromEntries(['m1', 'm2', 'd1'].map((id) => [id, { choice: 'No', options: [], detail: '' }])) }], [500, { error: { code: 'INTERNAL_ERROR', message: 'Chưa gửi được' } }])
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Tiếp tục' }))
    const pad = screen.getByRole('img', { name: 'Khung ký tên' })
    fireEvent.pointerDown(pad)
    fireEvent.pointerUp(pad)
    press('Ký và gửi')
    await waitFor(() => expect(screen.getByRole('status')).not.toHaveTextContent(/^$/))
    expect(screen.getByRole('button', { name: 'Ký và gửi' })).toBeEnabled()
  })
})

describe('the form filled in again', () => {
  const no = { choice: 'No', options: [], detail: '' }
  const LAST = { m1: { choice: 'Yes', options: ['Penicillin'], detail: '' }, d1: no, d2: { choice: null, options: [], detail: 'Răng trắng hơn' } }
  const AGAIN: SurveyForm = { ...FORM, answers: LAST, previous: { date: '2026-06-15', answers: LAST } }
  const signIt = () => { const pad = screen.getByRole('img', { name: 'Khung ký tên' }); fireEvent.pointerDown(pad); fireEvent.pointerUp(pad); press('Ký và gửi') }
  const begin = async () => { open(); fireEvent.click(await screen.findByRole('button', { name: 'Xem lại' })); press('Đúng rồi, tiếp tục') }

  it('welcomes them back, says where the answers come from, and goes through every page', async () => {
    api([200, AGAIN])
    open()
    expect(await screen.findByRole('heading', { name: 'Chào bạn trở lại, Trần Thị Mai!' })).toBeInTheDocument()
    expect(screen.getByText(/Bạn đã khai tiền sử ngày 15\/06\/2026/)).toBeInTheDocument()
    expect(screen.getByText(/Các câu riêng tư không được điền sẵn/)).toBeInTheDocument()
    press('Xem lại')
    press('Đúng rồi, tiếp tục')
    expect(screen.getByRole('heading', { name: 'Thuốc và dị ứng' })).toBeInTheDocument()
    expect(screen.getByLabelText('Penicillin')).toBeChecked()
    press('Tiếp')
    expect(screen.getByRole('status')).toHaveTextContent('Còn 1 câu chưa trả lời')
  })

  it('shows what they said last time only beside an answer that is different now', async () => {
    api([200, AGAIN])
    await begin()
    expect(screen.queryByText(/Lần trước/)).toBeNull()
    pick('Dị ứng thuốc?', 'Không')
    expect(screen.getByText('Lần trước: Có: Penicillin')).toBeInTheDocument()
    pick('HIV?', 'Không')
    expect(screen.getAllByText(/Lần trước/)).toHaveLength(1)
    pick('Dị ứng thuốc?', 'Có')
    expect(screen.queryByText(/Lần trước/)).toBeNull()
  })

  it('ends with what they changed, and what they answered for the first time', async () => {
    api([200, AGAIN])
    await begin()
    pick('Dị ứng thuốc?', 'Không')
    pick('HIV?', 'Có')
    press('Tiếp')
    fireEvent.change(screen.getByRole('textbox', { name: /Muốn thay đổi gì/ }), { target: { value: '' } })
    press('Tiếp')
    expect(screen.getByRole('heading', { name: 'Những gì bạn đã đổi' })).toBeInTheDocument()
    expect(screen.getByText('Dị ứng thuốc? (ngắn)').parentElement).toHaveTextContent('Có: Penicillin → Không')
    expect(screen.getByText('Muốn thay đổi gì? (ngắn)').parentElement).toHaveTextContent('Răng trắng hơn → Để trống')
    expect(screen.getByText('HIV? (ngắn)').parentElement).toHaveTextContent('HIV? (ngắn)Có')
    expect(screen.queryByText('Nghiến răng? (ngắn)')).toBeNull()
    signIt()
    expect(await screen.findByRole('heading', { name: 'Cảm ơn bạn!' })).toBeInTheDocument()
    expect(sent.at(-1)).toMatchObject(['sign', { answers: { m1: { choice: 'No' }, d1: no, d2: { detail: '' } } }])
  })

  it('says so when nothing was changed', async () => {
    api([200, { ...AGAIN, pages: FORM.pages.map((p) => ({ ...p, questions: p.questions.filter((x) => !x.isPrivate) })) }])
    open()
    expect(await screen.findByRole('heading', { name: /Chào bạn trở lại/ })).toBeInTheDocument()
    expect(screen.queryByText(/Các câu riêng tư/)).toBeNull()
    press('Xem lại')
    press('Đúng rồi, tiếp tục')
    press('Tiếp')
    press('Tiếp')
    expect(screen.getByText('Bạn không đổi câu nào.')).toBeInTheDocument()
  })
})

describe('a list the clinic made itself', () => {
  it('shows only the part it has, and no range for a page with one question', async () => {
    api([200, { ...FORM, pages: [{ part: 'Dental', title: 'Răng', questions: [q('q2-1', '1', 'Nghiến răng?')] }] }])
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Bắt đầu' }))
    expect(screen.queryByText('Tiền sử y khoa')).toBeNull()
    press('Đúng rồi, tiếp tục')
    expect(screen.getByText('Câu 1 trong 1 câu')).toBeInTheDocument()
  })
})
