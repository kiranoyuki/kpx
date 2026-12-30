/**
 * Reads for the manager's screens (`decisions.md`, 2026-12-22), under
 * `/api/clinic/desk`. One request per screen: the person using it does every
 * job, so a screen shows several modules at once.
 */

import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

import { routeGroup } from '../../platform/auth/permissions.js'
import { id, idParam, isCalendarDate, optionalId } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'
import { notFound } from '../../shared/errors/AppError.js'
import { toLocalDate } from '../../shared/time.js'
import { findPlans, PLAN_TABS } from '../planning/find-plans.js'
import { getCalendar } from './get-calendar.js'
import { getFreeSlot } from './get-free-slot.js'
import { getCashier, getPlanInvoices } from './get-money.js'
import { getPatientList, getPatientPage } from './get-patient.js'
import { getPeople, getStaffList, getStaffPage } from './get-staff.js'
import { getBadges, getToday } from './get-today.js'

const day = z.string().trim().refine(isCalendarDate, 'must be a real calendar day (YYYY-MM-DD)')
const calendarQuery = z.object({ date: day.optional() })
const freeSlotQuery = z.object({ doctorId: id, durationMinutes: z.coerce.number().int().min(5).max(600).default(60), from: day.optional(), personId: optionalId })

const planListQuery = z.object({
  tab: z.enum(PLAN_TABS).default('open'), search: z.string().max(100).default(''), page: z.coerce.number().int().min(1).default(1),
  here: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
})

export const deskRoutes = routeGroup('desk', registerDesk)

async function registerDesk(app: FastifyInstance): Promise<void> {
  app.get('/desk/badges', async () => getBadges(app.tx, app.clock))
  app.get('/desk/today', async () => getToday(app.tx, app.clock))
  app.get('/desk/people', async () => ({ people: getPeople(app.tx) }))
  app.get('/desk/cashier', async () => getCashier(app.tx, app.clock))
  app.get('/desk/patients', async () => ({ patients: getPatientList(app.tx, app.clock) }))
  app.get('/desk/staff', async () => getStaffList(app.tx, app.clock))

  app.get('/desk/plans', async (request) => findPlans(app.tx, app.clock, parseRequest(planListQuery, request.query)))

  app.get('/desk/calendar', async (request) => {
    const { date } = parseRequest(calendarQuery, request.query)
    return getCalendar(app.tx, app.clock, date === undefined ? null : toLocalDate(date))
  })

  app.get('/desk/free-slot', async (request) => {
    const q = parseRequest(freeSlotQuery, request.query)
    return getFreeSlot(app.tx, app.clock, {
      doctorId: q.doctorId, durationMinutes: q.durationMinutes, from: q.from === undefined ? null : toLocalDate(q.from), personId: q.personId ?? null,
    })
  })

  app.get('/desk/plans/:id/invoices', async (request) => {
    const { id: key } = parseRequest(idParam, request.params)
    return getPlanInvoices(app.tx, app.clock, key)
  })

  app.get('/desk/patients/:id', async (request) => {
    const { id: key } = parseRequest(idParam, request.params)
    const patient = getPatientPage(app.tx, app.clock, key)
    if (patient === undefined) throw notFound('NOT_FOUND')
    return patient
  })

  app.get('/desk/staff/:id', async (request) => {
    const { id: key } = parseRequest(idParam, request.params)
    const staff = getStaffPage(app.tx, app.clock, key)
    if (staff === undefined) throw notFound('NOT_FOUND')
    return staff
  })
}
