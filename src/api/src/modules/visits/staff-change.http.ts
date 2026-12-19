/** HTTP shapes for a mid-visit staff change (slice S8.5): Zod in, plain values out. */

import { z } from 'zod'

import { id, optionalText } from '../../platform/http/fields.js'
import { HANDOVER_ROLES, type RequestStaffChangeInput } from './request-staff-change.js'

export const staffChangeBody = z.object({
  role: z.enum(HANDOVER_ROLES),
  fromStaffId: id,
  toStaffId: id,
  reason: z.string().trim().min(1).max(1000),
  workInProgressNote: optionalText(1000),
  pendingNote: optionalText(1000),
})

export const staffChangeDeclineBody = z.object({ reason: z.string().trim().min(1).max(1000) })

export function toRequestStaffChangeInput(visitId: string, body: z.infer<typeof staffChangeBody>): RequestStaffChangeInput {
  return {
    visitId,
    role: body.role,
    fromStaffId: body.fromStaffId,
    toStaffId: body.toStaffId,
    reason: body.reason,
    workInProgressNote: body.workInProgressNote ?? null,
    pendingNote: body.pendingNote ?? null,
  }
}
