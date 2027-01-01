import { describe, expect, it } from 'vitest'

import * as rules from './answers.js'
import type { Answer, Answers, HealthText } from './answers.js'
import { LABELS, PAGE_TITLES, PAPER, pagesIn, WORDINGS } from './english.js'
import { PAGES, QUESTIONS, type QuestionSet } from './questions.js'

// The clinic's paper, unless a test has a list of its own.
const cleanAnswers = (given: Answers) => rules.cleanAnswers(PAPER, given)
const missingAnswers = (answers: Answers) => rules.missingAnswers(PAPER, answers)
const progressOf = (answers: Answers) => rules.progressOf(PAPER, answers)
const healthAfter = (before: HealthText, answers: Answers) => rules.healthAfter(before, PAPER, answers).health

const say = (choice: string | null, detail = '', options: string[] = []): Answer => ({ choice, detail, options })
/** Everybody's "Không", with these instead. */
const allNo = (but: Answers = {}): Answers =>
  ({ ...Object.fromEntries(QUESTIONS.filter((q) => q.choices.length > 0).map((q) => [q.id, say(q.id === 'd5' ? 'Never' : 'No')])), ...but })
const EMPTY = { allergies: null, medications: null, conditions: null }

describe('the questions', () => {
  it('are the paper\'s 21 medical and 23 dental, in its order', () => {
    const numbers = (part: string) => [...new Set(PAGES.filter((p) => p.part === part).flatMap((p) => p.questions.map((q) => Number.parseInt(q.number, 10))))]
    expect(numbers('Medical')).toEqual(Array.from({ length: 21 }, (_, i) => i + 1))
    expect(numbers('Dental')).toEqual(Array.from({ length: 23 }, (_, i) => i + 1))
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(QUESTIONS.length)
  })

  it('open on, and point out, only answers they offer', () => {
    for (const q of QUESTIONS) {
      const offered = q.choices.map((c) => c.value)
      expect(offered).toEqual(expect.arrayContaining([...q.notice, ...(q.opensOn === null ? [] : [q.opensOn])]))
    }
  })
})

