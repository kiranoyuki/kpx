/** HTTP shapes for the health survey. */

import { z } from 'zod'

import { optionalText } from '../../platform/http/fields.js'
import type { Language } from '../../shared/errors/catalogue.js'
import type { SignSurveyInput } from './sign-survey.js'

export const codeParam = z.object({ code: z.string().trim().min(1).max(100) })

const answer = z.object({ choice: z.string().max(40).nullable(), options: z.array(z.string().max(40)).max(20), detail: z.string().max(500) })
const answers = z.record(z.string().max(10), answer)

export const answersBody = z.object({ answers })

export const signBody = z
  .object({
    answers,
    detailsNote: optionalText(500),
    signer: z.enum(['Patient', 'Guardian']),
    signerName: optionalText(200),
    // Shown to staff as an image, so nothing but a PNG gets in.
    signature: z.string().max(200_000).regex(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/),
  })
  .refine((b) => b.signer === 'Patient' || b.signerName !== undefined, { path: ['signerName'], message: 'say who signs for the patient' })

export const toSignSurveyInput = (b: z.infer<typeof signBody>, language: Language): SignSurveyInput => ({
  language,
  answers: b.answers, detailsNote: b.detailsNote ?? null, signer: b.signer, signerName: b.signer === 'Guardian' ? (b.signerName ?? null) : null, signature: b.signature,
})
