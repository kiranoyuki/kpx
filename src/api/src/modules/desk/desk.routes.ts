/**
 * Reads for the manager's screens (`decisions.md`, 2026-12-22), under
 * `/api/clinic/desk`. One request per screen: the person using it does every
 * job, so a screen shows several modules at once.
 */

import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

import { routeGroup } from '../../platform/auth/permissions.js'
import { idParam, isCalendarDate } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'
import { notFound } from '../../shared/errors/AppError.js'
import { toLocalDate } from '../../shared/time.js'
import { getCalendar } from './get-calendar.js'
import { getCashier, getPlanInvoices } from './get-money.js'
import { getPatientList, getPatientPage } from './get-patient.js'
import { getPeople, getStaffList, getStaffPage } from './get-staff.js'
import { getBadges, getToday } from './get-today.js'

const calendarQuery = z.object({ date: z.string().trim().refine(isCalendarDate, 'must be a real calendar day (YYYY-MM-DD)').optional() })

export const deskRoutes = routeGroup('desk', registerDesk)

async function registerDesk(app: FastifyInstance): Promise<void> {
  app.get('/desk/badges', async () => getBadges(app.tx))
  app.get('/desk/today', async () => getToday(app.tx, app.clock))
  app.get('/desk/people', async () => ({ people: getPeople(app.tx) }))
  app.get('/desk/cashier', async () => getCashier(app.tx, app.clock))
  app.get('/desk/patients', async () => ({ patients: getPatientList(app.tx, app.clock) }))
  app.get('/desk/staff', async () => getStaffList(app.tx, app.clock))

  app.get('/desk/calendar', async (request) => {
    const { date } = parseRequest(calendarQuery, request.query)
    return getCalendar(app.tx, app.clock, date === undefined ? null : toLocalDate(date))
  })

  app.get('/desk/plans/:id/invoices', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    return { invoices: getPlanInvoices(app.tx, id) }
  })

  app.get('/desk/patients/:id', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const patient = getPatientPage(app.tx, app.clock, id)
    if (patient === undefined) throw notFound('NOT_FOUND')
    return patient
  })

  app.get('/desk/staff/:id', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const staff = getStaffPage(app.tx, app.clock, id)
    if (staff === undefined) throw notFound('NOT_FOUND')
    return staff
  })
}
