/**
 * Routes for notifications (slice S16), under `/api/clinic`. Everyone has an
 * inbox, so the group is open to every role. A notification is a record of
 * what was sent: there is a POST that records one and a POST that marks one
 * read, and no route that edits, un-reads or removes one (rules 73, 79).
 */

import type { FastifyInstance } from 'fastify'

import { routeGroup } from '../../platform/auth/permissions.js'
import { STAFF_AUTH_REQUIRED } from '../../platform/auth/principal.js'
import { idParam } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'
import { unauthorized } from '../../shared/errors/AppError.js'
import { getInbox, getPatientNotices, getRecipients } from './get-inbox.js'
import { markNotificationRead } from './mark-read.js'
import { sendNotificationBody, toSendNotificationInput } from './notifications.http.js'
import { sendNotification } from './send-notification.js'

/** Behind the notifications group's role guard (`platform/auth/permissions.ts`). */
export const notificationRoutes = routeGroup('notifications', registerNotifications)

async function registerNotifications(app: FastifyInstance): Promise<void> {
  app.get('/inbox', async (request) => {
    const principal = request.principal
    if (principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    return getInbox(app.tx, principal.userId)
  })

  app.get('/patient-notices', async () => getPatientNotices(app.tx))

  app.get('/notification-recipients', async () => getRecipients(app.tx))

  app.post('/notifications', async (request, reply) => {
    const principal = request.principal
    if (principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const body = parseRequest(sendNotificationBody, request.body)
    const sent = sendNotification({ input: toSendNotificationInput(body), tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: principal.userId })
    return reply.status(201).send(sent)
  })

  app.post('/notifications/:id/read', async (request) => {
    const principal = request.principal
    if (principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const { id } = parseRequest(idParam, request.params)
    return markNotificationRead({ notificationId: id, tx: app.tx, clock: app.clock, readerId: principal.userId })
  })
}
