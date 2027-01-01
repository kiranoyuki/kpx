/** Reading a patient's answers: what is missing, how far they are, and what the clinic's own health record should say. */

import type { Language } from '../../../shared/errors/catalogue.js'
import { pagesIn } from './english.js'
import type { HealthField, KeptQuestion, Page, Question, QuestionSet } from './questions.js'

export interface Answer { choice: string | null; options: string[]; detail: string }
export type Answers = Record<string, Answer>

type Placed = KeptQuestion & { part: Page['part'] }
const questionsOf = (set: QuestionSet): Placed[] => set.pages.flatMap((p) => p.questions.map((q) => ({ ...q, part: p.part })))
const isWritten = (q: Question): boolean => q.choices.length === 0

/**
 * The answers as they are kept, or the question whose answer the form does not
 * offer. What was typed under "Có" goes when the answer becomes "Không".
 */
export function cleanAnswers(set: QuestionSet, given: Answers): { answers: Answers } | { wrong: string } {
  const asked = new Map(questionsOf(set).map((q) => [q.id, q]))
  const answers: Answers = {}
  for (const [id, a] of Object.entries(given)) {
    const q = asked.get(id)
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
export const missingAnswers = (set: QuestionSet, answers: Answers): string[] =>
  questionsOf(set).filter((q) => !isWritten(q) && (answers[q.id]?.choice ?? null) === null).map((q) => q.id)

/** 18a and 18b are the paper's question 18. */
const paperNumber = (q: Placed): string => q.part + q.number.replace(/[ab]$/, '')

/** How many questions the form has, and how many are done; one that may stay empty counts once all the others are. */
export function progressOf(set: QuestionSet, answers: Answers): { answered: number; total: number } {
  const all = questionsOf(set)
  const missing = new Set(missingAnswers(set, answers))
  const left = new Set(all.filter((q) => missing.has(q.id) || (missing.size > 0 && isWritten(q) && answers[q.id] === undefined)).map(paperNumber))
  const numbers = new Set(all.map(paperNumber))
  return { answered: numbers.size - left.size, total: numbers.size }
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
export function linesOf(set: QuestionSet, answers: Answers, language: Language): AnswerLine[] {
  return pagesIn(set, language).flatMap((page) => page.questions.map((q): AnswerLine => {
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

export type HealthText = Record<HealthField, string | null>

/** What the answers say for the clinic's own record, in the order they were asked. */
function saidFor(set: QuestionSet, answers: Answers): Array<{ id: string; field: HealthField; words: string }> {
  return questionsOf(set).flatMap((q) => {
    const a = answers[q.id]
    if (q.record === null || q.isPrivate || a?.choice !== 'Yes') return []
    const { field, alone, name = q.short, unclear = `${q.short}, chưa nói rõ` } = q.record
    const said = [...q.options.filter((o) => a.options.includes(o.value)).map((o) => o.label), a.detail].filter((x) => x !== '')
    const words = alone === true ? (said.length === 0 ? [unclear] : said) : [said.length === 0 ? name : `${name}: ${said.join(', ')}`]
    return words.map((w) => ({ id: q.id, field, words: w }))
  })
}

/**
 * The clinic's own record after this form. What staff wrote stays, and what the
 * patient adds goes after it. The private answers (HIV, mental health,
 * addiction) are never copied: that record is on every page.
 */
export function healthAfter(before: HealthText, set: QuestionSet, answers: Answers): HealthText {
  const said = saidFor(set, answers)
  const after = (field: HealthField) => joined(before[field], said.filter((s) => s.field === field).map((s) => s.words))
  return { allergies: after('allergies'), medications: after('medications'), conditions: after('conditions') }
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
