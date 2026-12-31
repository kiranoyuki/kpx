/**
 * Routes for billing (slice S6), under `/api/clinic` and its staff guard.
 *
 * An invoice's lines can be added and removed only while it is a draft. There
 * is deliberately no PUT or PATCH on a line: a line's figures are derived, never
 * typed, and an issued line is a legal record (rule 30).
 */

import type { FastifyInstance } from 'fastify'

import { attributedTo } from '../../platform/auth/attribution.js'
import { routeGroup } from '../../platform/auth/permissions.js'
import { notFound, unauthorized } from '../../shared/errors/AppError.js'
import { STAFF_AUTH_REQUIRED } from '../../platform/auth/principal.js'
import { idParam } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'
import { clinicDateOf } from '../../shared/time.js'
import { addLine } from './add-line.js'
import { allocatePayment } from './allocate-payment.js'
import { billPlan } from './bill-plan.js'
import { collectInvoice } from './collect-invoice.js'
import { creditLine } from './credit-line.js'
import { getRemoval } from './credit-removed-work.js'
import { applyDeposit, refundDeposit, takeDeposit } from './deposits.js'
import {
  applyDepositBody,
  refundDepositBody,
  takeDepositBody,
  toApplyDepositInput,
  toRefundDepositInput,
  toTakeDepositInput,
} from './deposits.http.js'
import { getPatientDeposits } from './get-deposits.js'
import { getDueToday } from './get-due-today.js'
import { creditBody, removalQuery, toCreditInput } from './credit-line.http.js'
import { addLineBody, invoiceLineParams, toAddLineInput } from './add-line.http.js'
import { getInvoiceDetail } from './get-invoice.js'
import { getPlanBilling } from './get-plan-billing.js'
import { issueInvoice } from './issue-invoice.js'
import { idempotencyKeyOf, issueBody, issuePreviewQuery, toIssueInput } from './issue-invoice.http.js'
import { previewIssue } from './issue-terms.js'
import { openInvoice } from './open-invoice.js'
import { recordPayment } from './record-payment.js'
import { refundPayment } from './refund-payment.js'
import { allocationsBody, collectBody, paymentBody, settleBody, toPaymentInput, toSettleInput } from './record-payment.http.js'
import { removeLine } from './remove-line.js'
import { settleWork } from './settle-work.js'

/** Behind the billing group's role guard (`platform/auth/permissions.ts`, slice S14). */
export const billingRoutes = routeGroup('billing', registerBilling)

