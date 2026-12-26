/**
 * Routes for visit operations (module 12, slices S7–S11). Registered under
 * `/api/clinic`, whose `onRequest` hook has already refused anyone who is not
 * staff; the principal check below is for the type system.
 */

import type { FastifyInstance } from 'fastify'

import { attributedTo } from '../../platform/auth/attribution.js'
import { routeGroup } from '../../platform/auth/permissions.js'
import { parseRequest } from '../../platform/http/request.js'
import { acceptHandover } from './accept-handover.js'
import { addVisitWait } from './add-visit-wait.js'
import { chairChoiceBody, toRecordChairChoiceInput } from './chair-choice.http.js'
import { followUpTaskBody, sendToDeskBody, toOpenFollowUpTaskInput, toSendToDeskInput } from './checkout.http.js'
import { closeVisit } from './close-visit.js'
import { getChairChoices } from './get-chair-choices.js'
import { getCheckout } from './get-checkout.js'
import { acceptStaffChange, declineStaffChange } from './answer-staff-change.js'
import { readinessBody, readinessBoardQuery, toSetChairReadinessInput } from './chair-readiness.http.js'
import { declineHandover } from './decline-handover.js'
import { getPendingHandovers } from './get-pending-handovers.js'
import { getQueue } from './get-queue.js'
import { getReadinessBoard } from './get-readiness-board.js'
import { getVisitOptions } from './get-visit-options.js'
import { openFollowUpTask } from './open-follow-up-task.js'
import { openVisit } from './open-visit.js'
import { openVisitBody, toOpenVisitInput } from './open-visit.http.js'
import { finishVisit } from './finish-visit.js'
import { leaveChairForDesk } from './leave-chair.js'
import { seatPatient } from './seat-patient.js'
import { declineHandoverBody, finishBody, leaveChairBody, newIssueBody, seatBody, sendToChairBody } from './handovers.http.js'
import { reportNewIssue } from './report-new-issue.js'
import { recordChairChoice } from './record-chair-choice.js'
import { requestStaffChange } from './request-staff-change.js'
import { resolveVisitWait } from './resolve-visit-wait.js'
import { sendToChair } from './send-to-chair.js'
import { sendToDesk } from './send-to-desk.js'
import { setChairReadiness } from './set-chair-readiness.js'
import { staffChangeBody, staffChangeDeclineBody, toRequestStaffChangeInput } from './staff-change.http.js'
import { addWaitBody, resolveWaitBody, toAddVisitWaitInput } from './visit-waits.http.js'

/** Behind the visits group's role guard (`platform/auth/permissions.ts`, slice S14). */
export const visitRoutes = routeGroup('visits', registerVisits)

