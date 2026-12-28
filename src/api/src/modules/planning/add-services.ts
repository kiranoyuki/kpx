/**
 * Add services for a patient from their clinical record, where there may be no
 * plan yet (`decisions.md`, 2026-12-27). They go into the plan that is open on the
 * record in use; without one, a plan is opened for them. A plan of an older record
 * is worked on to its end but takes nothing new (2026-12-28). With `another` a new
 * plan is what was chosen, beside the ones that were on offer.
 *
 * It carries no rule of its own: the refusals are those of opening a plan and of
 * adding to one. Which plan is decided inside the write, so a plan opened by
 * somebody else a moment ago is used, not doubled. One `write()`: a service that
 * is refused leaves no plan behind.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import type { Ids } from '../../shared/ids.js'
import { createWithin, type CreatePlanInput } from './create-plan.js'
import { openPlanOf } from './domain/plan-chain.js'
import { plansForPerson } from './planning.repository.js'
import { proposeWithin, type ProposedProcedure, type ProposeProcedureInput } from './propose-procedure.js'

export interface AddServicesInput {
  personId: string
  /** A new plan, though one is open: chosen with that one in sight. */
  another: boolean
  /** What to open if the patient has no open plan. */
  newPlan: Pick<CreatePlanInput, 'title' | 'doctorId' | 'paymentMode'>
  procedures: ReadonlyArray<Omit<ProposeProcedureInput, 'planId'>>
}

export interface AddServicesDeps {
  input: AddServicesInput
  tx: Transactor
  clock: Clock
  ids: Ids
  /** `app_user.id` of the doctor who recommends them. */
  actingUserId: string
  /** The login, on file as having recorded a special service. */
  recordedBy: string
}

export interface AddedServices {
  planId: string
  planCreated: boolean
  procedures: ProposedProcedure[]
}

export function addServices({ input, tx, clock, ids, actingUserId, recordedBy }: AddServicesDeps): AddedServices {
  return tx.write((t) => {
    const at = clock.now()
    const open = input.another ? undefined : openPlanOf(plansForPerson(t, input.personId).filter((p) => p.record_in_use === 1))
    const planId = open?.id ?? createWithin(t, { input: { ...input.newPlan, personId: input.personId, startDate: null, notes: null }, createdAt: at, ids, actingUserId }).id
    const procedures = input.procedures.map((p) => proposeWithin(t, { input: { ...p, planId }, proposedAt: at, ids, actingUserId, recordedBy }))
    return { planId, planCreated: open === undefined, procedures }
  })
}
