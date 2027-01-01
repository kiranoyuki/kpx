/** What the card on "Hôm nay" says about the form. */

import type { Tx } from '@kpx/db'

import { clinicDateOf, clinicTimeOf, instantOfStored, type Instant } from '../../shared/time.js'
import { daySpan } from '../desk/clinic-day.js'
import { progressOf } from './domain/answers.js'
import { isOpen } from './find-open-survey.js'
import { answersOf, latestSurvey, questionsOn, signedSurvey, wasHereBefore } from './health-survey.repository.js'

export type SurveyState =
  /** Here for the first time, and nobody has asked them. */
  | { state: 'Missing' }
  /** `again`: they have signed one before, so its answers are in this one already and the count says little. */
  | { state: 'Open'; answered: number; total: number; again?: true }
  /** `note`: what they say is wrong in their name, birth date or phone, for the desk to look at. */
  | { state: 'Signed'; time: string; note: string | null }

/** Null: nothing to say, as for a patient who has been here before. */
export function surveyState(t: Tx, personId: string, now: Instant): SurveyState | null {
  const last = latestSurvey(t, personId)
  if (last !== undefined && isOpen(last, now)) {
    return { state: 'Open', ...progressOf(questionsOn(t, last), answersOf(last)), ...(signedSurvey(t, personId) === undefined ? {} : { again: true as const }) }
  }
  if (last?.signed_at != null) {
    const at = instantOfStored(last.signed_at)
    return clinicDateOf(at) === clinicDateOf(now) ? { state: 'Signed', time: clinicTimeOf(at), note: last.details_note } : null
  }
  return signedSurvey(t, personId) !== undefined || wasHereBefore(t, personId, daySpan(clinicDateOf(now))) ? null : { state: 'Missing' }
}
