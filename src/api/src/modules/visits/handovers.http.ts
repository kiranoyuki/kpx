/** HTTP shapes for the chair handover (slice S8.3): Zod in, plain values out. */

import { z } from 'zod'

import { id, optionalId, optionalText } from '../../platform/http/fields.js'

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

/** One entry seats the patient; every name in it is optional bookkeeping. */
export const seatBody = z.object({ chairId: optionalId, doctorUserId: optionalId, assistantUserId: optionalId })

export const leaveChairBody = z.object({ note: optionalText(2000), assistantUserId: optionalId })

/** Why work done on the visit is not invoiced; needed only when there is some. */
export const finishBody = z.object({ notInvoicedReason: optionalText(1000) })
