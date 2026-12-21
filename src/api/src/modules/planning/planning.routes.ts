/**
 * Routes for treatment planning (slice S4), under `/api/clinic` and its staff
 * guard. The principal check in each write is for the type system; the hook
 * has already refused anyone who is not staff.
 */

import type { FastifyInstance } from 'fastify'

import { ROLE_NOT_PERMITTED, routeGroup } from '../../platform/auth/permissions.js'
import { forbidden, notFound, unauthorized } from '../../shared/errors/AppError.js'
import { parseRequest } from '../../platform/http/request.js'
import { STAFF_AUTH_REQUIRED } from '../../platform/auth/principal.js'
import { createPlan } from './create-plan.js'
import { createPlanBody, toCreatePlanInput } from './create-plan.http.js'
import { idParam } from '../../platform/http/fields.js'
import { getPatientPlans, getPlanDetail, getPlanningOptions, getProcedureTrail } from './get-plans.js'
import { proposeProcedure } from './propose-procedure.js'
import { proposeProcedureBody, toProposeProcedureInput } from './propose-procedure.http.js'
import { recordDecision } from './record-decision.js'
import { recordDecisionBody, toRecordDecisionInput } from './record-decision.http.js'
import { quoteProposal } from './quote-proposal.js'
import { quoteProposalQuery } from './quote-proposal.http.js'
import { reviewPlanInput, submitPlanInput } from './plan-approval.http.js'
import { submitPlan } from './submit-plan.js'
import { reviewPlan } from './review-plan.js'

/** Behind the planning group's role guard (`platform/auth/permissions.ts`, slice S14). */
export const planningRoutes = routeGroup('planning', registerPlanning)

async function registerPlanning(app: FastifyInstance): Promise<void> {
  app.get('/planning-options', async () => getPlanningOptions(app.tx))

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

  app.get('/plans/:id/quote', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const { today } = parseRequest(quoteProposalQuery, request.query)
    return quoteProposal({ input: { planId: id, today }, tx: app.tx, clock: app.clock })
  })

  app.post('/plans/:id/submit', async (request) => {
    const principal = request.principal
    if (principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    if (!['Manager', 'Doctor'].includes(principal.role)) throw forbidden(ROLE_NOT_PERMITTED)
    return submitPlan({
      input: submitPlanInput(request.params, request.body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      actingUserId: principal.userId,
      mayActForOthers: principal.role === 'Manager',
    })
  })

  app.post('/plans/:id/review', async (request) => {
    const principal = request.principal
    if (principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    if (principal.role !== 'Manager') throw forbidden(ROLE_NOT_PERMITTED)
    return reviewPlan({
      input: reviewPlanInput(request.params, request.body),
      tx: app.tx,
      clock: app.clock,
      actingUserId: principal.userId,
    })
  })

  app.post('/plans/:id/procedures', async (request, reply) => {
    const principal = request.principal
    if (principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(proposeProcedureBody, request.body)
    const procedure = proposeProcedure({
      input: toProposeProcedureInput(id, body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      actingUserId: principal.userId,
    })
    return reply.status(201).send(procedure)
  })

  app.get('/procedures/:id/decisions', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    return { decisions: getProcedureTrail(app.tx, id) }
  })

  app.post('/procedures/:id/decisions', async (request, reply) => {
    const principal = request.principal
    if (principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(recordDecisionBody, request.body)
    const decision = recordDecision({
      input: toRecordDecisionInput(id, body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      actingUserId: principal.userId,
    })
    return reply.status(201).send(decision)
  })
}
