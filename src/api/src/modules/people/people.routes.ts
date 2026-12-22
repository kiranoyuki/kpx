/**
 * Routes for the people module.
 *
 * Registered under `/api/clinic` by `routes.ts`, whose `onRequest` hook has
 * already refused anything that is not staff. The explicit principal check
 * below is for the type system, not for the guard: it can never fail after the
 * hook, and if it somehow does, refusing is the only safe answer.
 */

import type { FastifyInstance } from 'fastify'

import { attributedTo, loginOf } from '../../platform/auth/attribution.js'
import { routeGroup } from '../../platform/auth/permissions.js'
import { idParam } from '../../platform/http/fields.js'
import { parseRequest } from '../../platform/http/request.js'
import { getPatients } from './get-patients.js'
import { getPatientsQuery, toGetPatientsDeps } from './get-patients.http.js'
import {
  registerPatientBody,
  toRegisterPatientInput,
} from './register-patient.http.js'
import { registerPatient } from './register-patient.js'
import { healthBody, staffBody, toSaveStaffInput } from './people-records.http.js'
import { saveHealth } from './save-health.js'
import { saveStaff } from './save-staff.js'

/** Behind the people group's role guard (`platform/auth/permissions.ts`, slice S14). */
export const peopleRoutes = routeGroup('people', registerPeople)

async function registerPeople(app: FastifyInstance): Promise<void> {
  app.get('/patients', async (request) => {
    const query = parseRequest(getPatientsQuery, request.query)
    return { patients: getPatients({ tx: app.tx, ...toGetPatientsDeps(query) }) }
  })

  app.post('/patients', async (request, reply) => {

    const body = parseRequest(registerPatientBody, request.body)
    const patient = registerPatient({
      input: toRegisterPatientInput(body),
      tx: app.tx,
      clock: app.clock,
      ids: app.ids,
      staffId: attributedTo(request),
    })

    return reply.status(201).send(patient)
  })

  app.post('/patients/:id/health', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const b = parseRequest(healthBody, request.body ?? {})
    return saveHealth({
      input: { personId: id, allergies: b.allergies ?? null, medications: b.medications ?? null, conditions: b.conditions ?? null },
      tx: app.tx, clock: app.clock, ids: app.ids, staffId: attributedTo(request),
    })
  })

  app.post('/staff', async (request, reply) => {
    const body = parseRequest(staffBody, request.body)
    return reply.status(201).send(saveStaff({ input: toSaveStaffInput(null, body), tx: app.tx, clock: app.clock, ids: app.ids, staffId: loginOf(request) }))
  })

  app.post('/staff/:id', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(staffBody, request.body)
    return saveStaff({ input: toSaveStaffInput(id, body), tx: app.tx, clock: app.clock, ids: app.ids, staffId: loginOf(request) })
  })
}
