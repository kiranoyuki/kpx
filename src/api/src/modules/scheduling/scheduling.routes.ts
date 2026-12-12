/**
 * Routes for the scheduling module.
 *
 * Registered under `/api/clinic` by `routes.ts`, whose `onRequest` hook has
 * already refused anything that is not staff. The explicit principal check
 * below is for the type system, not for the guard: it can never fail after the
 * hook, and if it somehow does, refusing is the only safe answer.
 */

import type { FastifyInstance } from 'fastify'

import { unauthorized } from '../../shared/errors/AppError.js'
import { parseRequest } from '../../shared/request.js'
import { STAFF_AUTH_REQUIRED } from '../../context/principal.js'
import { bookAppointment } from './book-appointment.js'
import { bookAppointmentBody, toBookAppointmentInput } from './book-appointment.http.js'
import { getDaySheet } from './get-day-sheet.js'
import { getDaySheetQuery, toGetDaySheetDeps } from './get-day-sheet.http.js'
import { getSchedulingOptions } from './get-scheduling-options.js'

export async function schedulingRoutes(app: FastifyInstance): Promise<void> {
  app.get('/day-sheet', async (request) => {
    const query = parseRequest(getDaySheetQuery, request.query)
    return { appointments: getDaySheet({ tx: app.tx, ...toGetDaySheetDeps(query) }) }
  })

  app.get('/scheduling-options', async () => getSchedulingOptions(app.tx))

  app.post('/appointments', async (request, reply) => {
    const principal = request.principal
    if (principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)

    const body = parseRequest(bookAppointmentBody, request.body)
    const appointment = bookAppointment({
      input: toBookAppointmentInput(body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      staffId: principal.userId,
    })

    return reply.status(201).send(appointment)
  })
}
