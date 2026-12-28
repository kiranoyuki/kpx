/** The HTTP boundary for a new clinical record: an exam that may have found nothing. */

import { z } from 'zod'

import { id } from '../../platform/http/fields.js'
import type { OpenRecordInput } from './open-record.js'
import { findingBody, MOST_FINDINGS, toFindingInput } from './record-findings.http.js'

export const openRecordBody = z.object({
  replaces: id.nullable(),
  findings: z.array(findingBody).max(MOST_FINDINGS),
})

export function toOpenRecordInput(personId: string, body: z.infer<typeof openRecordBody>): OpenRecordInput {
  return { personId, replaces: body.replaces, findings: body.findings.map(toFindingInput) }
}
