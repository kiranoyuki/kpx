/**
 * The form a link opens. Whoever holds the code is the patient, so it is
 * short-lived: once signed it answers nothing, and at the end of the clinic
 * day it is as if it never was.
 *
 * | Code                         | Status |
 * |------------------------------|--------|
 * | `HEALTH_SURVEY_LINK_UNKNOWN` | 404    |
 * | `HEALTH_SURVEY_SIGNED`       | 409    |
 */

import type { Tx } from '@kpx/db'

import { conflict, notFound } from '../../shared/errors/AppError.js'
import type { Instant } from '../../shared/time.js'
import { surveyByCode, type SurveyRow } from './health-survey.repository.js'

const isOver = (s: SurveyRow, now: Instant): boolean => Date.parse(s.expires_at) <= Date.parse(now)
export const isOpen = (s: SurveyRow, now: Instant): boolean => s.signed_at === null && !isOver(s, now)

export function findOpenSurvey(t: Tx, code: string, now: Instant): SurveyRow {
  const found = surveyByCode(t, code)
  if (found === undefined || isOver(found, now)) throw notFound('HEALTH_SURVEY_LINK_UNKNOWN')
  if (found.signed_at !== null) throw conflict('HEALTH_SURVEY_SIGNED')
  return found
}