describe('the form in English', () => {
  it('has a wording for everything the Vietnamese says, and nothing left over', () => {
    expect(Object.keys(WORDINGS)).toEqual(QUESTIONS.map((q) => q.id))
    for (const q of QUESTIONS) expect([q.id, WORDINGS[q.id]?.[2] !== undefined, WORDINGS[q.id]?.[3] !== undefined]).toEqual([q.id, q.detail !== null, q.hint !== null])
    const values = new Set(QUESTIONS.flatMap((q) => [...q.choices, ...q.options].map((o) => o.value)))
    expect(new Set(Object.keys(LABELS))).toEqual(values)
    expect(Object.keys(PAGE_TITLES)).toEqual(PAGES.map((p) => p.title))
  })

  it('changes only words: the same questions, answers and flags', () => {
    const bones = (language: 'en' | 'vi') => pagesIn(PAPER, language).map((p) => p.questions.map((q) => [q.id, q.number, q.opensOn, q.notice, q.isPrivate, q.choices.map((c) => c.value), q.options.map((o) => o.value)]))
    expect(bones('en')).toEqual(bones('vi'))
    expect(JSON.stringify(pagesIn(PAPER, 'en'))).not.toMatch(/[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i)
  })
})

describe('cleanAnswers', () => {
  it('drops what was typed under "Có" once the answer is "Không"', () => {
    expect(cleanAnswers({ m12: say('No', 'nổi mẩn', ['Penicillin']) })).toEqual({ answers: { m12: say('No') } })
    expect(cleanAnswers({ m1: say('No', ' mệt ') })).toEqual({ answers: { m1: say('No', 'mệt') } })
  })

  it('names the question whose answer is not on the form', () => {
    expect(cleanAnswers({ m99: say('Yes') })).toEqual({ wrong: 'm99' })
    expect(cleanAnswers({ m7: say('InPerson') })).toEqual({ wrong: 'm7' })
    expect(cleanAnswers({ m12: say('Yes', '', ['Morphine']) })).toEqual({ wrong: 'm12' })
  })
})

describe('progress', () => {
  it('counts 44, question 18 once, and never waits for the one that may be empty', () => {
    expect(progressOf({})).toEqual({ answered: 0, total: 44 })
    expect(progressOf({ m18a: say('No') }).answered).toBe(0)
    expect(progressOf({ m18a: say('No'), m18b: say('No') }).answered).toBe(1)
    expect(missingAnswers(allNo())).toEqual([])
    expect(progressOf(allNo()).answered).toBe(44)
  })
})

describe('a list the clinic made itself', () => {
  const ENGLISH = { text: null, short: null, detail: null, hint: null, options: {} }
  const made = (id: string, number: string, more: object) => ({
    id, number, text: `${id}?`, short: id, hint: null, choices: [{ value: 'Yes', label: 'Có' }, { value: 'No', label: 'Không' }], opensOn: 'Yes', options: [], detail: 'Mô tả', notice: ['Yes'], isPrivate: false, record: null, en: ENGLISH, ...more,
  })
  const OWN: QuestionSet = { version: 2, pages: [{ part: 'Medical', title: 'Xương', titleEn: null, questions: [
    made('q2-1', '1', { short: 'Loãng xương', record: { field: 'conditions' }, en: { ...ENGLISH, text: 'Do you have osteoporosis?' } }),
    made('q2-2', '2', { short: 'Dị ứng kim loại', record: { field: 'allergies' }, options: [{ value: 'v2-1', label: 'Niken' }, { value: 'v2-2', label: 'Crom' }] }),
  ] }] }

  it('is checked, counted and read by its own questions', () => {
    expect(rules.cleanAnswers(OWN, { m7: say('Yes') })).toEqual({ wrong: 'm7' })
    expect(rules.missingAnswers(OWN, { 'q2-1': say('Yes') })).toEqual(['q2-2'])
    expect(rules.progressOf(OWN, { 'q2-1': say('Yes') })).toEqual({ answered: 1, total: 2 })
    expect(rules.linesOf(OWN, { 'q2-2': say('Yes', '', ['v2-1']) }, 'vi')).toMatchObject([{ number: '1', said: '' }, { number: '2', short: 'Dị ứng kim loại', said: 'Có: Niken', noted: true }])
  })

  it('goes into the record under its short name', () => {
    expect(rules.healthAfter(EMPTY, OWN, { 'q2-1': say('Yes', 'từ 2020'), 'q2-2': say('Yes', 'đồng hồ', ['v2-1']) }).health)
      .toEqual({ allergies: 'Dị ứng kim loại: Niken, đồng hồ', medications: 'Không', conditions: 'Loãng xương: từ 2020' })
    expect(rules.healthAfter(EMPTY, OWN, { 'q2-1': say('No'), 'q2-2': say('Yes') }).health).toMatchObject({ allergies: 'Dị ứng kim loại', conditions: 'Không' })
  })

  it('reads in Vietnamese where nobody wrote the English, and keeps to itself what it puts in the record', () => {
    const [page] = pagesIn(OWN, 'en')
    expect(page).toMatchObject({ title: 'Xương', questions: [{ text: 'Do you have osteoporosis?', short: 'Do you have osteoporosis?' }, { text: 'q2-2?', short: 'Dị ứng kim loại' }] })
    expect(page?.questions[1]?.choices).toEqual([{ value: 'Yes', label: 'Yes' }, { value: 'No', label: 'No' }])
    expect(page?.questions[1]?.options[0]?.label).toBe('Niken')
    for (const q of [...pagesIn(OWN, 'vi'), ...pagesIn(PAPER, 'en')].flatMap((p) => p.questions)) expect(Object.keys(q)).not.toEqual(expect.arrayContaining(['record']))
  })
})

describe('the health record after the form', () => {
  it('a healthy patient: "Không" three times', () => {
    expect(healthAfter(EMPTY, allNo())).toEqual({ allergies: 'Không', medications: 'Không', conditions: 'Không' })
  })

  it('takes the allergies, medicines and conditions, in the patient\'s words', () => {
    const after = healthAfter(EMPTY, allNo({
      m3: say('Yes', 'Amlodipine 5mg'), m7: say('Yes', 'từ năm 2023'), m10: say('Yes', 'Gút', ['Asthma']), m12: say('Yes', '', ['Penicillin']),
      m13: say('Yes', '', ['Insulin']), m15: say('Yes', 'Tôm, cua'), m18a: say('Yes'), d21: say('Yes', 'tim đập nhanh'),
    }))
    expect(after).toEqual({
      allergies: 'Penicillin; Tôm, cua; Thuốc tê: tim đập nhanh', medications: 'Amlodipine 5mg; Insulin', conditions: 'Cao huyết áp: từ năm 2023; Hen suyễn; Gút; Đang mang thai',
    })
  })

  it('a "Có" with nothing more is still a warning', () => {
    expect(healthAfter(EMPTY, allNo({ m12: say('Yes'), m15: say('Yes'), m3: say('Yes') }))).toMatchObject({
      allergies: 'Dị ứng thuốc, chưa nói rõ; Dị ứng khác, chưa nói rõ', medications: 'Đang dùng thuốc, chưa nói rõ',
    })
  })

  it('keeps what staff wrote, adds after it, and says nothing twice', () => {
    const typed = { allergies: 'Latex', medications: 'None', conditions: 'hen suyễn' }
    const answers = allNo({ m12: say('Yes', '', ['Penicillin']), m15: say('Yes', 'Tôm; cua'), m10: say('Yes', '', ['Asthma']) })
    const once = healthAfter(typed, answers)
    expect(once).toEqual({ allergies: 'Latex; Penicillin; Tôm; cua', medications: 'None', conditions: 'hen suyễn' })
    expect(healthAfter(once, answers)).toEqual(once)
    expect(healthAfter(typed, allNo())).toEqual(typed)
  })

  it('an allergy is never lost because staff once wrote the opposite', () => {
    const after = healthAfter({ ...EMPTY, allergies: 'Không dị ứng aspirin' }, allNo({ m12: say('Yes', '', ['Aspirin']) }))
    expect(after.allergies).toBe('Không dị ứng aspirin; Aspirin')
  })

  it('never copies HIV, mental health or addiction', () => {
    const after = healthAfter(EMPTY, allNo({ m8: say('Yes', 'từ 2019'), m16: say('Yes', 'trầm cảm'), m17: say('Yes') }))
    expect(after).toEqual({ allergies: 'Không', medications: 'Không', conditions: 'Không' })
  })
})

describe('the form filled in again', () => {
  /** The paper with some of its questions written another way; null takes one off the list. */
  const changed = (but: Record<string, object | null>): QuestionSet => ({
    version: 2, pages: PAPER.pages.map((p) => ({ ...p, questions: p.questions.filter((q) => but[q.id] !== null).map((q) => ({ ...q, ...but[q.id] })) })),
  })
  const LAST = allNo({ m3: say('Yes', 'Amlodipine 5mg'), m8: say('InPerson'), m12: say('Yes', '', ['Penicillin', 'Aspirin']), m18a: say('Yes', '3 tháng'), d23: say(null, 'Răng trắng hơn') })

  describe('starts with last time\'s answers', () => {
    it('all of them, except the private ones', () => {
      const start = rules.carriedOver(PAPER, LAST, PAPER)
      expect(start).toMatchObject({ m3: say('Yes', 'Amlodipine 5mg'), m7: say('No'), m12: say('Yes', '', ['Penicillin', 'Aspirin']), d23: say(null, 'Răng trắng hơn') })
      expect(rules.missingAnswers(PAPER, start)).toEqual(['m8', 'm16', 'm17'])
    })

    it('but asks afresh where the question or a ticked answer now says something else, or has become private', () => {
      const relabelled = PAPER.pages[2]!.questions[0]!.options.map((o) => (o.value === 'Aspirin' ? { ...o, label: 'Aspirin và Ibuprofen' } : o))
      const now = changed({ m3: { text: 'Bạn có đang dùng thuốc chống đông không?' }, m7: { isPrivate: true }, m12: { options: relabelled }, m9: null })
      const start = rules.carriedOver(PAPER, LAST, now)
      expect(rules.missingAnswers(now, start)).toEqual(['m3', 'm7', 'm8', 'm12', 'm16', 'm17'])
      expect(start['m9']).toBeUndefined()
      expect(rules.carriedOver(PAPER, { m12: say('Yes', '', ['Penicillin']) }, now)).toEqual({ m12: say('Yes', '', ['Penicillin']) })
    })
  })

  describe('and the health record', () => {
    const first = rules.healthAfter({ allergies: 'Latex', medications: null, conditions: null }, PAPER, LAST)
    const again = (now: QuestionSet, answers: Answers, before = first.health) => rules.healthAfter(before, now, answers, first.added)

    it('says what the patient says now, and keeps what staff wrote', () => {
      expect(first.health).toEqual({ allergies: 'Latex; Penicillin; Aspirin', medications: 'Amlodipine 5mg', conditions: 'Đang mang thai: 3 tháng' })
      expect(again(PAPER, allNo({ m3: say('Yes', 'Losartan 50mg') })).health).toEqual({ allergies: 'Latex', medications: 'Losartan 50mg', conditions: 'Không' })
      expect(again(PAPER, LAST).health).toEqual(first.health)
    })

    it('keeps what staff added or changed since the first form', () => {
      const since = { allergies: 'Latex; Penicillin; Aspirin; Tôm', medications: 'Amlodipine 10mg', conditions: 'Đang mang thai: 3 tháng; Hen suyễn' }
      expect(again(PAPER, allNo(), since).health).toEqual({ allergies: 'Latex; Tôm', medications: 'Amlodipine 10mg', conditions: 'Hen suyễn' })
    })

    it('never takes out a warning staff wrote themselves, though the form said the same', () => {
      const typed = rules.healthAfter({ allergies: 'penicillin', medications: null, conditions: null }, PAPER, allNo({ m12: say('Yes', '', ['Penicillin']) }))
      expect(typed.health.allergies).toBe('penicillin')
      expect(rules.healthAfter(typed.health, PAPER, allNo(), typed.added).health.allergies).toBe('penicillin')
    })

    it('keeps what was said to a question that is not asked any more, for as long as it is not', () => {
      const without = changed({ m12: null, m18a: { record: null } })
      const second = again(without, allNo())
      expect(second.health).toEqual({ allergies: 'Latex; Penicillin; Aspirin', medications: 'Không', conditions: 'Đang mang thai: 3 tháng' })
      expect(rules.healthAfter(second.health, PAPER, allNo(), second.added).health).toEqual({ allergies: 'Latex', medications: 'Không', conditions: 'Không' })
    })
  })

  it('shows what is different from last time, and only that', () => {
    const now = changed({ m9: null, m11: { id: 'q2-1', text: 'Bạn có loãng xương không?', short: 'Loãng xương' }, d16: { id: 'q2-2', short: 'Khô mắt' } })
    const answers = { ...LAST, m3: say('Yes', 'Losartan 50mg'), m18a: say('No'), m8: say('No'), d23: say(null), 'q2-1': say('Yes'), 'q2-2': say('No') }
    expect(rules.changesOf({ set: PAPER, answers: LAST }, { set: now, answers }, 'vi')).toEqual([
      { part: 'Medical', number: '3', short: 'Đang dùng thuốc', was: 'Có: Amlodipine 5mg', now: 'Có: Losartan 50mg', isPrivate: false },
      { part: 'Medical', number: '8', short: 'HIV/AIDS', was: 'Nói riêng với bác sĩ', now: 'Không', isPrivate: true },
      { part: 'Medical', number: '11', short: 'Loãng xương', was: null, now: 'Có', isPrivate: false },
      { part: 'Medical', number: '18a', short: 'Đang mang thai', was: 'Có: 3 tháng', now: 'Không', isPrivate: false },
      { part: 'Dental', number: '23', short: 'Muốn thay đổi', was: 'Răng trắng hơn', now: '', isPrivate: false },
    ])
    expect(rules.changesOf({ set: PAPER, answers: LAST }, { set: PAPER, answers: LAST }, 'vi')).toEqual([])
  })
})
