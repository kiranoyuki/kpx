/**
 * Commission reads (slice S19), behind the payroll group's guard: the manager
 * and the accountant. Entries are written only by the work that earns them
 * (completing a session, issuing an invoice); no route writes one.
 */

import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

import { routeGroup } from '../../platform/auth/permissions.js'
import { id } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'
import { getCommission, getEarningStaff } from './get-commission.js'

const commissionQuery = z.object({ staffId: id, month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'month must be YYYY-MM').optional() })

export const commissionRoutes = routeGroup('payroll', async (app: FastifyInstance) => {
  app.get('/commission/staff', async () => getEarningStaff({ tx: app.tx }))

  app.get('/commission', async (request) => {
    const { staffId, month } = parseRequest(commissionQuery, request.query)
    return getCommission({ tx: app.tx, clock: app.clock, staffId, month: month ?? null })
  })
})
