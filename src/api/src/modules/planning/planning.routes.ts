/**
 * Routes for treatment planning (slice S4), under `/api/clinic` and its staff
 * guard. The principal check in each write is for the type system; the hook
 * has already refused anyone who is not staff.
 */

import type { FastifyInstance } from 'fastify'

import { notFound, unauthorized } from '../../shared/errors/AppError.js'
import { parseRequest } from '../../shared/request.js'
import { STAFF_AUTH_REQUIRED } from '../../context/principal.js'
import { createPlan } from './create-plan.js'
import { createPlanBody, toCreatePlanInput } from './create-plan.http.js'
import { idParam } from './fields.http.js'
import { getPatientPlans, getPlanDetail } from './get-plans.js'

export async function planningRoutes(app: FastifyInstance): Promise<void> {
  app.post('/plans', async (request, reply) => {
    if (request.principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const body = parseRequest(createPlanBody, request.body)
    const plan = createPlan({ input: toCreatePlanInput(body), tx: app.tx, clock: app.clock, ids: app.ids })
    return reply.status(201).send(plan)
  })

  app.get('/patients/:id/plans', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    return { plans: getPatientPlans(app.tx, id) }
  })

  app.get('/plans/:id', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const plan = getPlanDetail(app.tx, id)
    if (plan === undefined) throw notFound('NOT_FOUND')
    return plan
  })
}
