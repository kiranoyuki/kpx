/**
 * SQL for the clinical audit trail (`clinical_entry_log`, module 12; slice
 * S13). The trail is append-only (rule 129): this file inserts and reads, and
 * deliberately holds no UPDATE or DELETE.
 */

import { sql, type Tx } from '@kpx/db'

export type ClinicalEntityType = 'HealthRecord' | 'ToothCondition' | 'ProcedureSession' | 'PatientMedia'
export type ClinicalAction = 'Created' | 'Updated' | 'EnteredInError' | 'Corrected'

/**
 * The patient a clinical record belongs to, read from the record itself — the
 * check behind rule 128. Undefined when there is no such record.
 */
export function ownerOfClinicalRecord(tx: Tx, type: ClinicalEntityType, id: string): string | undefined {
  const query = {
    HealthRecord: () => tx.qb.selectFrom('health_record').select('patient_id').where('id', '=', id),
    ToothCondition: () => tx.qb.selectFrom('tooth_condition').select('patient_id').where('id', '=', id),
    PatientMedia: () => tx.qb.selectFrom('patient_media').select('patient_id').where('id', '=', id),
    ProcedureSession: () =>
      tx.qb
        .selectFrom('procedure_session as ps')
        .innerJoin('treatment_procedure as pr', 'pr.id', 'ps.procedure_id')
        .innerJoin('treatment_plan as tp', 'tp.id', 'pr.treatment_plan_id')
        .select('tp.patient_id as patient_id')
        .where('ps.id', '=', id),
  }[type]
  return tx.get<{ patient_id: string }>(query())?.patient_id
}

export interface NewClinicalEntry {
  id: string
  patientId: string
  entityType: ClinicalEntityType
  entityId: string
  action: ClinicalAction
  recordedBy: string
  recordedAt: string
  summary: string
  beforeSummary: string | null
  afterSummary: string | null
  reason: string | null
}

export function insertClinicalEntry(tx: Tx, entry: NewClinicalEntry): void {
  tx.run(
    tx.qb.insertInto('clinical_entry_log').values({
      id: entry.id,
      patient_id: entry.patientId,
      entity_type: entry.entityType,
      entity_id: entry.entityId,
      action: entry.action,
      recorded_by: entry.recordedBy,
      recorded_at: entry.recordedAt,
      summary: entry.summary,
      before_summary: entry.beforeSummary,
      after_summary: entry.afterSummary,
      reason: entry.reason,
    }),
  )
}

export interface TrailRow {
  id: string
  entity_type: ClinicalEntityType
  entity_id: string
  action: ClinicalAction
  recorded_by: string
  recorded_by_name: string
  recorded_by_role: string
  recorded_at: string
  summary: string
  before_summary: string | null
  after_summary: string | null
  reason: string | null
}

/** A patient's trail, newest first; rows written together keep their order, reversed. */
export function trailOf(tx: Tx, patientId: string): TrailRow[] {
  return tx.all<TrailRow>(
    tx.qb
      .selectFrom('clinical_entry_log as cel')
      .innerJoin('app_user as u', 'u.id', 'cel.recorded_by')
      .select([
        'cel.id as id',
        'cel.entity_type as entity_type',
        'cel.entity_id as entity_id',
        'cel.action as action',
        'cel.recorded_by as recorded_by',
        'u.full_name as recorded_by_name',
        'u.role as recorded_by_role',
        'cel.recorded_at as recorded_at',
        'cel.summary as summary',
        'cel.before_summary as before_summary',
        'cel.after_summary as after_summary',
        'cel.reason as reason',
      ])
      .where('cel.patient_id', '=', patientId)
      .orderBy('cel.recorded_at', 'desc')
      .orderBy(sql`cel.rowid`, 'desc'),
  )
}
