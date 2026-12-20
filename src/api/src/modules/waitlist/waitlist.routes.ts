/**
 * The public waitlist routes (slice S17), under `/api/public`: no sign-in,
 * rate-limited per caller. Submitting is the system's only unauthenticated
 * write; the lookup tells a reference's status and nothing about the person.
 */

import type { FastifyInstance } from 'fastify'

import { parseRequest } from '../../platform/http/request.js'
import { rateLimit } from '../../platform/http/rate-limit.js'
import { getRequestStatus, getServices } from './public-reads.js'
import { submitRequest } from './submit-request.js'
import { referenceParam, refuseBookingFields, submitRequestBody, toSubmitRequestInput } from './waitlist.http.js'

const FIFTEEN_MINUTES = 15 * 60 * 1000

export async function waitlistPublicRoutes(app: FastifyInstance): Promise<void> {
  const submitLimit = rateLimit({ limit: 5, windowMs: FIFTEEN_MINUTES, clock: app.clock })
  const lookupLimit = rateLimit({ limit: 30, windowMs: FIFTEEN_MINUTES, clock: app.clock })

  app.get('/services', async () => getServices(app.tx))

  app.post('/booking-requests', { onRequest: submitLimit }, async (request, reply) => {
    refuseBookingFields(request.body)
    const body = parseRequest(submitRequestBody, request.body)
    const made = submitRequest({ input: toSubmitRequestInput(body), tx: app.tx, clock: app.clock, ids: app.ids })
    return reply.status(201).send(made)
  })

  app.get('/booking-requests/:reference', { onRequest: lookupLimit }, async (request) => {
    const { reference } = parseRequest(referenceParam, request.params)
    return getRequestStatus(app.tx, reference)
  })
}
