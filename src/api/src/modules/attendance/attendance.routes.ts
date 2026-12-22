/**
 * Routes for attendance (slice S18), under `/api/clinic`. Two route groups:
 * everyone clocks themselves in and out and reads their own month
 * (`attendance`); the manager and accountant read anyone's, log a shift from
 * a timesheet and correct an unpaid one (`payroll`). No route deletes a shift.
 */

import type { FastifyInstance } from 'fastify'

import { attributedTo } from '../../platform/auth/attribution.js'
import { routeGroup } from '../../platform/auth/permissions.js'
import { STAFF_AUTH_REQUIRED } from '../../platform/auth/principal.js'
import { idParam } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'
import { unauthorized } from '../../shared/errors/AppError.js'
import { correctShiftBody, logShiftBody, monthQuery, staffMonthQuery, toShiftTimes } from './attendance.http.js'
import { clockIn, clockOut } from './clock.js'
import { getHourlyStaff, getMyAttendance, getStaffAttendance } from './get-attendance.js'
import { correctShift, logShift } from './log-shift.js'

function staffUserId(principal: { kind: string; userId?: string }): string {
  if (principal.kind !== 'staff' || principal.userId === undefined) throw unauthorized(STAFF_AUTH_REQUIRED)
  return principal.userId
}

/** Behind the attendance group's role guard: every role. */
export const attendanceRoutes = routeGroup('attendance', async (app: FastifyInstance) => {
  app.get('/attendance/me', async (request) => {
    const { month } = parseRequest(monthQuery, request.query)
    return getMyAttendance({ tx: app.tx, clock: app.clock, actingUserId: staffUserId(request.principal), month: month ?? null })
  })
  app.post('/attendance/clock-in', async (request, reply) =>
    reply.status(201).send(clockIn({ tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: attributedTo(request) })))
  app.post('/attendance/clock-out', async (request) =>
    clockOut({ tx: app.tx, clock: app.clock, actingUserId: attributedTo(request) }))
})

/** Behind the payroll group's role guard: the manager and the accountant. */
export const payrollAttendanceRoutes = routeGroup('payroll', async (app: FastifyInstance) => {
  app.get('/attendance/hourly-staff', async () => getHourlyStaff({ tx: app.tx, clock: app.clock }))
  app.get('/attendance', async (request) => {
    const { staffId, month } = parseRequest(staffMonthQuery, request.query)
    return getStaffAttendance({ tx: app.tx, clock: app.clock, staffId, month: month ?? null })
  })
  app.post('/attendance', async (request, reply) => {
    staffUserId(request.principal)
    const body = parseRequest(logShiftBody, request.body)
    const shift = logShift({ input: { ...toShiftTimes(body), staffId: body.staffId, notes: body.notes ?? null }, tx: app.tx, ids: app.ids })
    return reply.status(201).send(shift)
  })
  app.post('/attendance/:id/correct', async (request) => {
    const actingUserId = staffUserId(request.principal)
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(correctShiftBody, request.body)
    return correctShift({ shiftId: id, input: { ...toShiftTimes(body), reason: body.reason }, tx: app.tx, actingUserId })
  })
})
