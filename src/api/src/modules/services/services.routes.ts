/** Routes for the clinic's services and their prices, under `/api/clinic`. No route rewrites or removes a price. */

import type { FastifyInstance } from 'fastify'

import { loginOf } from '../../platform/auth/attribution.js'
import { routeGroup } from '../../platform/auth/permissions.js'
import { idParam } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'
import { notFound } from '../../shared/errors/AppError.js'
import { getPriceHistory, getPriceList } from './get-price-list.js'
import { setPricesBody, takeBackBody } from './services.http.js'
import { setPrices } from './set-prices.js'
import { takeBackPrice } from './take-back-price.js'

export const serviceRoutes = routeGroup('services', async (app: FastifyInstance) => {
  app.get('/prices', async () => getPriceList(app.tx, app.clock))

  app.post('/prices', async (request, reply) => {
    const actingUserId = loginOf(request)
    const input = parseRequest(setPricesBody, request.body)
    return reply.status(201).send(setPrices({ input, tx: app.tx, clock: app.clock, ids: app.ids, actingUserId }))
  })

  app.get('/services/:id/prices', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const history = getPriceHistory(app.tx, app.clock, id)
    if (history === undefined) throw notFound('NOT_FOUND')
    return history
  })

  app.post('/services/:id/prices/take-back', async (request, reply) => {
    const { id } = parseRequest(idParam, request.params)
    const { from } = parseRequest(takeBackBody, request.body)
    return reply.status(201).send(takeBackPrice({ serviceId: id, from, tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: loginOf(request) }))
  })
})
