/** Routes for the ledger (module 13), under `/api/clinic`. Zod lives here: two small shapes. */

import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

import { attributedTo } from '../../platform/auth/attribution.js'
import { routeGroup } from '../../platform/auth/permissions.js'
import { id, optionalId, optionalText } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'
import { correctAttribution } from './correct-attribution.js'
import { getLedger } from './get-ledger.js'
import { ENTRY_KINDS } from './ledger.repository.js'

const ledgerQuery = z.object({
  planId: optionalId,
  personId: optionalId,
  byUserId: optionalId,
  role: z.enum(['Manager', 'Doctor', 'Receptionist', 'Assistant', 'Accountant', 'Patient']).optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(40),
})

const correctionBody = z.object({ entryKind: z.enum(ENTRY_KINDS), entryId: id, nowBy: id, reason: optionalText(1000) })

export const ledgerRoutes = routeGroup('ledger', registerLedger)

async function registerLedger(app: FastifyInstance): Promise<void> {
  app.get('/ledger', async (request) => {
    const q = parseRequest(ledgerQuery, request.query)
    return getLedger(app.tx, {
      planId: q.planId ?? null, patientUserId: q.personId ?? null, byUserId: q.byUserId ?? null, role: q.role ?? null, from: null, until: null,
    }, q.limit)
  })

  app.post('/ledger/corrections', async (request, reply) => {
    const body = parseRequest(correctionBody, request.body)
    const corrected = correctAttribution({
      input: { kind: body.entryKind, entryId: body.entryId, nowBy: body.nowBy, reason: body.reason ?? null },
      tx: app.tx, clock: app.clock, ids: app.ids, correctedBy: attributedTo(request),
    })
    return reply.status(201).send(corrected)
  })
}
