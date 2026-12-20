/**
 * The reception side of online requests (slice S17), under `/api/clinic`,
 * behind the scheduling group: whoever books appointments handles requests.
 */

import type { FastifyInstance } from 'fastify'

import { routeGroup } from '../../platform/auth/permissions.js'
import { STAFF_AUTH_REQUIRED } from '../../platform/auth/principal.js'
import { idParam } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'
import { unauthorized } from '../../shared/errors/AppError.js'
import { bookFromRequest } from './book-from-request.js'
import { declineRequest } from './decline-request.js'
import { getRequestQueue } from './get-request-queue.js'
import { bookFromRequestBody, declineBody, queueQuery, toBookFromRequestInput } from './waitlist.http.js'

export const waitlistClinicRoutes = routeGroup('scheduling', registerWaitlistClinic)

async function registerWaitlistClinic(app: FastifyInstance): Promise<void> {
  app.get('/booking-requests', async (request) => {
    const { status } = parseRequest(queueQuery, request.query)
    return getRequestQueue(app.tx, status)
  })

  app.post('/booking-requests/:id/book', async (request) => {
    const principal = request.principal
    if (principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(bookFromRequestBody, request.body)
    return bookFromRequest({ requestId: id, input: toBookFromRequestInput(body), tx: app.tx, clock: app.clock, ids: app.ids, staffId: principal.userId })
  })

  app.post('/booking-requests/:id/decline', async (request) => {
    const principal = request.principal
    if (principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const { id } = parseRequest(idParam, request.params)
    const { reason } = parseRequest(declineBody, request.body)
    return declineRequest({ requestId: id, reason, tx: app.tx, clock: app.clock, staffId: principal.userId })
  })
}
