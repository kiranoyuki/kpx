/**
 * The patient mentions something new (slice S8.3, rule 94): "it also hurts on
 * the other side now". The visit is marked as having a new issue, an
 * assessment is requested now, and a `NewIssueAssessment` wait opens, owned by
 * the doctor who must look. That wait blocks the chair.
 *
 * The doctor's assessment is resolving that wait (S7.3's resolve, with the
 * finding as the note). Until every such wait is resolved, the patient cannot
 * be sent to or accepted into the chair (`domain/chair-entry.ts`).
 *
 * | Code                     | When |
 * |--------------------------|------|
 * | `VISIT_NOT_OPEN`         | the visit is closed |
 * | `ASSESSOR_NOT_DOCTOR`    | the named assessor is not a working doctor |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { CLOSED_VISIT_STATUSES, getUserRole, getVisit, insertWait, isOwnerEligible, markNewIssue } from './visits.repository.js'

export interface ReportNewIssueInput {
  visitId: string
  detail: string
  doctorUserId: string
}

export interface ReportNewIssueDeps {
  input: ReportNewIssueInput
  tx: Transactor
  clock: Clock
  ids: Ids
}

export interface ReportedNewIssue {
  visitId: string
  waitId: string
  assessmentRequestedAt: string
}

const CLOSED: ReadonlySet<string> = new Set(CLOSED_VISIT_STATUSES)

export function reportNewIssue({ input, tx, clock, ids }: ReportNewIssueDeps): ReportedNewIssue {
  const detail = input.detail.trim()
  if (detail === '') throw unprocessable('REQUIRED_FIELD_MISSING', undefined, 'detail')

  return tx.write((t) => {
    const visit = getVisit(t, input.visitId)
    if (visit === undefined) throw notFound('NOT_FOUND')
    if (CLOSED.has(visit.status)) throw conflict('VISIT_NOT_OPEN', undefined, 'visitId')
    if (getUserRole(t, input.doctorUserId) !== 'Doctor' || !isOwnerEligible(t, input.doctorUserId)) {
      throw unprocessable('ASSESSOR_NOT_DOCTOR', undefined, 'doctorUserId')
    }

    const now = clock.now()
    const waitId = ids.next()
    markNewIssue(t, visit.id, now)
    insertWait(t, {
      id: waitId,
      visitId: visit.id,
      reason: 'NewIssueAssessment',
      detail,
      ownerId: input.doctorUserId,
      startedAt: now,
      expectedReadyAt: null,
      blocksChair: true,
    })
    return { visitId: visit.id, waitId, assessmentRequestedAt: now }
  })
}
