/** HTTP shapes for the end of the visit (slice S11): Zod in, plain values out. */

import { z } from 'zod'

import { clockTime, id, isCalendarDate, optionalId, optionalText } from '../../platform/http/fields.js'
import { toLocalDate, toLocalTime } from '../../shared/time.js'
import { TASK_TYPES, type OpenFollowUpTaskInput } from './open-follow-up-task.js'
import type { SendToDeskInput } from './send-to-desk.js'

const note = optionalText(2000)

export const sendToDeskBody = z.object({
  /** A named receptionist; absent means whoever is on the desk. */
  toUserId: optionalId,
  actualWorkNote: z.string().max(2000),
  deferredNote: note,
  extraWorkNote: note,
  nextVisitNote: note,
  followUpNote: note,
})

export function toSendToDeskInput(visitId: string, body: z.infer<typeof sendToDeskBody>): SendToDeskInput {
  return {
    visitId,
    toUserId: body.toUserId ?? null,
    actualWorkNote: body.actualWorkNote,
    deferredNote: body.deferredNote ?? null,
    extraWorkNote: body.extraWorkNote ?? null,
    nextVisitNote: body.nextVisitNote ?? null,
    followUpNote: body.followUpNote ?? null,
  }
}

export const followUpTaskBody = z.object({
  taskType: z.enum(TASK_TYPES),
  title: z.string().trim().min(1).max(200),
  instructions: optionalText(2000),
  ownerId: id,
  dueDate: z.string().refine(isCalendarDate, 'date must be YYYY-MM-DD'),
  dueTime: clockTime,
})

export function toOpenFollowUpTaskInput(visitId: string, body: z.infer<typeof followUpTaskBody>): OpenFollowUpTaskInput {
  return {
    visitId,
    personId: null,
    source: 'VisitClose',
    taskType: body.taskType,
    title: body.title,
    instructions: body.instructions ?? null,
    ownerId: body.ownerId,
    dueDate: toLocalDate(body.dueDate),
    dueTime: toLocalTime(body.dueTime),
  }
}
