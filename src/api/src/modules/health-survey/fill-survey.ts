/** The patient's side of the form before it is signed: opening it, and keeping the answers as they go. */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { unprocessable } from '../../shared/errors/AppError.js'
import type { Language } from '../../shared/errors/catalogue.js'
import { clinicDateOf } from '../../shared/time.js'
import { cleanAnswers, progressOf, type Answers } from './domain/answers.js'
import { pagesIn } from './domain/english.js'
import type { Page, QuestionSet } from './domain/questions.js'
import { findOpenSurvey } from './find-open-survey.js'
import { answersOf, formPerson, keepAnswers, questionsOn } from './health-survey.repository.js'

export interface SurveyForm {
  patient: { fullName: string; phone: string; dateOfBirth: string | null; doctor: string | null }
  /** The clinic's day, for the line under the signature. */
  today: string
  pages: readonly Page[]
  answers: Answers
}

export function getSurveyForm(tx: Transactor, clock: Clock, code: string, language: Language): SurveyForm {
  const now = clock.now()
  return tx.read((t) => {
    const survey = findOpenSurvey(t, code, now)
    const p = formPerson(t, survey.person_id)
    return {
      patient: { fullName: p?.full_name ?? '', phone: p?.phone ?? '', dateOfBirth: p?.date_of_birth ?? null, doctor: p?.doctor ?? null },
      today: clinicDateOf(now), pages: pagesIn(questionsOn(t, survey), language), answers: answersOf(survey),
    }
  })
}

/** The answers the form offers, or a refusal naming the question. */
export function offeredAnswers(set: QuestionSet, given: Answers): Answers {
  const read = cleanAnswers(set, given)
  if ('wrong' in read) throw unprocessable('HEALTH_SURVEY_ANSWER_UNKNOWN', undefined, read.wrong)
  return read.answers
}

export function saveAnswers({ code, answers, tx, clock }: { code: string; answers: Answers; tx: Transactor; clock: Clock }): { answered: number; total: number } {
  return tx.write((t) => {
    const survey = findOpenSurvey(t, code, clock.now())
    const set = questionsOn(t, survey)
    const kept = offeredAnswers(set, answers)
    keepAnswers(t, survey.id, kept)
    return progressOf(set, kept)
  })
}
