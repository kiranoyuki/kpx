/**
 * Routes for the clinical record (slice S5), under `/api/clinic` and its
 * staff guard. S5.1 is read-only: the chart and its option lists.
 */

import type { FastifyInstance } from 'fastify'

import { notFound } from '../../shared/errors/AppError.js'
import { parseRequest } from '../../platform/http/request.js'
import { idParam } from '../../platform/http/fields.js'
import { getClinicalOptions, getPatientChart } from './get-chart.js'

export async function clinicalRoutes(app: FastifyInstance): Promise<void> {
  app.get('/clinical-options', async () => getClinicalOptions(app.tx))

  app.get('/patients/:id/chart', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const chart = getPatientChart(app.tx, id)
    if (chart === undefined) throw notFound('NOT_FOUND')
    return chart
  })
}
