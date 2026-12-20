/**
 * The HTTP boundary for starting and completing a session. No timestamps are
 * accepted: the server's clock stamps both (§4).
 */

import { z } from 'zod'

import type { CompleteSessionInput } from './complete-session.js'
import { id, optionalId, optionalText } from '../../platform/http/fields.js'
import type { StartSessionInput } from './start-session.js'

export const startSessionBody = z.object({
  performedBy: id,
  assistantId: optionalId,
  nextStepNote: optionalText(1000),
})

export function toStartSessionInput(procedureId: string, body: z.infer<typeof startSessionBody>): StartSessionInput {
  return {
    procedureId,
    performedBy: body.performedBy,
    assistantId: body.assistantId ?? null,
    nextStepNote: body.nextStepNote ?? null,
  }
}

export const completeSessionBody = z.object({
  progressNote: optionalText(2000),
  nextStepNote: optionalText(1000),
  dictatedBy: optionalId,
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
  }
}

