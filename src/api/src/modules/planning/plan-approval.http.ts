import { z } from 'zod'

import { idParam } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'

const justificationBody = z.object({
  clinicalJustification: z.string().trim().max(2000).optional(),
})

const reviewBody = z.object({
  decision: z.enum(['Approved', 'Rejected']),
  reviewNote: z.string().trim().max(2000).optional(),
})

export function submitPlanInput(params: unknown, body: unknown) {
  return {
    planId: parseRequest(idParam, params).id,
    clinicalJustification: parseRequest(justificationBody, body).clinicalJustification?.trim() || null,
  }
}

export function reviewPlanInput(params: unknown, body: unknown) {
  const parsed = parseRequest(reviewBody, body)
  return {
    planId: parseRequest(idParam, params).id,
    decision: parsed.decision,
    reviewNote: parsed.reviewNote?.trim() || null,
  }
}
