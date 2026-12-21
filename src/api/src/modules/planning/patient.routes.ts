import type { FastifyInstance } from 'fastify'

import { PATIENT_AUTH_REQUIRED } from '../../platform/auth/principal.js'
import { unauthorized } from '../../shared/errors/AppError.js'
import { getPatientPortalPlans } from './get-patient-plans.js'

export async function patientPlanningRoutes(app: FastifyInstance): Promise<void> {
  app.get('/plans', async (request) => {
    const principal = request.principal
    if (principal.kind !== 'patient') throw unauthorized(PATIENT_AUTH_REQUIRED)
    return { plans: getPatientPortalPlans(app.tx, principal.userId) }
  })
}

/** Demo identities, exposed only while the whole API runs with stub auth enabled. */
export async function mockPatientRoutes(app: FastifyInstance): Promise<void> {
  app.get('/mock-patients', async () => ({
    patients: app.tx.read((t) => t.all<{ id: string; name: string }>(
      t.qb.selectFrom('v_portal_access').select(['id', 'full_name as name'])
        .where('patient_portal', '=', 'yes').orderBy('full_name'),
    )),
  }))
}
