/**
 * "Đã xem với bệnh nhân": who went through the signed form with the patient.
 * The one thing ever added to a signed form, and only once.
 *
 * | Code                     | Status |
 * |--------------------------|--------|
 * | `NOT_FOUND`              | 404    |
 * | `HEALTH_SURVEY_REVIEWED` | 409    |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound } from '../../shared/errors/AppError.js'
import { markReviewed, signedSurveyById } from './health-survey.repository.js'

export function reviewSurvey({ id, tx, clock, staffId }: { id: string; tx: Transactor; clock: Clock; staffId: string }): { reviewed: true } {
  return tx.write((t) => {
    const survey = signedSurveyById(t, id)
    if (survey === undefined) throw notFound('NOT_FOUND')
    if (survey.reviewed_at !== null) throw conflict('HEALTH_SURVEY_REVIEWED')
    markReviewed(t, id, staffId, clock.now())
    return { reviewed: true as const }
  })
}
