/** HTTP shapes for follow-up tasks and contact attempts (slice S12): Zod in, plain values out. */

import { z } from 'zod'

import { blankToUndefined, clockTime, id, isCalendarDate, optionalId, optionalText } from '../../platform/http/fields.js'
import { toLocalDate, toLocalTime } from '../../shared/time.js'
import { CHANNELS, OUTCOMES, SOURCES, TARGETS } from './domain/follow-up.js'
import type { LogContactAttemptInput } from './log-contact-attempt.js'
import { TASK_TYPES, type OpenFollowUpTaskInput } from './open-follow-up-task.js'

const day = z.string().refine(isCalendarDate, 'date must be YYYY-MM-DD')

export const openTaskBody = z.object({
  personId: optionalId,
  visitId: optionalId,
  source: z.enum(SOURCES).default('Manual'),
  taskType: z.enum(TASK_TYPES),
  title: z.string().trim().min(1).max(200),
  instructions: optionalText(2000),
  ownerId: id,
  dueDate: day,
  dueTime: clockTime,
})

export function toOpenTaskInput(body: z.infer<typeof openTaskBody>): OpenFollowUpTaskInput {
  return {
    personId: body.personId ?? null,
    visitId: body.visitId ?? null,
    source: body.source,
    taskType: body.taskType,
    title: body.title,
    instructions: body.instructions ?? null,
    ownerId: body.ownerId,
    dueDate: toLocalDate(body.dueDate),
    dueTime: toLocalTime(body.dueTime),
  }
}

export const attemptBody = z.object({
  channel: z.enum(CHANNELS),
  outcome: z.enum(OUTCOMES),
  note: optionalText(2000),
  /** The next attempt, clinic wall time; both or neither. */
  nextDate: z.preprocess(blankToUndefined, day.optional()),
  nextTime: z.preprocess(blankToUndefined, clockTime.optional()),
}).refine((b) => (b.nextDate === undefined) === (b.nextTime === undefined), { path: ['nextTime'], message: 'give the next date and time together' })

export function toAttemptInput(taskId: string, body: z.infer<typeof attemptBody>): LogContactAttemptInput {
  return {
    taskId,
    channel: body.channel,
    outcome: body.outcome,
    note: body.note ?? null,
    next: body.nextDate === undefined || body.nextTime === undefined ? null : { date: toLocalDate(body.nextDate), time: toLocalTime(body.nextTime) },
  }
}

export const transitionBody = z.object({
  status: z.enum(TARGETS),
  outcome: optionalText(2000),
  reason: optionalText(1000),
})

export const queueQuery = z.object({ all: z.enum(['0', '1']).optional() })
