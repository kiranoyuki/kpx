/**
 * SQL for the clinical-record module (module 5): findings, the procedure ↔
 * tooth junction, and sessions. One file so the use cases read as
 * orchestration and a shared query cannot drift between them.
 *
 * Everything takes a `Tx`: the caller decides whether it is inside a
 * transaction (`conventions.md` §3). Nothing here decides a rule.
 */

import type { Tx } from '@kpx/db'

// ---- reads a command checks against ------------------------------------

export interface PatientRow {
  id: string
  person_id: string
  full_name: string
}

export function patientOfPerson(tx: Tx, personId: string): PatientRow | undefined {
  return tx.get<PatientRow>(
    tx.qb
      .selectFrom('patient_profile as pp')
      .innerJoin('app_user as u', 'u.id', 'pp.user_id')
      .select(['pp.id as id', 'pp.user_id as person_id', 'u.full_name as full_name'])
      .where('pp.user_id', '=', personId),
  )
}

export interface ToothRow {
  code: string
  valid_surfaces: string
}

export function getTooth(tx: Tx, code: string): ToothRow | undefined {
  return tx.get<ToothRow>(
    tx.qb.selectFrom('tooth').select(['code', 'valid_surfaces']).where('code', '=', code),
  )
}

export interface FindingHeadRow {
  id: string
  patient_id: string
  tooth_code: string
  status: string
}

export function getFinding(tx: Tx, id: string): FindingHeadRow | undefined {
  return tx.get<FindingHeadRow>(
    tx.qb
      .selectFrom('tooth_condition')
      .select(['id', 'patient_id', 'tooth_code', 'status'])
      .where('id', '=', id),
  )
}

export interface ProcedureContextRow {
  id: string
  status: string
  planned_sessions: number
  plan_status: string
  patient_id: string
  person_id: string
}

/** A procedure with its plan's status and the patient it belongs to. */
export function procedureContext(tx: Tx, procedureId: string): ProcedureContextRow | undefined {
  return tx.get<ProcedureContextRow>(
    tx.qb
      .selectFrom('treatment_procedure as pr')
      .innerJoin('treatment_plan as tp', 'tp.id', 'pr.treatment_plan_id')
      .innerJoin('patient_profile as pp', 'pp.id', 'tp.patient_id')
      .select([
        'pr.id as id',
        'pr.status as status',
        'pr.planned_sessions as planned_sessions',
        'tp.status as plan_status',
        'tp.patient_id as patient_id',
        'pp.user_id as person_id',
      ])
      .where('pr.id', '=', procedureId),
  )
}

export function procedureToothExists(tx: Tx, procedureId: string, toothCode: string): boolean {
  return (
    tx.get<{ id: string }>(
      tx.qb
        .selectFrom('procedure_tooth')
        .select('id')
        .where('procedure_id', '=', procedureId)
        .where('tooth_code', '=', toothCode),
    ) !== undefined
  )
}

export interface ProcedureToothHeadRow {
  id: string
  procedure_id: string
  tooth_code: string
}

export function getProcedureTooth(tx: Tx, id: string): ProcedureToothHeadRow | undefined {
  return tx.get<ProcedureToothHeadRow>(
    tx.qb.selectFrom('procedure_tooth').select(['id', 'procedure_id', 'tooth_code']).where('id', '=', id),
  )
}

export function completedSessionCount(tx: Tx, procedureId: string): number {
  const row = tx.get<{ n: number }>(
    tx.qb
      .selectFrom('procedure_session')
      .select((eb) => eb.fn.countAll<number>().as('n'))
      .where('procedure_id', '=', procedureId)
      .where('status', '=', 'Completed'),
  )
  return row?.n ?? 0
}

/** The person's one open visit, if any (`uq_visit_open_person`). */
export function openVisitOf(tx: Tx, personId: string): { id: string; status: string } | undefined {
  return tx.get<{ id: string; status: string }>(
    tx.qb
      .selectFrom('visit')
      .select(['id', 'status'])
      .where('person_id', '=', personId)
      .where('status', 'not in', ['Closed', 'LeftWithoutBeingSeen']),
  )
}

// ---- writes ------------------------------------------------------------

export interface NewFinding {
  id: string
  patientId: string
  toothCode: string
  surfaces: string | null
  conditionType: string
  status: string
  severity: string | null
  note: string | null
  observedBy: string
  observedAt: string
}

export function insertFinding(tx: Tx, finding: NewFinding): void {
  tx.run(
    tx.qb.insertInto('tooth_condition').values({
      id: finding.id,
      patient_id: finding.patientId,
      tooth_code: finding.toothCode,
      surfaces: finding.surfaces,
      condition_type: finding.conditionType,
      status: finding.status,
      severity: finding.severity,
      note: finding.note,
      observed_by: finding.observedBy,
      observed_at: finding.observedAt,
    }),
  )
}

