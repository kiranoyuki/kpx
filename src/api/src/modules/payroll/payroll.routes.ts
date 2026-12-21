/** Pay runs (slice S19.2), for the payroll group: the manager and the accountant. */

import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

import { ROLE_NOT_PERMITTED, routeGroup } from '../../platform/auth/permissions.js'
import { STAFF_AUTH_REQUIRED } from '../../platform/auth/principal.js'
import { id, idParam } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'
import { forbidden, unauthorized } from '../../shared/errors/AppError.js'
import { approvePayrollRun, payPayrollRun } from './approve-payroll-run.js'
import { getPaidStaff, getPayrollRun, getPayrollRuns, regatherPayrollRun } from './get-payroll-runs.js'
import { getReceptionistKpi } from './get-receptionist-kpi.js'
import { openPayrollRun } from './open-payroll-run.js'
import { raiseAdjustment } from './raise-adjustment.js'

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'month must be YYYY-MM')
const openRunBody = z.object({ staffId: id, month })
const runsQuery = z.object({ month })
const vnd = z.number().int().min(0)
/** The figures the manager was shown, and approves. */
const approveBody = z.object({ hoursWorked: z.number().min(0), basePayVnd: vnd, commissionVnd: vnd, creditsVnd: vnd, debitsVnd: vnd })
const optionalLink = z.preprocess((v) => (v === '' ? undefined : v), id.optional())
const adjustmentBody = z.object({
  staffId: id,
  direction: z.enum(['Credit', 'Debit']),
  amountVnd: z.number().int().positive(),
  reason: z.string().trim().min(1).max(1000),
  relatedCommissionEntryId: optionalLink,
  relatedInvoiceId: optionalLink,
  relatedFailureId: optionalLink,
})

export const payrollRoutes = routeGroup('payroll', async (app: FastifyInstance) => {
  app.get('/payroll/runs', async (request) => getPayrollRuns({ tx: app.tx, month: parseRequest(runsQuery, request.query).month }))

  app.get('/payroll/staff', async (request) => getPaidStaff({ tx: app.tx, month: parseRequest(runsQuery, request.query).month }))

  app.get('/payroll/receptionist-kpi', async (request) => getReceptionistKpi({ tx: app.tx, month: parseRequest(runsQuery, request.query).month }))

  app.get('/payroll/runs/:id', async (request) => getPayrollRun({ tx: app.tx, id: parseRequest(idParam, request.params).id }))

  app.post('/payroll/runs', async (request, reply) => {
    const input = parseRequest(openRunBody, request.body)
    return reply.code(201).send(openPayrollRun({ input, tx: app.tx, ids: app.ids }))
  })

  app.post('/payroll/runs/:id/gather', async (request) => regatherPayrollRun({ tx: app.tx, id: parseRequest(idParam, request.params).id }))

  // Approval is the manager's: the accountant prepares the run, the manager signs it off.
  app.post('/payroll/runs/:id/approve', async (request) => {
    const principal = request.principal
    if (principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    if (principal.role !== 'Manager') throw forbidden(ROLE_NOT_PERMITTED)
    const { id } = parseRequest(idParam, request.params)
    return approvePayrollRun({ id, approved: parseRequest(approveBody, request.body), tx: app.tx, clock: app.clock, actingUserId: principal.userId })
  })

  app.post('/payroll/runs/:id/pay', async (request) => payPayrollRun({ id: parseRequest(idParam, request.params).id, tx: app.tx, clock: app.clock }))

  app.post('/payroll/adjustments', async (request, reply) => {
    const principal = request.principal
    if (principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const body = parseRequest(adjustmentBody, request.body)
    const input = {
      ...body,
      relatedCommissionEntryId: body.relatedCommissionEntryId ?? null,
      relatedInvoiceId: body.relatedInvoiceId ?? null,
      relatedFailureId: body.relatedFailureId ?? null,
    }
    return reply.code(201).send(raiseAdjustment({ input, tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: principal.userId }))
  })
})
