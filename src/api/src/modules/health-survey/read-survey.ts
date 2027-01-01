/** "Phiếu khai tiền sử" on the patient's page: the last form they signed, or how far the one that is open has got. */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import type { Language } from '../../shared/errors/catalogue.js'
import { clinicDateOf, clinicTimeOf, instantOfStored } from '../../shared/time.js'
import { linesOf, type AnswerLine } from './domain/answers.js'
import { answersOf, questionsOn, signedSurvey } from './health-survey.repository.js'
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
  lines: AnswerLine[]
  review: { by: string; date: string; time: string } | null
}

export function readSurvey(tx: Transactor, clock: Clock, personId: string, language: Language): { state: SurveyState | null; signed: SignedForm | null } {
  return tx.read((t) => {
    const state = surveyState(t, personId, clock.now())
    const s = signedSurvey(t, personId)
    if (s === undefined) return { state, signed: null }
    const signedAt = instantOfStored(s.signed_at)
    const reviewedAt = s.reviewed_at === null ? null : instantOfStored(s.reviewed_at)
    return {
      state,
      signed: {
        id: s.id, signedDate: clinicDateOf(signedAt), signedTime: clinicTimeOf(signedAt), signer: s.signer, signerName: s.signer_name, signature: s.signature,
        detailsNote: s.details_note, lines: linesOf(questionsOn(t, s), answersOf(s), language), signedIn: s.language,
        review: reviewedAt === null ? null : { by: s.reviewer ?? '', date: clinicDateOf(reviewedAt), time: clinicTimeOf(reviewedAt) },
      },
    }
  })
}
