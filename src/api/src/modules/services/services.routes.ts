/**
 * Routes for the clinic's services, their groups and their prices, under
 * `/api/clinic`. No route rewrites or erases a price, a service or a group.
 */

import type { FastifyInstance, FastifyRequest } from 'fastify'

import { loginOf } from '../../platform/auth/attribution.js'
import { routeGroup } from '../../platform/auth/permissions.js'
import { idParam } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'
import { notFound } from '../../shared/errors/AppError.js'
import { addService } from './add-service.js'
import { changeService } from './change-service.js'
import { getPriceHistory, getPriceList } from './get-price-list.js'
import { addGroup, removeGroup, renameGroup } from './service-groups.js'
import { addServiceBody, changeServiceBody, groupBody, setPricesBody, takeBackBody } from './services.http.js'
import { setPrices } from './set-prices.js'
import { removeService, resumeService, stopService } from './stop-service.js'
import { takeBackPrice } from './take-back-price.js'

export const serviceRoutes = routeGroup('services', async (app: FastifyInstance) => {
  const deps = (request: FastifyRequest) => ({ tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: loginOf(request) })
  const idOf = (request: FastifyRequest): string => parseRequest(idParam, request.params).id

  app.get('/prices', async () => getPriceList(app.tx, app.clock))

  app.post('/prices', async (request, reply) => {
    const input = parseRequest(setPricesBody, request.body)
    return reply.status(201).send(setPrices({ input, ...deps(request) }))
  })

  app.post('/services', async (request, reply) => reply.status(201).send(addService({ input: parseRequest(addServiceBody, request.body), ...deps(request) })))
  app.post('/services/:id', async (request) => changeService({ serviceId: idOf(request), input: parseRequest(changeServiceBody, request.body), ...deps(request) }))
  app.post('/services/:id/stop', async (request) => stopService({ serviceId: idOf(request), ...deps(request) }))
  app.post('/services/:id/resume', async (request) => resumeService({ serviceId: idOf(request), ...deps(request) }))
  app.post('/services/:id/remove', async (request) => removeService({ serviceId: idOf(request), ...deps(request) }))

  app.post('/service-groups', async (request, reply) => reply.status(201).send(addGroup({ ...parseRequest(groupBody, request.body), ...deps(request) })))
  app.post('/service-groups/:id', async (request) => renameGroup({ groupId: idOf(request), ...parseRequest(groupBody, request.body), ...deps(request) }))
  app.post('/service-groups/:id/remove', async (request) => removeGroup({ groupId: idOf(request), ...deps(request) }))

  app.get('/services/:id/prices', async (request) => {
    const history = getPriceHistory(app.tx, app.clock, idOf(request))
    if (history === undefined) throw notFound('NOT_FOUND')
    return history
  })

  app.post('/services/:id/prices/take-back', async (request, reply) =>
    reply.status(201).send(takeBackPrice({ serviceId: idOf(request), ...parseRequest(takeBackBody, request.body), ...deps(request) })))
})
