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
import { addStaff } from './add-staff.js'
import { deleteStaff } from './delete-staff.js'
import { editStaff } from './edit-staff.js'
import { getPatients } from './get-patients.js'
import { getPatientsQuery, toGetPatientsDeps } from './get-patients.http.js'
import {
  registerPatientBody,
  toRegisterPatientInput,
} from './register-patient.http.js'
import { registerPatient } from './register-patient.js'
import { addStaffBody, editStaffBody, healthBody, toAddStaffInput, toEditStaffInput, hoursBody, leaveBody, returnBody, wageBody } from './people-records.http.js'
import { leaveStaff, returnStaff } from './leave-staff.js'
import { saveHealth } from './save-health.js'
import { setWage } from './set-wage.js'
import { setWeeklyHours } from './set-weekly-hours.js'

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
    const body = parseRequest(addStaffBody, request.body)
    return reply.status(201).send(addStaff({ input: toAddStaffInput(body), tx: app.tx, clock: app.clock, ids: app.ids, staffId: loginOf(request) }))
  })

  app.post('/staff/:id', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const body = parseRequest(editStaffBody, request.body)
    return editStaff({ input: toEditStaffInput(id, body), tx: app.tx })
  })

  app.post('/staff/:id/hours', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    return setWeeklyHours({ input: { staffId: id, ...parseRequest(hoursBody, request.body) }, tx: app.tx, ids: app.ids })
  })

  app.post('/staff/:id/leave', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    return leaveStaff({ input: { staffId: id, ...parseRequest(leaveBody, request.body) }, tx: app.tx, clock: app.clock })
  })

  app.post('/staff/:id/return', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    return returnStaff({ input: { staffId: id, ...parseRequest(returnBody, request.body) }, tx: app.tx })
  })

  app.delete('/staff/:id', async (request) => deleteStaff({ staffId: parseRequest(idParam, request.params).id, tx: app.tx }))

  app.post('/staff/:id/wage', async (request) => {
    const { id } = parseRequest(idParam, request.params)
    const { reason, ...b } = parseRequest(wageBody, request.body)
    return setWage({ input: { ...b, staffId: id, reason: reason ?? null }, tx: app.tx, ids: app.ids, staffId: loginOf(request) })
  })
}
