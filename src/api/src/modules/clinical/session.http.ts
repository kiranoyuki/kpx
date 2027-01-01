/**
 * The HTTP boundary for starting, completing and correcting a session. No timestamps are
 * accepted: the server's clock stamps both (§4).
 */

import { z } from 'zod'

import type { CompleteSessionInput } from './complete-session.js'
import type { CorrectSessionInput } from './correct-session.js'
import { id, optionalId, optionalText } from '../../platform/http/fields.js'
import type { StartSessionInput } from './start-session.js'

export const startSessionBody = z.object({
  performedBy: optionalId,
  assistantId: optionalId,
  nextStepNote: optionalText(1000),
  clinicalJustification: optionalText(2000),
})

export function toStartSessionInput(procedureId: string, body: z.infer<typeof startSessionBody>): StartSessionInput {
  return {
    procedureId,
    performedBy: body.performedBy ?? null,
    assistantId: body.assistantId ?? null,
    nextStepNote: body.nextStepNote ?? null,
    clinicalJustification: body.clinicalJustification ?? null,
  }
}

/** The findings the doctor says are over, when the session finishes the service. Left out: those it was for. */
const treated = z.array(id).max(200).optional()

export const completeSessionBody = z.object({
  progressNote: optionalText(2000),
  nextStepNote: optionalText(1000),
  dictatedBy: optionalId,
  treated,
})

export const recordSessionBody = z.object({
  performedBy: optionalId,
  /** Null: nobody helped. Left out: whoever the session was opened with. */
  assistantId: z.preprocess((value) => (value === '' ? undefined : value), id.nullish()),
  sessionsDone: z.number().int().min(0).optional(),
  progressNote: optionalText(2000),
  nextStepNote: optionalText(1000),
  clinicalJustification: optionalText(2000),
  treated,
})

export function toCompleteSessionInput(
  sessionId: string,
  body: z.infer<typeof completeSessionBody>,
): CompleteSessionInput {
  return {
    sessionId,
    progressNote: body.progressNote ?? null,
    nextStepNote: body.nextStepNote ?? null,
    dictatedBy: body.dictatedBy ?? null,
    treated: body.treated,
  }
}

/**
 * A correction names what it changes and why. `performedBy` is accepted only
 * so a request that tries to change the performer is refused by its rule
 * (130) rather than silently ignored.
 */
export const correctSessionBody = z.object({
  progressNote: optionalText(2000),
  nextStepNote: optionalText(1000),
  performedBy: optionalId,
  reason: optionalText(500),
})

export function toCorrectSessionInput(
  sessionId: string,
  body: z.infer<typeof correctSessionBody>,
): CorrectSessionInput {
  return {
    sessionId,
    progressNote: body.progressNote ?? null,
    nextStepNote: body.nextStepNote ?? null,
    performedBy: body.performedBy ?? null,
    reason: body.reason ?? null,
  }
}
