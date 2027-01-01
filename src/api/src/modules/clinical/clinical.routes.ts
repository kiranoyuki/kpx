/**
 * Routes for the clinical record (slice S5), under `/api/clinic` and its
 * staff guard. The principal check in each write is for the type system; the
 * hook has already refused anyone who is not staff.
 *
 * `tooth_condition` is append-only (rule 15): findings have a POST and an
 * "entered in error" verb and deliberately **no** PUT, PATCH or DELETE. A
 * wrong finding stays on the record, marked as a mistake.
 *
 * `procedure_tooth` is the opposite: planning data that says where work will
 * happen. A wrong link is removed with DELETE, but only while the work has
 * not started (`domain/tooth-links.ts`); after that the teeth are part of the
 * record of work done.
 *
 * `clinical_entry_log` is read-only here (rule 129): one GET for a patient's
 * trail, and no route that edits or removes a row. Every clinical write
 * above appends its own row (rule 127).
 */

import type { FastifyInstance } from 'fastify'

import { attributedTo, loginOf } from '../../platform/auth/attribution.js'
import { routeGroup } from '../../platform/auth/permissions.js'
import { notFound, unauthorized } from '../../shared/errors/AppError.js'
import { parseRequest } from '../../platform/http/request.js'
import { STAFF_AUTH_REQUIRED } from '../../platform/auth/principal.js'
import { completeSession } from './complete-session.js'
import { confirmProcedureTooth } from './confirm-procedure-tooth.js'
import { correctFinding } from './correct-finding.js'
import { correctSession } from './correct-session.js'
import { getClinicalTrail } from './get-clinical-trail.js'
import { idParam } from '../../platform/http/fields.js'
import { getClinicalOptions, getPatientChart } from './get-chart.js'
import { chartQuery, confirmProcedureToothBody, markFindingBody, procedureToothParams } from './fields.http.js'
import { linkProcedureTooth } from './link-procedure-tooth.js'
import { linkProcedureToothBody, toLinkProcedureToothInput } from './link-procedure-tooth.http.js'
import { markFindingEnteredInError } from './mark-finding-entered-in-error.js'
import { openRecord } from './open-record.js'
import { openRecordBody, toOpenRecordInput } from './open-record.http.js'
import { recordFindings } from './record-findings.js'
import { unlinkProcedureTooth } from './unlink-procedure-tooth.js'
import { findingBody, recordFindingsBody, toFindingInput, toRecordFindingsInput } from './record-findings.http.js'
import {
  completeSessionBody,
  correctSessionBody,
  recordSessionBody,
  startSessionBody,
  toCompleteSessionInput,
  toCorrectSessionInput,
  toStartSessionInput,
} from './session.http.js'
import { recordSession } from './record-session.js'
import { startSession } from './start-session.js'

/** Behind the clinical group's role guard (`platform/auth/permissions.ts`, slice S14). */
export const clinicalRoutes = routeGroup('clinical', registerClinical)

async function registerClinical(app: FastifyInstance): Promise<void> {
  app.get('/clinical-options', async () => getClinicalOptions(app.tx))

  app.get('/patients/:id/chart', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const { record } = parseRequest(chartQuery, request.query)
    const chart = getPatientChart(app.tx, id, record)
    if (chart === undefined) throw notFound('NOT_FOUND')
    return chart
  })

  app.get('/patients/:id/clinical-trail', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const trail = getClinicalTrail(app.tx, id)
    if (trail === undefined) throw notFound('NOT_FOUND')
    return trail
  })

  app.post('/patients/:id/clinical-records', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(openRecordBody, request.body)
    const record = openRecord({ input: toOpenRecordInput(id, body), tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: attributedTo(request) })
    return reply.status(201).send(record)
  })

  app.post('/patients/:id/findings', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(recordFindingsBody, request.body)
    const findings = recordFindings({
      input: toRecordFindingsInput(id, body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      actingUserId: attributedTo(request),
    })
    return reply.status(201).send({ findings })
  })

  // Rule 15: a new entry in the place of the old one, which stays.
  app.post('/findings/:id/corrections', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(findingBody, request.body)
    const finding = correctFinding({ input: { findingId: id, ...toFindingInput(body) }, tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: attributedTo(request) })
    return reply.status(201).send(finding)
  })

  app.post('/findings/:id/entered-in-error', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const { reason } = parseRequest(markFindingBody, request.body ?? {})
    return markFindingEnteredInError({
      input: { findingId: id, reason: reason ?? null },
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      actingUserId: attributedTo(request),
    })
  })

  app.post('/procedures/:id/teeth', async (request, reply) => {
    if (request.principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(linkProcedureToothBody, request.body)
    const link = linkProcedureTooth({ input: toLinkProcedureToothInput(id, body), tx: app.tx, ids: app.ids })
    return reply.status(201).send(link)
  })

  app.post('/procedures/:id/sessions', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(startSessionBody, request.body)
    const session = startSession({
      input: toStartSessionInput(id, body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      actingUserId: attributedTo(request),
      recordedBy: loginOf(request),
    })
    return reply.status(201).send(session)
  })

  app.post('/procedures/:id/session-records', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(recordSessionBody, request.body ?? {})
    const session = recordSession({
      input: {
        procedureId: id, performedBy: body.performedBy ?? null, assistantId: body.assistantId, sessionsDone: body.sessionsDone,
        progressNote: body.progressNote ?? null, nextStepNote: body.nextStepNote ?? null,
        clinicalJustification: body.clinicalJustification ?? null, treated: body.treated,
      },
      tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: attributedTo(request), recordedBy: loginOf(request),
    })
    return reply.status(201).send(session)
  })

  app.post('/sessions/:id/complete', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(completeSessionBody, request.body ?? {})
    return completeSession({
      input: toCompleteSessionInput(id, body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      actingUserId: attributedTo(request),
    })
  })

  app.post('/sessions/:id/corrections', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(correctSessionBody, request.body ?? {})
    return correctSession({
      input: toCorrectSessionInput(id, body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      actingUserId: attributedTo(request),
    })
  })

  app.post('/procedures/:id/teeth/:linkId/confirmation', async (request) => {
    if (request.principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const { id, linkId } = parseRequest(procedureToothParams, request.params)
    const { findingId } = parseRequest(confirmProcedureToothBody, request.body ?? {})
    return confirmProcedureTooth({ input: { procedureId: id, linkId, findingId }, tx: app.tx })
  })

  // procedure_tooth is planning data, not history: a wrong link is removed (domain/tooth-links.ts).
  app.delete('/procedures/:id/teeth/:linkId', async (request) => {
    if (request.principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const { id, linkId } = parseRequest(procedureToothParams, request.params)
    return unlinkProcedureTooth({ input: { procedureId: id, linkId }, tx: app.tx })
  })
}
