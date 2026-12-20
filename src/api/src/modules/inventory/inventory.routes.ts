/**
 * Routes for stock (slice S15), under `/api/clinic` and the inventory
 * group's role guard. `inventory_log` is a movement history: it has POSTs
 * that add movements and no route that edits or removes one.
 */

import type { FastifyInstance } from 'fastify'

import { routeGroup } from '../../platform/auth/permissions.js'
import { STAFF_AUTH_REQUIRED } from '../../platform/auth/principal.js'
import { idParam } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'
import { unauthorized } from '../../shared/errors/AppError.js'
import { getStock } from './get-stock.js'
import { receiveStockBody, toReceiveStockInput } from './inventory.http.js'
import { receiveStock } from './receive-stock.js'

/** Behind the inventory group's role guard (`platform/auth/permissions.ts`). */
export const inventoryRoutes = routeGroup('inventory', registerInventory)

async function registerInventory(app: FastifyInstance): Promise<void> {
  app.get('/inventory', async () => getStock(app.tx, app.clock))

  app.post('/inventory-items/:id/batches', async (request, reply) => {
    const principal = request.principal
    if (principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(receiveStockBody, request.body)
    const received = receiveStock({
      input: toReceiveStockInput(id, body), tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: principal.userId,
    })
    return reply.status(201).send(received)
  })
}
