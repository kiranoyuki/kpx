/**
 * Routes for the scheduling module.
 *
 * Registered under `/api/clinic` by `routes.ts`, whose `onRequest` hook has
 * already refused anything that is not staff. The explicit principal check
 * below is for the type system, not for the guard: it can never fail after the
 * hook, and if it somehow does, refusing is the only safe answer.
 */

import type { FastifyInstance, FastifyRequest } from 'fastify'

import { attributedTo } from '../../platform/auth/attribution.js'
import { routeGroup } from '../../platform/auth/permissions.js'
import { parseRequest } from '../../platform/http/request.js'
import { bookAppointment } from './book-appointment.js'
import { bookAppointmentBody, toBookAppointmentInput } from './book-appointment.http.js'
import { getDaySheet } from './get-day-sheet.js'
import { getDaySheetQuery, toGetDaySheetDeps } from './get-day-sheet.http.js'
import { getSchedulingOptions } from './get-scheduling-options.js'
import {
  cancelAppointment, changeChair, getAppointmentChanges, markNoShow,
  recordLateArrival, rescheduleAppointment,
} from './change-appointment.js'
import { chairBody } from './chairs.http.js'
import { getChairBookings, removeChair } from './remove-chair.js'
import { addChair, renameChair } from './save-chair.js'
import {
  cancelBody, chairChangeBody, lateArrivalBody, noShowBody, rescheduleBody,
} from './change-appointment.http.js'

/** Behind the scheduling group's role guard (`platform/auth/permissions.ts`, slice S14). */
export const schedulingRoutes = routeGroup('scheduling', registerScheduling)

async function registerScheduling(app: FastifyInstance): Promise<void> {
  app.get('/day-sheet', async (request) => {
    const query = parseRequest(getDaySheetQuery, request.query)
    return { appointments: getDaySheet({ tx: app.tx, ...toGetDaySheetDeps(query) }) }
  })

  app.get('/scheduling-options', async () => getSchedulingOptions(app.tx))

  const deps = (request: FastifyRequest) => ({ tx: app.tx, clock: app.clock, ids: app.ids, staffId: attributedTo(request) })

  // The clinic's chairs: added, renamed and removed on "Hôm nay".
  app.post('/chairs', async (request, reply) => {
    const { name } = parseRequest(chairBody, request.body)
    return reply.status(201).send(addChair({ name, tx: app.tx, ids: app.ids }))
  })
  app.post('/chairs/:id', async (request) => {
    const { name } = parseRequest(chairBody, request.body)
    return renameChair({ id: (request.params as { id: string }).id, name, tx: app.tx })
  })
  app.get('/chairs/:id/bookings', async (request) => getChairBookings(app.tx, app.clock, (request.params as { id: string }).id))
  app.delete('/chairs/:id', async (request) => removeChair({ ...deps(request), chairId: (request.params as { id: string }).id }))

  // S3 appointment changes. Rule 134: appointment_change is append-only —
  // these POSTs create history; there is deliberately no PUT/PATCH/DELETE
  // route for it (asserted in appointment-changes.api.test.ts).
  app.get('/appointments/:id/changes', async (request) => ({
    changes: getAppointmentChanges(app.tx, (request.params as { id: string }).id),
  }))

  app.post('/appointments/:id/reschedule', async (request, reply) => {
    const id = (request.params as { id: string }).id
    const b = parseRequest(rescheduleBody, request.body)
    return reply.send(rescheduleAppointment(deps(request), {
      appointmentId: id, date: b.date, time: b.time, chairId: b.chairId,
      reason: b.reason ?? null, expectedScheduledAt: b.expectedScheduledAt,
      expectedChairId: b.expectedChairId,
    }))
  })

  app.post('/appointments/:id/cancel', async (request, reply) => {
    const id = (request.params as { id: string }).id
    const b = parseRequest(cancelBody, request.body)
    return reply.send(cancelAppointment(deps(request), {
      appointmentId: id, reason: b.reason,
      expectedScheduledAt: b.expectedScheduledAt, expectedChairId: b.expectedChairId,
    }))
  })

  app.post('/appointments/:id/no-show', async (request, reply) => {
    const id = (request.params as { id: string }).id
    const b = parseRequest(noShowBody, request.body)
    return reply.send(markNoShow(deps(request), {
      appointmentId: id, reason: b.reason ?? null,
      expectedScheduledAt: b.expectedScheduledAt, expectedChairId: b.expectedChairId,
    }))
  })

  app.post('/appointments/:id/late-arrival', async (request, reply) => {
    const id = (request.params as { id: string }).id
    const b = parseRequest(lateArrivalBody, request.body)
    return reply.send(recordLateArrival(deps(request), {
      appointmentId: id, date: b.date ?? null, time: b.time ?? null,
      capacityChecked: b.capacityChecked, capacityCheckedBy: b.capacityCheckedBy ?? null,
      reason: b.reason ?? null,
      expectedScheduledAt: b.expectedScheduledAt, expectedChairId: b.expectedChairId,
    }))
  })

  app.post('/appointments/:id/chair-change', async (request, reply) => {
    const id = (request.params as { id: string }).id
    const b = parseRequest(chairChangeBody, request.body)
    return reply.send(changeChair(deps(request), {
      appointmentId: id, newChairId: b.chairId, reason: b.reason ?? null,
      expectedScheduledAt: b.expectedScheduledAt, expectedChairId: b.expectedChairId,
    }))
  })

  app.post('/appointments', async (request, reply) => {

    const body = parseRequest(bookAppointmentBody, request.body)
    const appointment = bookAppointment({
      input: toBookAppointmentInput(body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      staffId: attributedTo(request),
    })

    return reply.status(201).send(appointment)
  })
}