/** The only status change rule 15 leaves: the row stays, marked as a mistake. */
export function markFindingEnteredInError(tx: Tx, id: string): void {
  tx.run(
    tx.qb
      .updateTable('tooth_condition')
      .set({ status: 'EnteredInError', resolved_at: null })
      .where('id', '=', id),
  )
}

export interface NewProcedureTooth {
  id: string
  procedureId: string
  toothCode: string
  surfaces: string | null
  addressesConditionId: string | null
  role: string | null
  note: string | null
}

export function insertProcedureTooth(tx: Tx, link: NewProcedureTooth): void {
  tx.run(
    tx.qb.insertInto('procedure_tooth').values({
      id: link.id,
      procedure_id: link.procedureId,
      tooth_code: link.toothCode,
      surfaces: link.surfaces,
      addresses_condition_id: link.addressesConditionId,
      role: link.role,
      note: link.note,
    }),
  )
}

export function deleteProcedureTooth(tx: Tx, id: string): void {
  tx.run(tx.qb.deleteFrom('procedure_tooth').where('id', '=', id))
}

// ---- projections -------------------------------------------------------

export interface ChartToothRow {
  code: string
  quadrant: number
  position: number
  dentition: string
  arch: string
  side: string
  tooth_type: string
  valid_surfaces: string
  name: string
  name_vi: string
}

export function listTeeth(tx: Tx): ChartToothRow[] {
  return tx.all<ChartToothRow>(
    tx.qb
      .selectFrom('tooth')
      .select([
        'code',
        'quadrant',
        'position',
        'dentition',
        'arch',
        'side',
        'tooth_type',
        'valid_surfaces',
        'name',
        'name_vi',
      ])
      .orderBy('quadrant')
      .orderBy('position'),
  )
}

export interface FindingRow {
  id: string
  tooth_code: string
  surfaces: string | null
  condition_type: string
  status: string
  severity: string | null
  note: string | null
  observed_by_name: string
  observed_at: string
  resolved_at: string | null
}

/** Every finding on the patient, mistakes included — the record shows them. */
export function findingsOf(tx: Tx, patientId: string): FindingRow[] {
  return tx.all<FindingRow>(
    tx.qb
      .selectFrom('tooth_condition as c')
      .innerJoin('app_user as u', 'u.id', 'c.observed_by')
      .select([
        'c.id as id',
        'c.tooth_code as tooth_code',
        'c.surfaces as surfaces',
        'c.condition_type as condition_type',
        'c.status as status',
        'c.severity as severity',
        'c.note as note',
        'u.full_name as observed_by_name',
        'c.observed_at as observed_at',
        'c.resolved_at as resolved_at',
      ])
      .where('c.patient_id', '=', patientId)
      .orderBy('c.tooth_code')
      .orderBy('c.observed_at'),
  )
}

export interface ProcedureToothRow {
  id: string
  procedure_id: string
  tooth_code: string
  surfaces: string | null
  addresses_condition_id: string | null
  role: string | null
  service: string
  procedure_status: string
}

export function procedureTeethOf(tx: Tx, patientId: string): ProcedureToothRow[] {
  return tx.all<ProcedureToothRow>(
    tx.qb
      .selectFrom('procedure_tooth as pt')
      .innerJoin('treatment_procedure as pr', 'pr.id', 'pt.procedure_id')
      .innerJoin('treatment_plan as tp', 'tp.id', 'pr.treatment_plan_id')
      .innerJoin('service_category as sc', 'sc.id', 'pr.service_category_id')
      .select([
        'pt.id as id',
        'pt.procedure_id as procedure_id',
        'pt.tooth_code as tooth_code',
        'pt.surfaces as surfaces',
        'pt.addresses_condition_id as addresses_condition_id',
        'pt.role as role',
        'sc.name as service',
        'pr.status as procedure_status',
      ])
      .where('tp.patient_id', '=', patientId)
      .orderBy('pt.tooth_code'),
  )
}

export interface PatientProcedureRow {
  id: string
  plan_id: string
  plan_title: string
  plan_status: string
  sequence: number
  service: string
  material: string | null
  status: string
  planned_sessions: number
}

export function proceduresOfPatient(tx: Tx, patientId: string): PatientProcedureRow[] {
  return tx.all<PatientProcedureRow>(
    tx.qb
      .selectFrom('treatment_procedure as pr')
      .innerJoin('treatment_plan as tp', 'tp.id', 'pr.treatment_plan_id')
      .innerJoin('service_category as sc', 'sc.id', 'pr.service_category_id')
      .leftJoin('material_option as mo', 'mo.id', 'pr.material_option_id')
      .select([
        'pr.id as id',
        'tp.id as plan_id',
        'tp.title as plan_title',
        'tp.status as plan_status',
        'pr.sequence as sequence',
        'sc.name as service',
        'mo.name as material',
        'pr.status as status',
        'pr.planned_sessions as planned_sessions',
      ])
      .where('tp.patient_id', '=', patientId)
      .orderBy('tp.created_at', 'desc')
      .orderBy('pr.sequence'),
  )
}
