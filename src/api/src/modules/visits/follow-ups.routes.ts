/**
 * Routes for follow-up tasks (module 12, slice S12), under `/api/clinic`:
 * the queue, one task with its attempts, opening a task, recording an
 * attempt, moving a task on, and the end-of-shift sweep.
 */

import type { FastifyInstance } from 'fastify'

import { routeGroup } from '../../platform/auth/permissions.js'
import { STAFF_AUTH_REQUIRED } from '../../platform/auth/principal.js'
import { parseRequest } from '../../platform/http/request.js'
import { unauthorized } from '../../shared/errors/AppError.js'
import { attemptBody, openTaskBody, queueQuery, toAttemptInput, toOpenTaskInput, transitionBody } from './follow-ups.http.js'
import { getEndOfShift } from './get-end-of-shift.js'
import { getFollowUp, getFollowUpQueue } from './get-follow-ups.js'
import { logContactAttempt } from './log-contact-attempt.js'
import { openFollowUpTask } from './open-follow-up-task.js'
import { transitionTask } from './transition-task.js'

/** Behind the followUps group's role guard (`platform/auth/permissions.ts`, slice S14). */
export const followUpRoutes = routeGroup('followUps', registerFollowUps)

async function registerFollowUps(app: FastifyInstance): Promise<void> {
  const staffId = (request: { principal: { kind: string; userId?: string } }): string => {
    if (request.principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    return (request.principal as { userId: string }).userId
  }
  const taskId = (request: { params: unknown }): string => (request.params as { id: string }).id

  app.get('/follow-up-tasks', async (request) =>
    getFollowUpQueue(app.tx, app.clock, parseRequest(queueQuery, request.query).all === '1'))

  app.get('/follow-up-tasks/:id', async (request) => getFollowUp(app.tx, app.clock, taskId(request)))

  app.get('/end-of-shift', async () => getEndOfShift(app.tx, app.clock))

  app.post('/follow-up-tasks', async (request, reply) => {
    const body = parseRequest(openTaskBody, request.body)
    const task = openFollowUpTask({ input: toOpenTaskInput(body), tx: app.tx, clock: app.clock, ids: app.ids, staffId: staffId(request) })
    return reply.status(201).send(task)
  })

  app.post('/follow-up-tasks/:id/attempts', async (request, reply) => {
    const body = parseRequest(attemptBody, request.body)
    const attempt = logContactAttempt({ input: toAttemptInput(taskId(request), body), tx: app.tx, clock: app.clock, ids: app.ids, staffId: staffId(request) })
    return reply.status(201).send(attempt)
  })

  app.post('/follow-up-tasks/:id/status', async (request) => {
    const body = parseRequest(transitionBody, request.body)
    return transitionTask({
      input: { taskId: taskId(request), status: body.status, outcome: body.outcome ?? null, reason: body.reason ?? null },
      tx: app.tx,
      clock: app.clock,
    })
  })
}
