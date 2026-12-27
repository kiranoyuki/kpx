import { describe, expect, it } from 'vitest'

import { cleanAnswers, healthAfter, missingAnswers, progressOf, type Answer, type Answers } from './answers.js'
import { LABELS, PAGE_TITLES, pagesIn, WORDINGS } from './english.js'
import { PAGES, QUESTIONS } from './questions.js'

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
    const bones = (language: 'en' | 'vi') => pagesIn(language).map((p) => p.questions.map((q) => [q.id, q.number, q.opensOn, q.notice, q.isPrivate, q.choices.map((c) => c.value), q.options.map((o) => o.value)]))
    expect(bones('en')).toEqual(bones('vi'))
    expect(JSON.stringify(pagesIn('en'))).not.toMatch(/[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i)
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
