/**
 * The HTTP boundary for recording a decision. `fromStatus` is required and
 * may be null: the client must say what it saw, so rule 8 can refuse a stale
 * decision. There is no `decidedAt` — the server's clock decides (§4).
 */

import { z } from 'zod'

import { optionalText } from '../../platform/http/fields.js'
import { status } from './fields.http.js'
import type { RecordDecisionInput } from './record-decision.js'

export const recordDecisionBody = z.object({
  fromStatus: status.nullable(),
  toStatus: status,
  reason: optionalText(1000),
  riskExplained: z.boolean().nullable().optional(),
  note: optionalText(1000),
  clinicalJustification: optionalText(2000),
})

export function toRecordDecisionInput(
  procedureId: string,
  body: z.infer<typeof recordDecisionBody>,
): RecordDecisionInput {
  return {
    procedureId,
    fromStatus: body.fromStatus,
    toStatus: body.toStatus,
    reason: body.reason ?? null,
    riskExplained: body.riskExplained ?? null,
    note: body.note ?? null,
    clinicalJustification: body.clinicalJustification ?? null,
  }
}
