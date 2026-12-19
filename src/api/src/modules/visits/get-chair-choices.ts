/**
 * The chairside panel's read (slice S9): what has been decided on this visit,
 * and what the patient could decide about — their planned work still to do and
 * their open follow-up tasks.
 */

import type { Transactor } from '@kpx/db'

import { notFound } from '../../shared/errors/AppError.js'
import { compare, instantOfStored, type Instant } from '../../shared/time.js'
import {
  getChoiceVisit,
  listChairChoices,
  listOpenTasksOf,
  listPatientProcedures,
} from './visits.repository.js'

export interface ChairChoiceView {
  id: string
  choice: string
  procedureId: string | null
  service: string | null
  quotedAmountVnd: number | null
  patientConsent: boolean
  contactAgreed: boolean
  followUpTaskId: string | null
  decidedBy: string
  decidedAt: Instant
  note: string | null
}

export interface ChairChoices {
  visitId: string
  patient: string
  status: string
  choices: ChairChoiceView[]
  procedures: Array<{ id: string; service: string; status: string; plan: string }>
  followUpTasks: Array<{ id: string; title: string }>
}

export function getChairChoices(tx: Transactor, visitId: string): ChairChoices {
  return tx.read((t) => {
    const visit = getChoiceVisit(t, visitId)
    if (visit === undefined) throw notFound('NOT_FOUND')
    const choices = listChairChoices(t, visitId)
      .map((c) => ({
        id: c.id,
        choice: c.choice,
        procedureId: c.procedure_id,
        service: c.service,
        quotedAmountVnd: c.quoted_amount_vnd,
        patientConsent: c.patient_consent === 1,
        contactAgreed: c.contact_agreed === 1,
        followUpTaskId: c.follow_up_task_id,
        decidedBy: c.decided_by,
        decidedAt: instantOfStored(c.decided_at),
        note: c.note,
      }))
      .sort((a, b) => compare(a.decidedAt, b.decidedAt))
    const patientId = visit.patient_id
    return {
      visitId: visit.id,
      patient: visit.patient,
      status: visit.status,
      choices,
      procedures: patientId === null ? [] : listPatientProcedures(t, patientId),
      followUpTasks: patientId === null ? [] : listOpenTasksOf(t, patientId),
    }
  })
}