async function registerVisits(app: FastifyInstance): Promise<void> {
  app.get('/visit-queue', async () => getQueue(app.tx, app.clock))

  app.post('/visits', async (request, reply) => {
    const body = parseRequest(openVisitBody, request.body)
    const visit = openVisit({
      input: toOpenVisitInput(body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      staffId: attributedTo(request),
    })
    return reply.status(201).send(visit)
  })

  app.get('/visit-options', async () => getVisitOptions(app.tx))

  app.post('/visits/:id/waits', async (request, reply) => {
    const visitId = (request.params as { id: string }).id
    const body = parseRequest(addWaitBody, request.body)
    const wait = addVisitWait({ input: toAddVisitWaitInput(visitId, body), tx: app.tx, clock: app.clock, ids: app.ids })
    return reply.status(201).send(wait)
  })

  app.post('/visit-waits/:id/resolve', async (request) => {
    const waitId = (request.params as { id: string }).id
    const body = parseRequest(resolveWaitBody, request.body)
    return resolveVisitWait({ input: { waitId, note: body.note }, tx: app.tx, clock: app.clock, staffId: attributedTo(request) })
  })

  app.get('/chair-readiness', async (request) => {
    const query = parseRequest(readinessBoardQuery, request.query)
    return getReadinessBoard(app.tx, app.clock, query.date ?? null)
  })

  app.post('/appointments/:id/readiness', async (request) => {
    const appointmentId = (request.params as { id: string }).id
    const body = parseRequest(readinessBody, request.body)
    return setChairReadiness({
      input: toSetChairReadinessInput(appointmentId, body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      staffId: attributedTo(request),
    })
  })

  // ---- The handover to the chair (S8.3) ----

  app.post('/visits/:id/send-to-chair', async (request, reply) => {
    const visitId = (request.params as { id: string }).id
    const body = parseRequest(sendToChairBody, request.body ?? {})
    const sent = sendToChair({
      input: { visitId, toUserId: body.toUserId ?? null },
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      staffId: attributedTo(request),
    })
    return reply.status(201).send(sent)
  })

  app.get('/handovers/pending', async () => ({ handovers: getPendingHandovers(app.tx) }))

  app.post('/handovers/:id/accept', async (request) => {
    const handoverId = (request.params as { id: string }).id
    return acceptHandover({ handoverId, tx: app.tx, clock: app.clock, staffId: attributedTo(request) })
  })

  app.post('/handovers/:id/decline', async (request) => {
    const handoverId = (request.params as { id: string }).id
    const body = parseRequest(declineHandoverBody, request.body)
    return declineHandover({ input: { handoverId, reason: body.reason }, tx: app.tx })
  })

  app.post('/visits/:id/new-issue', async (request, reply) => {
    const visitId = (request.params as { id: string }).id
    const body = parseRequest(newIssueBody, request.body)
    const reported = reportNewIssue({ input: { visitId, ...body }, tx: app.tx, clock: app.clock, ids: app.ids })
    return reply.status(201).send(reported)
  })

  // ---- The visit's three moves, one entry each (decisions.md, 2026-12-22) ----

  app.post('/visits/:id/seat', async (request) => {
    const visitId = (request.params as { id: string }).id
    const body = parseRequest(seatBody, request.body ?? {})
    return seatPatient({
      input: { visitId, chairId: body.chairId ?? null, doctorUserId: body.doctorUserId ?? null, assistantUserId: body.assistantUserId ?? null },
      tx: app.tx, clock: app.clock, ids: app.ids, staffId: attributedTo(request),
    })
  })

  app.post('/visits/:id/leave-chair', async (request) => {
    const visitId = (request.params as { id: string }).id
    const body = parseRequest(leaveChairBody, request.body ?? {})
    return leaveChairForDesk({
      input: { visitId, note: body.note ?? null, assistantUserId: body.assistantUserId ?? null },
      tx: app.tx, clock: app.clock, ids: app.ids, staffId: attributedTo(request),
    })
  })

  app.post('/visits/:id/finish', async (request) => {
    const visitId = (request.params as { id: string }).id
    const body = parseRequest(finishBody, request.body ?? {})
    return finishVisit({
      visitId, notInvoicedReason: body.notInvoicedReason ?? null,
      tx: app.tx, clock: app.clock, ids: app.ids, staffId: attributedTo(request),
    })
  })

  // ---- A mid-visit staff change (S8.5) ----

  app.post('/visits/:id/staff-changes', async (request, reply) => {
    const visitId = (request.params as { id: string }).id
    const body = parseRequest(staffChangeBody, request.body)
    const change = requestStaffChange({
      input: toRequestStaffChangeInput(visitId, body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      staffId: attributedTo(request),
    })
    return reply.status(201).send(change)
  })

  app.post('/staff-changes/:id/accept', async (request) => {
    const id = (request.params as { id: string }).id
    return acceptStaffChange({ id, tx: app.tx, clock: app.clock })
  })

  app.post('/staff-changes/:id/decline', async (request) => {
    const id = (request.params as { id: string }).id
    const body = parseRequest(staffChangeDeclineBody, request.body)
    return declineStaffChange({ id, reason: body.reason, tx: app.tx })
  })

  // ---- The at-chair choices (S9) ----

  app.get('/visits/:id/chair-choices', async (request) => {
    return getChairChoices(app.tx, (request.params as { id: string }).id)
  })

  app.post('/visits/:id/chair-choices', async (request, reply) => {
    const visitId = (request.params as { id: string }).id
    const body = parseRequest(chairChoiceBody, request.body)
    const recorded = recordChairChoice({
      input: toRecordChairChoiceInput(visitId, body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      staffId: attributedTo(request),
    })
    return reply.status(201).send(recorded)
  })

  // ---- The end of the visit (S11) ----

  app.post('/visits/:id/send-to-desk', async (request, reply) => {
    const visitId = (request.params as { id: string }).id
    const body = parseRequest(sendToDeskBody, request.body)
    const sent = sendToDesk({
      input: toSendToDeskInput(visitId, body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      staffId: attributedTo(request),
    })
    return reply.status(201).send(sent)
  })

  app.get('/visits/:id/checkout', async (request) => getCheckout(app.tx, (request.params as { id: string }).id))

  app.post('/visits/:id/follow-up-tasks', async (request, reply) => {
    const visitId = (request.params as { id: string }).id
    const body = parseRequest(followUpTaskBody, request.body)
    const task = openFollowUpTask({
      input: toOpenFollowUpTaskInput(visitId, body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      staffId: attributedTo(request),
    })
    return reply.status(201).send(task)
  })

  app.post('/visits/:id/close', async (request) => {
    const visitId = (request.params as { id: string }).id
    return closeVisit({ visitId, tx: app.tx, clock: app.clock, ids: app.ids, staffId: attributedTo(request) })
  })
}
