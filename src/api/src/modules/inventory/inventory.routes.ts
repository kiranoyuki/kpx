/**
 * Routes for stock (slice S15), under `/api/clinic` and the inventory
 * group's role guard. `inventory_log` is a movement history: it has POSTs
 * that add movements and no route that edits or removes one.
 */

import type { FastifyInstance } from 'fastify'

import { attributedTo } from '../../platform/auth/attribution.js'
import { routeGroup } from '../../platform/auth/permissions.js'
import { idParam } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'
import { addItem } from './add-item.js'
import { changeItem } from './change-item.js'
import { consumeStock } from './consume-stock.js'
import { getMaterials } from './get-materials.js'
import { getStock } from './get-stock.js'
import { addItemBody, changeItemBody, consumeStockBody, receiveStockBody, toAddItemInput, toConsumeStockInput, toReceiveStockInput, writeOffBody } from './inventory.http.js'
import { receiveStock } from './receive-stock.js'
import { writeOffLot } from './write-off-lot.js'

/** Behind the inventory group's role guard (`platform/auth/permissions.ts`). */
export const inventoryRoutes = routeGroup('inventory', registerInventory)

async function registerInventory(app: FastifyInstance): Promise<void> {
  app.get('/inventory', async () => getStock(app.tx, app.clock))

  app.post('/inventory-items', async (request, reply) => {
    const body = parseRequest(addItemBody, request.body)
    const added = addItem({ input: toAddItemInput(body), tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: attributedTo(request) })
    return reply.status(201).send(added)
  })

  app.post('/inventory-items/:id', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    return changeItem({ itemId: id, input: parseRequest(changeItemBody, request.body), tx: app.tx })
  })

  app.post('/inventory-items/:id/batches', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(receiveStockBody, request.body)
    const received = receiveStock({
      input: toReceiveStockInput(id, body), tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: attributedTo(request),
    })
    return reply.status(201).send(received)
  })

  app.post('/inventory-items/:id/consumptions', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(consumeStockBody, request.body)
    const consumed = consumeStock({
      input: toConsumeStockInput(id, body), tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: attributedTo(request),
    })
    return reply.status(201).send(consumed)
  })

  app.post('/inventory-batches/:id/write-off', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(writeOffBody, request.body ?? {})
    const written = writeOffLot({
      batchId: id, notes: body.notes ?? null, tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: attributedTo(request),
    })
    return reply.status(201).send(written)
  })

  app.get('/procedures/:id/materials', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    return getMaterials(app.tx, id)
  })
}
