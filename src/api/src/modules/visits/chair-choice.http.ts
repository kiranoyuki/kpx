/** HTTP shapes for an at-chair choice (slice S9): Zod in, plain values out. */

import { z } from 'zod'

import { optionalId, optionalText } from '../../platform/http/fields.js'
import { CHOICES } from './domain/chair-choice.js'
import type { RecordChairChoiceInput } from './record-chair-choice.js'

export const chairChoiceBody = z.object({
  choice: z.enum(CHOICES),
  procedureId: optionalId,
  patientConsent: z.boolean().default(false),
  contactAgreed: z.boolean().default(false),
  /** Integer đồng. */
  quotedAmountVnd: z.number().int().min(0).nullish(),
  followUpTaskId: optionalId,
  note: optionalText(2000),
})

export function toRecordChairChoiceInput(visitId: string, body: z.infer<typeof chairChoiceBody>): RecordChairChoiceInput {
  return {
    visitId,
    choice: body.choice,
    procedureId: body.procedureId ?? null,
    patientConsent: body.patientConsent,
    contactAgreed: body.contactAgreed,
    quotedAmountVnd: body.quotedAmountVnd ?? null,
    followUpTaskId: body.followUpTaskId ?? null,
    note: body.note ?? null,
  }
}
