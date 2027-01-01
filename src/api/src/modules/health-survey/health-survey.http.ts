/** HTTP shapes for the health survey. */

import { z } from 'zod'

import { blankToUndefined, optionalText } from '../../platform/http/fields.js'
import type { Language } from '../../shared/errors/catalogue.js'
import type { ApplyQuestionsInput } from './health-questions.js'
import type { SignSurveyInput } from './sign-survey.js'

export const codeParam = z.object({ code: z.string().trim().min(1).max(100) })

/** What can be ticked under one question. */
const MOST_ITEMS = 30
const answer = z.object({ choice: z.string().max(40).nullable(), options: z.array(z.string().max(40)).max(MOST_ITEMS), detail: z.string().max(500) })
const answers = z.record(z.string().max(20), answer)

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

const words = (max: number) => z.string().trim().min(1).max(max)
const question = z.object({
  id: z.preprocess(blankToUndefined, z.string().max(20).optional()), text: words(300), short: words(80), textEn: optionalText(300), kind: z.enum(['YesNo', 'List', 'Written', 'Choice']),
  items: z.array(z.object({ value: z.preprocess(blankToUndefined, z.string().max(40).optional()), label: words(100) })).max(MOST_ITEMS),
  record: z.enum(['allergies', 'medications', 'conditions']).nullable(), isPrivate: z.boolean(),
})
export const questionsBody = z.object({
  from: z.number().int().min(1),
  pages: z.array(z.object({ part: z.enum(['Medical', 'Dental']), title: words(80), questions: z.array(question).max(60) })).max(40),
})

export const toApplyQuestionsInput = (b: z.infer<typeof questionsBody>): ApplyQuestionsInput => ({
  from: b.from,
  pages: b.pages.map((p) => ({
    ...p, questions: p.questions.map((q) => ({ ...q, id: q.id ?? null, textEn: q.textEn ?? null, items: q.items.map((i) => ({ value: i.value ?? null, label: i.label })) })),
  })),
})
