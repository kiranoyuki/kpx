/**
 * "Câu hỏi tiền sử": the doctor or the manager writes what new patients are
 * asked. What they apply is a new version of the whole form. Forms opened from
 * then on ask it; one a patient has in hand, and every signed one, keep theirs.
 *
 * | Code                       | Field                            | Status |
 * |----------------------------|----------------------------------|--------|
 * | `HEALTH_QUESTIONS_CHANGED` | `from`                           | 409    |
 * | `HEALTH_QUESTIONS_NONE`    | `pages`                          | 422    |
 * | `HEALTH_QUESTION_UNKNOWN`  | the question                     | 422    |
 * | `HEALTH_QUESTION_NO_ITEMS` | the question, `items` of a new one | 422  |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, unprocessable } from '../../shared/errors/AppError.js'
import { designed, draftOf, type DraftPage } from './domain/design.js'
import { insertQuestions, newestQuestions } from './health-survey.repository.js'

export function readQuestions(tx: Transactor): { version: number; pages: ReturnType<typeof draftOf> } {
  return tx.read((t) => {
    const set = newestQuestions(t)
    return { version: set.version, pages: draftOf(set) }
  })
}

export interface ApplyQuestionsInput {
  /** The version that was changed. */
  from: number
  pages: DraftPage[]
}

export function applyQuestions({ input, tx, clock, staffId }: { input: ApplyQuestionsInput; tx: Transactor; clock: Clock; staffId: string }): { version: number } {
  return tx.write((t) => {
    const now = newestQuestions(t)
    if (now.version !== input.from) throw conflict('HEALTH_QUESTIONS_CHANGED', undefined, 'from')
    const made = designed(now, input.pages, now.version + 1)
    if ('refused' in made) throw unprocessable(made.refused, undefined, made.field)
    insertQuestions(t, made, staffId, clock.now())
    return { version: made.version }
  })
}
