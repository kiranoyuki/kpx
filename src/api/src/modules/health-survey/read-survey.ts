/** "Phiếu khai tiền sử" on the patient's page: the last form they signed, what changed since the one before, and how far an open one has got. */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound } from '../../shared/errors/AppError.js'
import type { Language } from '../../shared/errors/catalogue.js'
import { clinicDateOf, clinicTimeOf, instantOfStored } from '../../shared/time.js'
import { changesOf, linesOf, progressOf, type AnswerLine, type Change } from './domain/answers.js'
import { answersOf, questionsOn, signedSurveyById, signedSurveys, type SignedRow } from './health-survey.repository.js'
import { surveyState, type SurveyState } from './survey-state.js'

export interface SignedForm {
  id: string
  signedDate: string
  signedTime: string
  signer: string
  signerName: string | null
  signature: string
  /** The language it was in when they signed. */
  signedIn: string
  detailsNote: string | null
  /** How many questions it asked, as the patient counted them. */
  questions: number
  lines: AnswerLine[]
  review: { by: string; date: string; time: string } | null
  /** What is different from the form before it; null on a first form. */
  before: { date: string; changes: Change[] } | null
}

/** A form in the list of all of them. */
export interface FormTime { id: string; date: string; time: string; signer: string; signerName: string | null }

const whenOf = (stored: string) => ({ date: clinicDateOf(instantOfStored(stored)), time: clinicTimeOf(instantOfStored(stored)) })

function formOf(t: Tx, s: SignedRow, last: SignedRow | undefined, language: Language): SignedForm {
  const now = { set: questionsOn(t, s), answers: answersOf(s) }
  const at = whenOf(s.signed_at)
  return {
    id: s.id, signedDate: at.date, signedTime: at.time, signer: s.signer, signerName: s.signer_name, signature: s.signature,
    detailsNote: s.details_note, questions: progressOf(now.set, now.answers).total, lines: linesOf(now.set, now.answers, language), signedIn: s.language,
    review: s.reviewed_at === null ? null : { by: s.reviewer ?? '', ...whenOf(s.reviewed_at) },
    before: last === undefined ? null : { date: whenOf(last.signed_at).date, changes: changesOf({ set: questionsOn(t, last), answers: answersOf(last) }, now, language) },
  }
}

export function readSurvey(tx: Transactor, clock: Clock, personId: string, language: Language): { state: SurveyState | null; signed: SignedForm | null; forms: FormTime[] } {
  return tx.read((t) => {
    const [now, last, ...older] = signedSurveys(t, personId)
    return {
      state: surveyState(t, personId, clock.now()),
      signed: now === undefined ? null : formOf(t, now, last, language),
      forms: [now, last, ...older].filter((s) => s !== undefined).map((s) => ({ id: s.id, ...whenOf(s.signed_at), signer: s.signer, signerName: s.signer_name })),
    }
  })
}

/** An earlier form, as it was signed. */
export function readForm(tx: Transactor, id: string, language: Language): SignedForm {
  return tx.read((t) => {
    const form = signedSurveyById(t, id)
    if (form === undefined) throw notFound('NOT_FOUND')
    return formOf(t, form, undefined, language)
  })
}
