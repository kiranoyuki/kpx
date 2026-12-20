/**
 * Writes one row of the clinical audit trail from inside a clinical command's
 * own `write()` (slice S13; `decisions.md` 2026-12-05, ruling 2: "a
 * receptionist may log or update clinical data, with a trail").
 *
 * | Rule | Code                                | Field      | Status |
 * |------|-------------------------------------|------------|--------|
 * | 127  | `CLINICAL_ENTRY_LOG_REQUIRED` — kept by every clinical write calling this; proved per entity type in `clinical-trail.api.test.ts` |
 * | 128  | `CLINICAL_LOG_ENTITY_OTHER_PATIENT` | `entityId` | 422    |
 * | 129  | `CLINICAL_LOG_APPEND_ONLY` — this only ever inserts; no route edits or removes a row |
 *
 * Every clinical write logs, whoever makes it — a doctor charting their own
 * finding as much as a receptionist typing a dictated note. "Entered by
 * another user" is then a question the trail answers (recorded by ≠ the
 * treating clinician), not one each command has to decide first.
 *
 * Takes a `Tx`, not a `Transactor`, like planning's `advanceProcedure`: the
 * caller owns the `write()`, so the record and its trail row commit together
 * or not at all.
 */

import type { Tx } from '@kpx/db'

import { unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import {
  insertClinicalEntry,
  ownerOfClinicalRecord,
  type ClinicalAction,
  type ClinicalEntityType,
} from './clinical-trail.repository.js'

export interface ClinicalEntryArgs {
  /** `patient_profile.id` the caller believes the record belongs to. */
  patientId: string
  entityType: ClinicalEntityType
  entityId: string
  action: ClinicalAction
  /** `app_user.id` of whoever typed it — the principal, never a body field. */
  recordedBy: string
  at: Instant
  summary: string
  beforeSummary?: string | null
  afterSummary?: string | null
  reason?: string | null
  ids: Ids
}

/** Returns the new trail row's id. */
export function appendClinicalEntry(t: Tx, args: ClinicalEntryArgs): string {
  const owner = ownerOfClinicalRecord(t, args.entityType, args.entityId)
  if (owner === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'entityId')
  // Rule 128 — the trail is read by patient, so it must name the right one.
  if (owner !== args.patientId) throw unprocessable('CLINICAL_LOG_ENTITY_OTHER_PATIENT', undefined, 'entityId')

  const id = args.ids.next()
  insertClinicalEntry(t, {
    id,
    patientId: args.patientId,
    entityType: args.entityType,
    entityId: args.entityId,
    action: args.action,
    recordedBy: args.recordedBy,
    recordedAt: args.at,
    summary: args.summary,
    beforeSummary: args.beforeSummary ?? null,
    afterSummary: args.afterSummary ?? null,
    reason: args.reason ?? null,
  })
  return id
}
