/**
 * Routes for treatment planning (slice S4), under `/api/clinic` and its staff
 * guard.
 */

import type { FastifyInstance, FastifyRequest } from 'fastify'

import { attributedTo, loginOf } from '../../platform/auth/attribution.js'
import { routeGroup } from '../../platform/auth/permissions.js'
import { notFound } from '../../shared/errors/AppError.js'
import { parseRequest } from '../../platform/http/request.js'
import { addServices } from './add-services.js'
import { addServicesBody, toAddServicesInput } from './add-services.http.js'
import { createPlan } from './create-plan.js'
import { createPlanBody, toCreatePlanInput } from './create-plan.http.js'
import { idParam } from '../../platform/http/fields.js'
import { getPlanBoard, getPlanDetail, getPlanningOptions, getProcedureTrail } from './get-plans.js'
import { proposeProcedure, proposeProcedures } from './propose-procedure.js'
import { proposeProcedureBody, proposeProceduresBody, toProposeProcedureInput } from './propose-procedure.http.js'
import { recordDecision } from './record-decision.js'
import { recordDecisionBody, toRecordDecisionInput } from './record-decision.http.js'
import { quoteProposal } from './quote-proposal.js'
import { quoteProposalQuery } from './quote-proposal.http.js'
import { acceptBody, discountBody, moveBody, noteBody, reasonBody } from './plan-moves.http.js'
import { acceptProcedures } from './accept-procedures.js'
import { approveDiscount } from './approve-discount.js'
import { bookProcedure } from './book-procedure.js'
import { bookProcedureBody, toBookProcedureInput } from './book-procedure.http.js'
import { cancelPlan } from './cancel-plan.js'
import { moveProcedure } from './move-procedure.js'
import { completePlan } from './complete-plan.js'

/** Behind the planning group's role guard (`platform/auth/permissions.ts`, slice S14). */
export const planningRoutes = routeGroup('planning', registerPlanning)

async function registerPlanning(app: FastifyInstance): Promise<void> {
  /** What every command here takes: whose act it was, and the login recording it. */
  const move = (request: FastifyRequest) => ({
    tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: attributedTo(request), recordedBy: loginOf(request),
  })

  app.get('/planning-options', async () => getPlanningOptions(app.tx, app.clock))

  app.get('/plans', async () => ({ plans: getPlanBoard(app.tx, app.clock, null) }))

  app.post('/plans', async (request, reply) => {
    const body = parseRequest(createPlanBody, request.body)
    const plan = createPlan({ input: toCreatePlanInput(body), ...move(request) })
    return reply.status(201).send(plan)
  })

  app.get('/patients/:id/plans', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    return { plans: getPlanBoard(app.tx, app.clock, id) }
  })

  app.get('/plans/:id', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const plan = getPlanDetail(app.tx, app.clock, id)
    if (plan === undefined) throw notFound('NOT_FOUND')
    return plan
  })

  app.get('/plans/:id/quote', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const { today } = parseRequest(quoteProposalQuery, request.query)
    return quoteProposal({ input: { planId: id, today }, tx: app.tx, clock: app.clock })
  })

  // ---- The plan's moves; the patient's yes starts it (decisions.md, 2026-12-23) ----

  app.post('/plans/:id/complete', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(noteBody, request.body ?? {})
    return completePlan({ input: { planId: id, note: body.note ?? null }, ...move(request) })
  })

  app.post('/plans/:id/cancel', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(reasonBody, request.body ?? {})
    return cancelPlan({ input: { planId: id, reason: body.reason ?? null }, ...move(request) })
  })

  app.post('/plans/:id/discount', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(discountBody, request.body)
    return reply.status(201).send(approveDiscount({ input: { planId: id, ...body }, ...move(request), approverId: loginOf(request) }))
  })

  app.post('/plans/:id/acceptances', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(acceptBody, request.body)
    const decisions = acceptProcedures({ input: { planId: id, procedureIds: body.procedureIds, note: body.note ?? null, clinicalJustification: body.clinicalJustification ?? null }, ...move(request) })
    return reply.status(201).send({ decisions })
  })

  app.post('/procedures/:id/appointments', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(bookProcedureBody, request.body)
    const booked = bookProcedure({ procedureId: id, input: toBookProcedureInput(body), clinicalJustification: body.clinicalJustification ?? null, ...move(request) })
    return reply.status(201).send(booked)
  })

  app.post('/procedures/:id/moves', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const { reason } = parseRequest(moveBody, request.body)
    return reply.status(201).send(moveProcedure({ input: { procedureId: id, reason }, ...move(request) }))
  })

  app.post('/plans/:id/procedures', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(proposeProcedureBody, request.body)
    const procedure = proposeProcedure({
      input: toProposeProcedureInput(id, body),
      ...move(request),
    })
    return reply.status(201).send(procedure)
  })

  app.post('/plans/:id/procedure-batches', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(proposeProceduresBody, request.body)
    const procedures = proposeProcedures({ inputs: body.procedures.map((p) => toProposeProcedureInput(id, p)), ...move(request) })
    return reply.status(201).send({ procedures })
  })

  app.post('/patients/:id/procedure-batches', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(addServicesBody, request.body)
    return reply.status(201).send(addServices({ input: toAddServicesInput(id, body), ...move(request) }))
  })

  app.get('/procedures/:id/decisions', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    return { decisions: getProcedureTrail(app.tx, id) }
  })

  app.post('/procedures/:id/decisions', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(recordDecisionBody, request.body)
    const decision = recordDecision({
      input: toRecordDecisionInput(id, body),
      ...move(request),
    })
    return reply.status(201).send(decision)
  })
}
