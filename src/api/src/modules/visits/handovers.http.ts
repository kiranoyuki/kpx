/** HTTP shapes for the chair handover (slice S8.3): Zod in, plain values out. */

import { z } from 'zod'

import { id, optionalId } from '../../platform/http/fields.js'

export const sendToChairBody = z.object({
  /** A named assistant; absent means whichever assistant takes it. */
  toUserId: optionalId,
})

export const declineHandoverBody = z.object({
  reason: z.string().trim().min(1).max(1000),
})

export const newIssueBody = z.object({
  detail: z.string().trim().min(1).max(1000),
  doctorUserId: id,
})