async function registerBilling(app: FastifyInstance): Promise<void> {
  app.get('/plans/:id/billing', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const billing = getPlanBilling(app.tx, id, app.clock)
    if (billing === undefined) throw notFound('NOT_FOUND')
    return billing
  })

  // What removing an item, or cancelling the plan, would take off its invoices.
  app.get('/plans/:id/removal', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const { procedureId } = parseRequest(removalQuery, request.query)
    return getRemoval(app.tx, { planId: id, procedureId: procedureId ?? null })
  })

  app.post('/plans/:id/invoices', async (request, reply) => {
    if (request.principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const { id } = parseRequest(idParam, request.params)
    return reply.status(201).send(openInvoice({ input: { planId: id }, tx: app.tx, ids: app.ids }))
  })

  // Money-changing: an Idempotency-Key header is required (conventions.md §7).
  app.post('/plans/:id/bill', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const idempotencyKey = idempotencyKeyOf(request.headers)
    return reply.status(201).send(billPlan({ input: { planId: id, idempotencyKey }, tx: app.tx, clock: app.clock, ids: app.ids }))
  })

  app.get('/invoices/:id', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const invoice = app.tx.read((t) => getInvoiceDetail(t, id))
    if (invoice === undefined) throw notFound('NOT_FOUND')
    return invoice
  })

  app.post('/invoices/:id/lines', async (request, reply) => {
    if (request.principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(addLineBody, request.body)
    const invoice = addLine({ input: toAddLineInput(id, body), tx: app.tx, clock: app.clock, ids: app.ids })
    return reply.status(201).send(invoice)
  })

  // Draft only: rule 30 refuses it once the invoice is issued.
  app.delete('/invoices/:id/lines/:lineId', async (request) => {
    if (request.principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const { id, lineId } = parseRequest(invoiceLineParams, request.params)
    return removeLine({ input: { invoiceId: id, lineId }, tx: app.tx })
  })

  // What issuing would do today: the discount, and the figures it gives.
  app.get('/invoices/:id/issue-preview', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const { voucherCode } = parseRequest(issuePreviewQuery, request.query)
    const today = clinicDateOf(app.clock.now())
    const terms = app.tx.read((t) => previewIssue(t, id, voucherCode ?? null, today))
    if (terms === undefined) throw notFound('NOT_FOUND')
    return terms
  })

  // Money-changing: an Idempotency-Key header is required (conventions.md §7).
  app.post('/invoices/:id/issue', async (request) => {
    if (request.principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const { id } = parseRequest(idParam, request.params)
    const key = idempotencyKeyOf(request.headers)
    const body = parseRequest(issueBody, request.body)
    return issueInvoice({ input: toIssueInput(id, body, key), tx: app.tx, clock: app.clock, ids: app.ids })
  })

  // Money-changing: an Idempotency-Key header is required (conventions.md §7).
  app.post('/invoices/:id/collect', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const idempotencyKey = idempotencyKeyOf(request.headers)
    const body = parseRequest(collectBody, request.body)
    const invoice = collectInvoice({
      input: { invoiceId: id, amountVnd: body.amountVnd, method: body.method, referenceNumber: body.referenceNumber ?? null, idempotencyKey },
      tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: attributedTo(request),
    })
    return reply.status(201).send(invoice)
  })

  // Money-changing: an Idempotency-Key header is required (conventions.md §7).
  app.post('/patients/:id/settlements', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const key = idempotencyKeyOf(request.headers)
    const body = parseRequest(settleBody, request.body)
    const deps = { tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: attributedTo(request) }
    return reply.status(201).send(settleWork({ ...deps, input: toSettleInput(id, body, key) }))
  })

  // Money-changing: an Idempotency-Key header is required (conventions.md §7).
  app.post('/invoices/:id/payments', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const key = idempotencyKeyOf(request.headers)
    const body = parseRequest(paymentBody, request.body)
    const invoice = recordPayment({
      input: toPaymentInput(id, body, key),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      actingUserId: attributedTo(request),
    })
    return reply.status(201).send(invoice)
  })

  // An issued invoice is corrected by a credit line, never by editing (rule 30).
  app.post('/invoices/:id/credits', async (request, reply) => {
    if (request.principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(creditBody, request.body)
    const invoice = creditLine({ input: toCreditInput(id, body), tx: app.tx, clock: app.clock, ids: app.ids })
    return reply.status(201).send(invoice)
  })

  // Money-changing: an Idempotency-Key header is required (conventions.md §7).
  app.post('/invoices/:id/refunds', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const key = idempotencyKeyOf(request.headers)
    const body = parseRequest(paymentBody, request.body)
    const invoice = refundPayment({
      input: toPaymentInput(id, body, key),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      actingUserId: attributedTo(request),
    })
    return reply.status(201).send(invoice)
  })

  // ---- Deposits (S10). Money-changing: each needs an Idempotency-Key. ----

  app.get('/patients/:id/deposits', async (request) => {
    if (request.principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const { id } = parseRequest(idParam, request.params)
    return getPatientDeposits(app.tx, id)
  })

  app.post('/patients/:id/deposits', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const key = idempotencyKeyOf(request.headers)
    const body = parseRequest(takeDepositBody, request.body)
    const deps = { tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: attributedTo(request) }
    return reply.status(201).send(takeDeposit({ ...deps, input: toTakeDepositInput(id, body, key) }))
  })

  app.post('/deposits/:id/refunds', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const key = idempotencyKeyOf(request.headers)
    const body = parseRequest(refundDepositBody, request.body)
    const deps = { tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: attributedTo(request) }
    return reply.status(201).send(refundDeposit({ ...deps, input: toRefundDepositInput(id, body, key) }))
  })

  app.post('/deposits/:id/allocations', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const key = idempotencyKeyOf(request.headers)
    const body = parseRequest(applyDepositBody, request.body)
    const deps = { tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: attributedTo(request) }
    return reply.status(201).send(applyDeposit({ ...deps, input: toApplyDepositInput(id, body, key) }))
  })

  // ---- Collecting per item (S10.2) ----

  app.get('/visits/:id/due', async (request) => {
    if (request.principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const { id } = parseRequest(idParam, request.params)
    return getDueToday(app.tx, id)
  })

  // Money-changing: an Idempotency-Key header is required (conventions.md §7).
  app.post('/payments/:id/allocations', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const key = idempotencyKeyOf(request.headers)
    const body = parseRequest(allocationsBody, request.body)
    const result = allocatePayment({
      input: { paymentId: id, allocations: body.allocations, idempotencyKey: key },
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      actingUserId: attributedTo(request),
    })
    return reply.status(201).send(result)
  })
}
