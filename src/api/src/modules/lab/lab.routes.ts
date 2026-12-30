/** Routes for work made by an outside labo, under `/api/clinic`. No route erases an order or a trip. */

import type { FastifyInstance, FastifyRequest } from 'fastify'

import { attributedTo, loginOf } from '../../platform/auth/attribution.js'
import { routeGroup } from '../../platform/auth/permissions.js'
import { idParam } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'
import { cancelOrder } from './cancel-order.js'
import { changeOrder } from './change-order.js'
import { findOrders } from './find-orders.js'
import { fitWork } from './fit-work.js'
import { getLabCosts } from './get-lab-costs.js'
import { getLastPrices } from './get-last-prices.js'
import { getPatientLabOrders, getPlanLabOrders, getLabs } from './get-lab-orders.js'
import { cancelBody, changeOrderBody, costsQuery, findOrdersQuery, fitBody, labBody, receiveBody, sendAgainBody, sendWorkBody, toChangeOrder, toSendWork } from './lab.http.js'
import { receiveWork } from './receive-work.js'
import { addLab, changeLab } from './save-lab.js'
import { sendAgain } from './send-again.js'
import { sendWork } from './send-work.js'

export const labRoutes = routeGroup('lab', async (app: FastifyInstance) => {
  const deps = (request: FastifyRequest) => ({ tx: app.tx, clock: app.clock, ids: app.ids, actingUserId: attributedTo(request), recordedBy: loginOf(request) })
  const idOf = (request: FastifyRequest): string => parseRequest(idParam, request.params).id

  app.get('/labs', async () => getLabs(app.tx))
  app.get('/labs/costs', async (request) => getLabCosts(app.tx, app.clock, parseRequest(costsQuery, request.query)))
  app.post('/labs', async (request, reply) => reply.status(201).send(addLab({ input: parseRequest(labBody, request.body), ...deps(request) })))
  app.post('/labs/:id', async (request) => changeLab({ input: { id: idOf(request), ...parseRequest(labBody, request.body) }, tx: app.tx }))
  app.get('/lab-orders', async (request) => findOrders(app.tx, app.clock, parseRequest(findOrdersQuery, request.query)))
  app.get('/plans/:id/lab-orders', async (request) => getPlanLabOrders(app.tx, app.clock, idOf(request)))
  app.get('/plans/:id/lab-prices', async (request) => getLastPrices(app.tx, idOf(request)))
  app.get('/patients/:id/lab-orders', async (request) => getPatientLabOrders(app.tx, app.clock, idOf(request)))

  app.post('/lab-orders', async (request, reply) => reply.status(201).send(sendWork({ input: toSendWork(parseRequest(sendWorkBody, request.body)), ...deps(request) })))
  app.post('/lab-orders/:id/receive', async (request) => receiveWork({ input: { orderId: idOf(request), ...parseRequest(receiveBody, request.body) }, ...deps(request) }))
  app.post('/lab-orders/:id/send-again', async (request) => sendAgain({ input: { orderId: idOf(request), ...parseRequest(sendAgainBody, request.body) }, ...deps(request) }))
  app.post('/lab-orders/:id/fit', async (request) => fitWork({ input: { orderId: idOf(request), ...parseRequest(fitBody, request.body) }, ...deps(request) }))
  app.post('/lab-orders/:id/change', async (request) => changeOrder({ input: toChangeOrder(idOf(request), parseRequest(changeOrderBody, request.body)), ...deps(request) }))
  app.post('/lab-orders/:id/cancel', async (request) => cancelOrder({ input: { orderId: idOf(request), ...parseRequest(cancelBody, request.body) }, ...deps(request) }))
})
