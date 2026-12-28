/**
 * Which clinical record ("Hồ sơ lâm sàng") is written to. A patient can have
 * several (`decisions.md`, 2026-12-28): the last one opened is in use, and those
 * before it are only read.
 *
 * | Code                | When                                                  | Status |
 * |---------------------|-------------------------------------------------------|--------|
 * | `RECORD_NOT_IN_USE` | it names a record that a later one has taken over from | 409    |
 *
 * All of it takes a `Tx`: it is part of the caller's write.
 */

import type { Tx } from '@kpx/db'

import { conflict } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { clinicalRecordsOf, insertClinicalRecord } from './clinical.repository.js'

export const recordInUse = (t: Tx, patientId: string): string | undefined => clinicalRecordsOf(t, patientId)[0]?.id

export function mustBeInUse(t: Tx, record: { patient_id: string; clinical_record_id: string }): void {
  if (recordInUse(t, record.patient_id) !== record.clinical_record_id) throw conflict('RECORD_NOT_IN_USE')
}

interface Opening {
  patientId: string
  /** The doctor it is opened for, on file as `opened_by`. */
  actingUserId: string
  at: Instant
  ids: Ids
}

/** The next record of this patient, with nothing in it. From now on the one before is only read. */
export function openNext(t: Tx, { patientId, actingUserId, at, ids }: Opening): string {
  const id = ids.next()
  insertClinicalRecord(t, { id, patientId, number: (clinicalRecordsOf(t, patientId)[0]?.number ?? 0) + 1, openedBy: actingUserId, openedAt: at })
  return id
}

/** The one in use. A patient's first opens by itself, with the first thing that needs one: a finding, or a plan. */
export const recordInUseOrFirst = (t: Tx, opening: Opening): string => recordInUse(t, opening.patientId) ?? openNext(t, opening)
