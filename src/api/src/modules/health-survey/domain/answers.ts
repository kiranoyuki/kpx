/** Reading a patient's answers: what is missing, how far they are, and what the clinic's own health record should say. */

import type { Language } from '../../../shared/errors/catalogue.js'
import { pagesIn } from './english.js'
import { QUESTIONS, type Page, type Question } from './questions.js'

export interface Answer { choice: string | null; options: string[]; detail: string }
export type Answers = Record<string, Answer>

const BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]))
const isWritten = (q: Question): boolean => q.choices.length === 0

/**
 * The answers as they are kept, or the question whose answer the form does not
 * offer. What was typed under "Có" goes when the answer becomes "Không".
 */
export function cleanAnswers(given: Answers): { answers: Answers } | { wrong: string } {
  const answers: Answers = {}
  for (const [id, a] of Object.entries(given)) {
    const q = BY_ID.get(id)
    if (q === undefined || (a.choice !== null && !q.choices.some((c) => c.value === a.choice))) return { wrong: id }
    if (a.options.some((o) => !q.options.some((x) => x.value === o))) return { wrong: id }
    const open = isWritten(q) || (a.choice !== null && a.choice === q.opensOn)
    const detail = open && q.detail !== null ? a.detail.trim() : ''
    if (a.choice === null && detail === '') continue
    answers[id] = { choice: a.choice, options: open ? q.options.map((o) => o.value).filter((v) => a.options.includes(v)) : [], detail }
  }
  return { answers }
}

/** The questions still without an answer. A written one may stay empty. */
export const missingAnswers = (answers: Answers): string[] =>
  QUESTIONS.filter((q) => !isWritten(q) && (answers[q.id]?.choice ?? null) === null).map((q) => q.id)

const paperNumber = (id: string): string => id.replace(/[ab]$/, '')
const NUMBERS = [...new Set(QUESTIONS.map((q) => paperNumber(q.id)))]

/** How many of the paper's 44 are done; one that may stay empty counts once all the others are. */
export function progressOf(answers: Answers): { answered: number; total: number } {
  const missing = new Set(missingAnswers(answers).map(paperNumber))
  const written = QUESTIONS.filter(isWritten).map((q) => q.id)
  const answered = NUMBERS.filter((n) => !missing.has(n) && (missing.size === 0 || !written.includes(n) || answers[n] !== undefined)).length
  return { answered, total: NUMBERS.length }
}

/** One line of the signed form, in the patient's words, for staff to read. */
export interface AnswerLine {
  part: Page['part']
  number: string
  question: string
  short: string
  /** "Có: Penicillin"; empty when a question that may stay empty was. */
  said: string
  /** What there is beyond the plain answer: "Penicillin", "Hơn 1 năm". */
  detail: string
  /** Worth the doctor's attention. */
  noted: boolean
  /** Asked to describe it, and did not. */
  unclear: boolean
  /** They would rather say it than write it. */
  inPerson: boolean
  isPrivate: boolean
}

/** In the reader's language, whichever one it was signed in. What the patient typed stays as they typed it. */
export function linesOf(answers: Answers, language: Language): AnswerLine[] {
  return pagesIn(language).flatMap((page) => page.questions.map((q): AnswerLine => {
    const a = answers[q.id]
    const label = q.choices.find((c) => c.value === a?.choice)?.label ?? ''
    const more = [...q.options.filter((o) => a?.options.includes(o.value)).map((o) => o.label), a?.detail ?? ''].filter((x) => x !== '').join(', ')
    return {
      part: page.part, number: q.number, question: q.text, short: q.short, isPrivate: q.isPrivate,
      said: [label, more].filter((x) => x !== '').join(': '),
      detail: more !== '' || a?.choice === 'Yes' || a?.choice === 'No' ? more : label,
      noted: isWritten(q) ? more !== '' : a?.choice != null && q.notice.includes(a.choice),
      unclear: a?.choice != null && a.choice === q.opensOn && (q.detail !== null || q.options.length > 0) && more === '',
      inPerson: a?.choice === 'InPerson',
    }
  }))
}

export interface HealthText { allergies: string | null; medications: string | null; conditions: string | null }

/**
 * The clinic's own record after this form. What staff wrote stays, and what the
 * patient adds goes after it. The private answers (HIV, mental health,
 * addiction) are never copied: that record is on every page.
 */
export function healthAfter(before: HealthText, answers: Answers): HealthText {
  const yes = (id: string): Answer | undefined => (answers[id]?.choice === 'Yes' ? answers[id] : undefined)
  const chosen = (id: string): string[] => (yes(id)?.options ?? []).map((v) => BY_ID.get(id)?.options.find((o) => o.value === v)?.label ?? v)
  /** "Cao huyết áp: từ năm 2023". */
  const named = (id: string, name = BY_ID.get(id)?.short ?? id): string[] => {
    const a = yes(id)
    return a === undefined ? [] : [a.detail === '' ? name : `${name}: ${a.detail}`]
  }
  const typed = (id: string, unclear: string): string[] => (yes(id) === undefined ? [] : [yes(id)?.detail || unclear])
  const listed = (id: string, unclear: string): string[] => {
    const all = [...chosen(id), yes(id)?.detail ?? ''].filter((x) => x !== '')
    return yes(id) !== undefined && all.length === 0 ? [unclear] : all
  }
  return {
    allergies: joined(before.allergies, [...listed('m12', 'Dị ứng thuốc, chưa nói rõ'), ...typed('m15', 'Dị ứng khác, chưa nói rõ'), ...named('d21', 'Thuốc tê')]),
    medications: joined(before.medications, [...typed('m3', 'Đang dùng thuốc, chưa nói rõ'), ...listed('m13', 'Nhóm thuốc chưa nói rõ')]),
    conditions: joined(before.conditions, [
      ...named('m4'), ...named('m5'), ...named('m7'), ...named('m9'), ...listed('m10', 'Bệnh từng mắc, chưa nói rõ'), ...named('m11'), ...named('m14'), ...named('m18a'), ...named('m18b'),
    ]),
  }
}

/** The ways staff write "nothing": the same list as the clinic app's `allergyOf`. */
const NOTHING = /^(none|none known|no|nil|không|không có|chưa ghi nhận)?[\s.]*$/i

function joined(before: string | null, said: string[]): string {
  const kept = before?.trim() ?? ''
  if (NOTHING.test(kept)) return said.join('; ') || kept || 'Không'
  // Left out only when it is there word for word: "Không dị ứng aspirin" also has "aspirin" in it.
  const parts = (text: string): string[] => text.toLowerCase().split(';').map((p) => p.trim())
  const known = new Set(parts(kept))
  return [kept, ...said.filter((s) => !parts(s).every((p) => known.has(p)))].join('; ')
}
