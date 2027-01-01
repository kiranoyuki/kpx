/** Reading the form while it is filled in: what is left, and what to show again before signing. */

import type { SurveyAnswer, SurveyAnswers, SurveyPage, SurveyQuestion } from '../../api'

export const EMPTY: SurveyAnswer = { choice: null, options: [], detail: '' }

const isWritten = (q: SurveyQuestion): boolean => q.choices.length === 0
export const isLeft = (q: SurveyQuestion, answers: SurveyAnswers): boolean => !isWritten(q) && (answers[q.id]?.choice ?? null) === null

type Placed = SurveyQuestion & { part: string }
/** 18a and 18b are the paper's question 18. */
const paper = (q: Placed): string => q.part + q.number.replace(/[ab]$/, '')
const placed = (pages: SurveyPage[]): Placed[] => pages.flatMap((p) => p.questions.map((q) => ({ ...q, part: p.part })))

export function progressOf(pages: SurveyPage[], answers: SurveyAnswers): { answered: number; total: number } {
  const all = placed(pages)
  const left = new Set(all.filter((q) => isLeft(q, answers)).map(paper))
  // One that may stay empty counts with the last of the others.
  const empty = new Set(all.filter((q) => isWritten(q) && (answers[q.id]?.detail ?? '').trim() === '' && left.size > 0).map(paper))
  const numbers = [...new Set(all.map(paper))]
  return { answered: numbers.filter((n) => !left.has(n) && !empty.has(n)).length, total: numbers.length }
}

/** What the doctor will look at: an answer worth noticing, or something written. */
export const isNoted = (q: SurveyQuestion, answers: SurveyAnswers): boolean => {
  const a = answers[q.id]
  return a !== undefined && (isWritten(q) ? a.detail.trim() !== '' : a.choice !== null && q.notice.includes(a.choice))
}

const moreOf = (q: SurveyQuestion, a: SurveyAnswer): string =>
  (isWritten(q) || a.choice === q.opensOn ? [...q.options.filter((o) => a.options.includes(o.value)).map((o) => o.label), a.detail.trim()] : []).filter((x) => x !== '').join(', ')
const labelOf = (q: SurveyQuestion, a: SurveyAnswer): string => q.choices.find((c) => c.value === a.choice)?.label ?? ''

/** The answer in words, without repeating a plain "Có". */
export function wordsOf(q: SurveyQuestion, a: SurveyAnswer = EMPTY): string {
  const more = moreOf(q, a)
  return more !== '' ? more : a.choice === 'Yes' || a.choice === 'No' ? '' : labelOf(q, a)
}

/** The whole answer: "Có: Penicillin". */
export const saidOf = (q: SurveyQuestion, a: SurveyAnswer = EMPTY): string => [labelOf(q, a), moreOf(q, a)].filter((x) => x !== '').join(': ')

/** What they said last time, where it is not what they say now; null where it is, or where they were not asked. */
export function saidBefore(q: SurveyQuestion, now: SurveyAnswer | undefined, before: SurveyAnswers): string | null {
  const last = before[q.id]
  return last === undefined || saidOf(q, last) === saidOf(q, now) ? null : saidOf(q, last)
}
