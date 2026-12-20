/**
 * A patient's clinical audit trail (slice S13): who typed what into their
 * record, when, what it said before and after, and why — the shape of
 * `v_clinical_entry_trail`, scoped to one patient and with the typist's role,
 * so a reader can see at a glance which entries the desk made.
 *
 * A simple projection (`conventions.md` §2). Stamps are made canonical before
 * ordering: the seed writes `2026-09-02 07:35:00`, the API an ISO instant, and
 * the two do not sort correctly as raw strings.
 */

import type { Transactor, Tx } from '@kpx/db'

import { canonicalStamp } from '../planning/domain/decision-chain.js'
import { trailOf, type ClinicalAction, type ClinicalEntityType } from './clinical-trail.repository.js'
import { patientOfPerson } from './clinical.repository.js'

export interface ClinicalTrailEntry {
  id: string
  entityType: ClinicalEntityType
  entityId: string
  action: ClinicalAction
  recordedBy: { id: string; name: string; role: string }
  recordedAt: string
  summary: string
  beforeSummary: string | null
  afterSummary: string | null
  reason: string | null
}

export interface ClinicalTrail {
  personId: string
  patientId: string
  patientName: string
  entries: ClinicalTrailEntry[]
}

/** Newest first. Rows written in one command keep their order (reversed). */
export function trailEntries(t: Tx, patientId: string): ClinicalTrailEntry[] {
  return trailOf(t, patientId)
    .map((row) => ({
      id: row.id,
      entityType: row.entity_type,
      entityId: row.entity_id,
      action: row.action,
      recordedBy: { id: row.recorded_by, name: row.recorded_by_name, role: row.recorded_by_role },
      recordedAt: canonicalStamp(row.recorded_at),
      summary: row.summary,
      beforeSummary: row.before_summary,
      afterSummary: row.after_summary,
      reason: row.reason,
    }))
    .sort((a, b) => (a.recordedAt < b.recordedAt ? 1 : a.recordedAt > b.recordedAt ? -1 : 0))
}

export function getClinicalTrail(tx: Transactor, personId: string): ClinicalTrail | undefined {
  return tx.read((t) => {
    const patient = patientOfPerson(t, personId)
    if (patient === undefined) return undefined
    return {
      personId: patient.person_id,
      patientId: patient.id,
      patientName: patient.full_name,
      entries: trailEntries(t, patient.id),
    }
  })
}

/** The chart's "entered by" badge: the latest entry per record. */
export interface LastEntry {
  name: string
  role: string
  action: ClinicalAction
  at: string
}

export function lastEntryByRecord(entries: readonly ClinicalTrailEntry[]): Map<string, LastEntry> {
  const last = new Map<string, LastEntry>()
  for (const e of entries) {
    if (!last.has(e.entityId)) {
      last.set(e.entityId, { name: e.recordedBy.name, role: e.recordedBy.role, action: e.action, at: e.recordedAt })
    }
  }
  return last
}
