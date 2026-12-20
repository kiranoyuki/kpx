/**
 * Routes for the people module.
 *
 * Registered under `/api/clinic` by `routes.ts`, whose `onRequest` hook has
 * already refused anything that is not staff. The explicit principal check
 * below is for the type system, not for the guard: it can never fail after the
 * hook, and if it somehow does, refusing is the only safe answer.
 */

import type { FastifyInstance } from 'fastify'

import { routeGroup } from '../../platform/auth/permissions.js'
import { unauthorized } from '../../shared/errors/AppError.js'
import { parseRequest } from '../../platform/http/request.js'
import { STAFF_AUTH_REQUIRED } from '../../platform/auth/principal.js'
import { getPatients } from './get-patients.js'
import { getPatientsQuery, toGetPatientsDeps } from './get-patients.http.js'
import {
  registerPatientBody,
  toRegisterPatientInput,
} from './register-patient.http.js'
import { registerPatient } from './register-patient.js'

/** Behind the people group's role guard (`platform/auth/permissions.ts`, slice S14). */
export const peopleRoutes = routeGroup('people', registerPeople)

async function registerPeople(app: FastifyInstance): Promise<void> {
  app.get('/patients', async (request) => {
    const query = parseRequest(getPatientsQuery, request.query)
    return { patients: getPatients({ tx: app.tx, ...toGetPatientsDeps(query) }) }
  })

  app.post('/patients', async (request, reply) => {
    const principal = request.principal
    if (principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)

    const body = parseRequest(registerPatientBody, request.body)
    const patient = registerPatient({
      input: toRegisterPatientInput(body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      staffId: principal.userId,
    })

    return reply.status(201).send(patient)
  })
}
