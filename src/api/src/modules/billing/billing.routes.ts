/**
 * Routes for billing (slice S6), under `/api/clinic` and its staff guard.
 *
 * Lines are added only while the invoice is a draft. There is deliberately no
 * PUT or PATCH on a line: a line's figures are derived, never typed.
 */

import type { FastifyInstance } from 'fastify'

import { notFound, unauthorized } from '../../shared/errors/AppError.js'
import { STAFF_AUTH_REQUIRED } from '../../platform/auth/principal.js'
import { idParam } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'
import { addLine } from './add-line.js'
import { addLineBody, toAddLineInput } from './add-line.http.js'
import { getInvoiceDetail } from './get-invoice.js'
import { openInvoice } from './open-invoice.js'

export async function billingRoutes(app: FastifyInstance): Promise<void> {
  app.post('/plans/:id/invoices', async (request, reply) => {
    if (request.principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const { id } = parseRequest(idParam, request.params)
    return reply.status(201).send(openInvoice({ input: { planId: id }, tx: app.tx, ids: app.ids }))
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
}
