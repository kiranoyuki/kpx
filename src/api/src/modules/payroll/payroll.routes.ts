/** Pay runs (slice S19.2), for the payroll group: the manager and the accountant. */

import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

import { routeGroup } from '../../platform/auth/permissions.js'
import { id, idParam } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'
import { getPayrollRun, getPayrollRuns } from './get-payroll-runs.js'
import { openPayrollRun } from './open-payroll-run.js'

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'month must be YYYY-MM')
const openRunBody = z.object({ staffId: id, month })
const runsQuery = z.object({ month })

export const payrollRoutes = routeGroup('payroll', async (app: FastifyInstance) => {
  app.get('/payroll/runs', async (request) => getPayrollRuns({ tx: app.tx, month: parseRequest(runsQuery, request.query).month }))

  app.get('/payroll/runs/:id', async (request) => getPayrollRun({ tx: app.tx, id: parseRequest(idParam, request.params).id }))

  app.post('/payroll/runs', async (request, reply) => {
    const input = parseRequest(openRunBody, request.body)
    return reply.code(201).send(openPayrollRun({ input, tx: app.tx, ids: app.ids }))
  })
})
