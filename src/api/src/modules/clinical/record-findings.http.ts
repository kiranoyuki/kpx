/**
 * The HTTP boundary for charting findings. `observed_at` and `observed_by`
 * are not accepted: the server's clock and the acting user decide (§4).
 */

import { z } from 'zod'

import { CHARTABLE_STATUSES } from './domain/conditions.js'
import { optionalId, optionalText } from '../../platform/http/fields.js'
import { optionalSurfaces, toothCode } from './fields.http.js'
import type { FindingInput, RecordFindingsInput } from './record-findings.js'

/** A form's untouched field counts as not given. */
const optionalStep = (min: number, max: number) =>
  z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().int().min(min).max(max).optional())

/** One finding as typed; a correction is typed the same way. */
export const findingBody = z.object({
  toothCode,
  surfaces: optionalSurfaces,
  conditionType: z.string().trim().min(1).max(60),
  status: z.enum(CHARTABLE_STATUSES).optional(),
  decayLevel: optionalStep(1, 4),
  grade: optionalStep(0, 4),
  note: optionalText(1000),
})

/** One exam: several conditions on every one of 52 teeth. */
export const MOST_FINDINGS = 260

export const recordFindingsBody = z.object({
  recordId: optionalId,
  findings: z.array(findingBody).min(1).max(MOST_FINDINGS),
})

export function toRecordFindingsInput(
  personId: string,
  body: z.infer<typeof recordFindingsBody>,
): RecordFindingsInput {
  return {
    personId,
    recordId: body.recordId ?? null,
    findings: body.findings.map(toFindingInput),
  }
}

export const toFindingInput = (f: z.infer<typeof findingBody>): FindingInput => ({
  toothCode: f.toothCode,
  surfaces: f.surfaces ?? null,
  conditionType: f.conditionType,
  status: f.status ?? 'Active',
  decayLevel: f.decayLevel ?? null,
  grade: f.grade ?? null,
  note: f.note ?? null,
})
