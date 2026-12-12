/**
 * Routes for treatment planning (slice S4), under `/api/clinic` and its staff
 * guard. The principal check in each write is for the type system; the hook
 * has already refused anyone who is not staff.
 *
 * `procedure_decision` is append-only (rules 11 and 12): there is a POST and a
 * GET for decisions and deliberately **nothing else**. No PUT, PATCH or
 * DELETE is registered — a wrong decision is corrected by a further one.
 */

import type { FastifyInstance } from 'fastify'

import { notFound, unauthorized } from '../../shared/errors/AppError.js'
import { parseRequest } from '../../shared/request.js'
import { STAFF_AUTH_REQUIRED } from '../../context/principal.js'
import { createPlan } from './create-plan.js'
import { createPlanBody, toCreatePlanInput } from './create-plan.http.js'
import { idParam } from './fields.http.js'
import { getPatientPlans, getPlanDetail, getPlanningOptions, getProcedureTrail } from './get-plans.js'
import { proposeProcedure } from './propose-procedure.js'
import { proposeProcedureBody, toProposeProcedureInput } from './propose-procedure.http.js'
import { quoteProposal } from './quote-proposal.js'
import { quoteProposalQuery } from './quote-proposal.http.js'
import { recordDecision } from './record-decision.js'
import { recordDecisionBody, toRecordDecisionInput } from './record-decision.http.js'

export async function planningRoutes(app: FastifyInstance): Promise<void> {
  app.get('/planning-options', async () => getPlanningOptions(app.tx))

  app.get('/patients/:id/plans', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    return { plans: getPatientPlans(app.tx, id) }
  })

  app.post('/plans', async (request, reply) => {
    if (request.principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const body = parseRequest(createPlanBody, request.body)
    const plan = createPlan({ input: toCreatePlanInput(body), tx: app.tx, clock: app.clock, ids: app.ids })
    return reply.status(201).send(plan)
  })

  app.get('/plans/:id', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const plan = getPlanDetail(app.tx, id)
    if (plan === undefined) throw notFound('NOT_FOUND')
    return plan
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

  app.get('/plans/:id/quote', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const { today } = parseRequest(quoteProposalQuery, request.query)
    return quoteProposal({ input: { planId: id, today }, tx: app.tx, clock: app.clock })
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
