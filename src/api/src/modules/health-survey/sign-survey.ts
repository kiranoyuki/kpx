/**
 * The patient signs: the form is closed for good, and the clinic's own health
 * record takes in their allergies, medicines and conditions, so the red
 * warnings show from that moment. A form filled in again takes the place of
 * what the last one wrote there. One write: signed with the record and its
 * trail row (rule 127), or not signed.
 *
 * | Code                            | Field        | Status |
 * |---------------------------------|--------------|--------|
 * | `HEALTH_SURVEY_ANSWER_UNKNOWN`  | the question | 422    |
 * | `HEALTH_SURVEY_INCOMPLETE`      | the question | 422    |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { unprocessable } from '../../shared/errors/AppError.js'
import type { Language } from '../../shared/errors/catalogue.js'
import type { Ids } from '../../shared/ids.js'
import { healthOf } from '../people/people.repository.js'
import { writeHealth } from '../people/save-health.js'
import { healthAfter, missingAnswers, type Answers } from './domain/answers.js'
import { offeredAnswers } from './fill-survey.js'
import { findOpenSurvey } from './find-open-survey.js'
import { addedBy, keepAdded, questionsOn, signedSurvey, signRow } from './health-survey.repository.js'

export interface SignSurveyInput {
  answers: Answers
  /** What the patient says is wrong in their name, birth date or phone. */
  detailsNote: string | null
  signer: 'Patient' | 'Guardian'
  signerName: string | null
  signature: string
  /** The wording they had in front of them. */
  language: Language
}

export function signSurvey({ code, input, tx, clock, ids }: { code: string; input: SignSurveyInput; tx: Transactor; clock: Clock; ids: Ids }): { signed: true } {
  return tx.write((t) => {
    const at = clock.now()
    const survey = findOpenSurvey(t, code, at)
    const set = questionsOn(t, survey)
    const answers = offeredAnswers(set, input.answers)
    const [missing] = missingAnswers(set, answers)
    if (missing !== undefined) throw unprocessable('HEALTH_SURVEY_INCOMPLETE', undefined, missing)
    const last = signedSurvey(t, survey.person_id)
    signRow(t, survey.id, { ...input, answers, at })

    const before = healthOf(t, survey.patient_id)
    const was = { allergies: before?.allergies ?? null, medications: before?.current_medications ?? null, conditions: before?.medical_conditions ?? null }
    const { health, added } = healthAfter(was, set, answers, last === undefined ? [] : addedBy(t, last))
    keepAdded(t, survey.id, added)
    // The patient is who said it, so the entry is theirs.
    writeHealth(t, { patientId: survey.patient_id, ...health, by: survey.person_id, at, ids, summary: 'Health record, from the form the patient signed' })
    return { signed: true as const }
  })
}
