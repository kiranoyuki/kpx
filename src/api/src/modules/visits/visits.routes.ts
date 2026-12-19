/**
 * Routes for visit operations (module 12, slices S7 and S8). Registered under
 * `/api/clinic`, whose `onRequest` hook has already refused anyone who is not
 * staff; the principal check below is for the type system.
 */

import type { FastifyInstance } from 'fastify'

import { unauthorized } from '../../shared/errors/AppError.js'
import { STAFF_AUTH_REQUIRED } from '../../platform/auth/principal.js'
import { parseRequest } from '../../platform/http/request.js'
import { addVisitWait } from './add-visit-wait.js'
import { readinessBody, readinessBoardQuery, toSetChairReadinessInput } from './chair-readiness.http.js'
import { getQueue } from './get-queue.js'
import { getReadinessBoard } from './get-readiness-board.js'
import { getVisitOptions } from './get-visit-options.js'
import { openVisit } from './open-visit.js'
import { openVisitBody, toOpenVisitInput } from './open-visit.http.js'
import { resolveVisitWait } from './resolve-visit-wait.js'
import { setChairReadiness } from './set-chair-readiness.js'
import { addWaitBody, resolveWaitBody, toAddVisitWaitInput } from './visit-waits.http.js'

export async function visitRoutes(app: FastifyInstance): Promise<void> {
  const staffId = (request: { principal: { kind: string; userId?: string } }): string => {
    if (request.principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    return (request.principal as { userId: string }).userId
  }

  app.get('/visit-queue', async () => getQueue(app.tx, app.clock))

  app.post('/visits', async (request, reply) => {
    const body = parseRequest(openVisitBody, request.body)
    const visit = openVisit({
      input: toOpenVisitInput(body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      staffId: staffId(request),
    })
    return reply.status(201).send(visit)
  })

  app.get('/visit-options', async () => getVisitOptions(app.tx))

  app.post('/visits/:id/waits', async (request, reply) => {
    const visitId = (request.params as { id: string }).id
    const body = parseRequest(addWaitBody, request.body)
    const wait = addVisitWait({ input: toAddVisitWaitInput(visitId, body), tx: app.tx, clock: app.clock, ids: app.ids })
    return reply.status(201).send(wait)
  })

  app.post('/visit-waits/:id/resolve', async (request) => {
    const waitId = (request.params as { id: string }).id
    const body = parseRequest(resolveWaitBody, request.body)
    return resolveVisitWait({ input: { waitId, note: body.note }, tx: app.tx, clock: app.clock, staffId: staffId(request) })
  })

  app.get('/chair-readiness', async (request) => {
    const query = parseRequest(readinessBoardQuery, request.query)
    return getReadinessBoard(app.tx, app.clock, query.date ?? null)
  })

  app.post('/appointments/:id/readiness', async (request) => {
    const appointmentId = (request.params as { id: string }).id
    const body = parseRequest(readinessBody, request.body)
    return setChairReadiness({
      input: toSetChairReadinessInput(appointmentId, body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      staffId: staffId(request),
    })
  })
}
