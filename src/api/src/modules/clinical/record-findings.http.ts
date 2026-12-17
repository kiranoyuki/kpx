/**
 * The HTTP boundary for charting findings. `observed_at` and `observed_by`
 * are not accepted: the server's clock and the acting user decide (§4).
 */

import { z } from 'zod'

import { CHARTABLE_STATUSES, CONDITION_TYPES, SEVERITIES } from './domain/conditions.js'
import { optionalText } from '../../platform/http/fields.js'
import { optionalSurfaces, toothCode } from './fields.http.js'
import type { RecordFindingsInput } from './record-findings.js'

const finding = z.object({
  toothCode,
  surfaces: optionalSurfaces,
  conditionType: z.enum(CONDITION_TYPES),
  status: z.enum(CHARTABLE_STATUSES).optional(),
  severity: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.enum(SEVERITIES).optional()),
  note: optionalText(1000),
})

export const recordFindingsBody = z.object({
  findings: z.array(finding).min(1).max(52),
})

export function toRecordFindingsInput(
  personId: string,
  body: z.infer<typeof recordFindingsBody>,
): RecordFindingsInput {
  return {
    personId,
    findings: body.findings.map((f) => ({
      toothCode: f.toothCode,
      surfaces: f.surfaces ?? null,
      conditionType: f.conditionType,
      status: f.status ?? 'Active',
      severity: f.severity ?? null,
      note: f.note ?? null,
    })),
  }
}
