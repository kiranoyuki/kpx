/**
 * SQL for the clinical-record module (module 5): findings, the procedure ↔
 * tooth junction, and sessions. One file so the use cases read as
 * orchestration and a shared query cannot drift between them.
 *
 * Everything takes a `Tx`: the caller decides whether it is inside a
 * transaction (`conventions.md` §3). Nothing here decides a rule.
 */

import type { Tx } from '@kpx/db'

import type { ConditionType, Layer } from './domain/conditions.js'
import { allSurfaces, type ValidSurfaces } from './domain/surfaces.js'
import { OPEN_PLAN_STATUSES, OPEN_PROCEDURE_STATUSES } from './domain/tooth-links.js'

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

export interface ClinicalRecordRow {
  id: string
  patient_id: string
  number: number
  opened_at: string
  opened_by_name: string
  opened_by_role: string
}

/** A patient's clinical records, the one in use first. */
export function clinicalRecordsOf(tx: Tx, patientId: string): ClinicalRecordRow[] {
  return tx.all<ClinicalRecordRow>(
    tx.qb
      .selectFrom('clinical_record as r')
      .innerJoin('app_user as u', 'u.id', 'r.opened_by')
      .select(['r.id as id', 'r.patient_id as patient_id', 'r.number as number', 'r.opened_at as opened_at', 'u.full_name as opened_by_name', 'u.role as opened_by_role'])
      .where('r.patient_id', '=', patientId)
      .orderBy('r.number', 'desc'),
  )
}

export function insertClinicalRecord(tx: Tx, record: { id: string; patientId: string; number: number; openedBy: string; openedAt: string }): void {
  tx.run(
    tx.qb.insertInto('clinical_record').values({
      id: record.id, patient_id: record.patientId, number: record.number, opened_by: record.openedBy, opened_at: record.openedAt,
    }),
  )
}

/** When the clinic had the patient there: they arrived and stayed, or a session of theirs was completed. */
export function timesHere(tx: Tx, personId: string): string[] {
  const visits = tx.all<{ at: string }>(
    tx.qb.selectFrom('visit').select('arrived_at as at').where('person_id', '=', personId).where('status', '!=', 'LeftWithoutBeingSeen'),
  )
  const sessions = tx.all<{ at: string | null }>(
    tx.qb
      .selectFrom('procedure_session as s')
      .innerJoin('treatment_procedure as pr', 'pr.id', 's.procedure_id')
      .innerJoin('treatment_plan as tp', 'tp.id', 'pr.treatment_plan_id')
      .innerJoin('patient_profile as pp', 'pp.id', 'tp.patient_id')
      .select('s.completed_at as at')
      .where('pp.user_id', '=', personId)
      .where('s.completed_at', 'is not', null),
  )
  return [...visits, ...sessions].flatMap((r) => (r.at === null ? [] : [r.at]))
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

/** Every surface in any of these, as they are written on this tooth. */
export function surfacesOn(tx: Tx, toothCode: string, combos: ReadonlyArray<string | null>): string | null {
  const tooth = getTooth(tx, toothCode)
  return tooth === undefined ? null : allSurfaces(tooth.valid_surfaces as ValidSurfaces, combos)
}

export interface ConditionTypeRow {
  code: string
  name_vi: string
  badge: string | null
  chart_group: string
  layer: Layer
  by_surface: number
  drawing: string | null
  search_words: string | null
  is_active: number
}

/** Everything that can be on a tooth, in the clinic's order. */
export function listConditionTypes(tx: Tx): ConditionTypeRow[] {
  return tx.all<ConditionTypeRow>(
    tx.qb
      .selectFrom('condition_type')
      .select(['code', 'name_vi', 'badge', 'chart_group', 'layer', 'by_surface', 'drawing', 'search_words', 'is_active'])
      .orderBy('display_order'),
  )
}

export function getConditionType(tx: Tx, code: string): ConditionType | undefined {
  const row = tx.get<Pick<ConditionTypeRow, 'code' | 'name_vi' | 'layer' | 'by_surface'>>(
    tx.qb.selectFrom('condition_type').select(['code', 'name_vi', 'layer', 'by_surface']).where('code', '=', code),
  )
  return row === undefined ? undefined : { code: row.code, name: row.name_vi, layer: row.layer, bySurface: row.by_surface === 1 }
}

export interface FindingHeadRow {
  id: string
  patient_id: string
  clinical_record_id: string
  tooth_code: string
  surfaces: string | null
  condition_type: string
  status: string
  decay_level: number | null
  grade: number | null
  severity: string | null
  note: string | null
  observed_by: string
  observed_at: string
}

const FINDING = ['id', 'patient_id', 'clinical_record_id', 'tooth_code', 'surfaces', 'condition_type', 'status', 'decay_level', 'grade', 'severity', 'note', 'observed_by', 'observed_at'] as const

export function getFinding(tx: Tx, id: string): FindingHeadRow | undefined {
  return tx.get<FindingHeadRow>(
    tx.qb
      .selectFrom('tooth_condition')
      .select(FINDING)
      .where('id', '=', id),
  )
}

/** A finding as it stands now: the row itself, or the last one that took its place. */
export function latestVersionOf(tx: Tx, id: string): FindingHeadRow | undefined {
  const next = tx.get<{ id: string }>(tx.qb.selectFrom('tooth_condition').select('id').where('replaces_id', '=', id))
  return next === undefined ? getFinding(tx, id) : latestVersionOf(tx, next.id)
}

/** This condition on this tooth, if it is on this record and still open: also after work on it that did not end it. */
export function openFindingOf(tx: Tx, recordId: string, toothCode: string, conditionType: string, besides = ''): FindingHeadRow | undefined {
  return tx.get<FindingHeadRow>(
    tx.qb
      .selectFrom('tooth_condition as c')
      .select(FINDING.map((column) => `c.${column}` as const))
      .where('c.id', '!=', besides)
      .where('c.clinical_record_id', '=', recordId)
      .where('c.tooth_code', '=', toothCode)
      .where('c.condition_type', '=', conditionType)
      .where('c.status', 'in', ['Active', 'Monitoring'])
      .orderBy('c.observed_at', 'desc')
      .orderBy('c.id', 'desc')
      .limit(1),
  )
}

/** The finding work was planned for or, when that is on an older record, the same condition of its tooth on this one. */
export function findingOnRecord(tx: Tx, recordId: string, findingId: string): string {
  const planned = latestVersionOf(tx, findingId)
  if (planned === undefined || planned.clinical_record_id === recordId) return findingId
  return openFindingOf(tx, recordId, planned.tooth_code, planned.condition_type)?.id ?? findingId
}

export interface ProcedureContextRow {
  id: string
  status: string
  planned_sessions: number
  plan_id: string
  plan_status: string
  is_special: number
  patient_id: string
  /** The record its plan was made in. */
  clinical_record_id: string
  person_id: string
  /** The plan's doctor: who did the work when nobody else is named. */
  plan_doctor_id: string
}

/** A procedure with its plan's status and the patient it belongs to. */
export function procedureContext(tx: Tx, procedureId: string): ProcedureContextRow | undefined {
  return tx.get<ProcedureContextRow>(
    tx.qb
      .selectFrom('treatment_procedure as pr')
      .innerJoin('treatment_plan as tp', 'tp.id', 'pr.treatment_plan_id')
      .innerJoin('patient_profile as pp', 'pp.id', 'tp.patient_id')
      .innerJoin('service_category as sc', 'sc.id', 'pr.service_category_id')
      .select(['tp.id as plan_id', 'tp.doctor_id as plan_doctor_id', 'sc.is_special as is_special'])
      .select([
        'pr.id as id',
        'pr.status as status',
        'pr.planned_sessions as planned_sessions',
        'tp.status as plan_status',
        'tp.patient_id as patient_id',
        'tp.clinical_record_id as clinical_record_id',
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

export interface SessionHeadRow {
  id: string
  procedure_id: string
  session_number: number
  status: string
  visit_id: string | null
  performed_by: string
  progress_note: string | null
  next_step_note: string | null
}

export function getSession(tx: Tx, id: string): SessionHeadRow | undefined {
  return tx.get<SessionHeadRow>(
    tx.qb
      .selectFrom('procedure_session')
      .select(['id', 'procedure_id', 'session_number', 'status', 'visit_id', 'performed_by', 'progress_note', 'next_step_note'])
      .where('id', '=', id),
  )
}

export function openSessionOf(tx: Tx, procedureId: string): SessionHeadRow | undefined {
  return tx.get<SessionHeadRow>(
    tx.qb
      .selectFrom('procedure_session')
      .select(['id', 'procedure_id', 'session_number', 'status', 'visit_id', 'performed_by', 'progress_note', 'next_step_note'])
      .where('procedure_id', '=', procedureId)
      .where('status', '=', 'Scheduled'),
  )
}

export function nextSessionNumber(tx: Tx, procedureId: string): number {
  const row = tx.get<{ top: number | null }>(
    tx.qb
      .selectFrom('procedure_session')
      .select((eb) => eb.fn.max('session_number').as('top'))
      .where('procedure_id', '=', procedureId),
  )
  return (row?.top ?? 0) + 1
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

// ---- writes ------------------------------------------------------------

export interface NewFinding {
  id: string
  patientId: string
  clinicalRecordId: string
  toothCode: string
  surfaces: string | null
  conditionType: string
  status: string
  /** S1 to S4, on decay. */
  decayLevel: number | null
  /** The clinic's Phân loại, 0 to 4. */
  grade: number | null
  note: string | null
  observedBy: string
  observedAt: string
  /** The item whose finished work put it there. */
  observedDuringProcedureId?: string
  /** The finding this one takes the place of. */
  replacesId?: string | null
  /** The Mức độ that one was given, before there was Phân loại. */
  severity?: string | null
}

export function insertFinding(tx: Tx, finding: NewFinding): void {
  tx.run(
    tx.qb.insertInto('tooth_condition').values({
      id: finding.id,
      patient_id: finding.patientId,
      clinical_record_id: finding.clinicalRecordId,
      tooth_code: finding.toothCode,
      surfaces: finding.surfaces,
      condition_type: finding.conditionType,
      status: finding.status,
      decay_level: finding.decayLevel,
      grade: finding.grade,
      note: finding.note,
      observed_by: finding.observedBy,
      observed_at: finding.observedAt,
      observed_during_procedure_id: finding.observedDuringProcedureId ?? null,
      replaces_id: finding.replacesId ?? null,
      severity: finding.severity ?? null,
    }),
  )
}

/** Treated: the row stays, with the time the work that treated it was finished. */
export function resolveFinding(tx: Tx, id: string, at: string): void {
  tx.run(tx.qb.updateTable('tooth_condition').set({ status: 'Resolved', resolved_at: at }).where('id', '=', id))
}

/** The old version stays as it was. Work planned against it follows only when it is told to. */
export function replaceFinding(tx: Tx, id: string, byId: string, workFollows: boolean): void {
  tx.run(tx.qb.updateTable('tooth_condition').set({ status: 'Replaced' }).where('id', '=', id))
  if (workFollows) tx.run(tx.qb.updateTable('procedure_tooth_condition').set({ condition_id: byId }).where('condition_id', '=', id))
}

/** What the work on a tooth is for: the findings the doctor chose it for. */
export function findingsOfLink(tx: Tx, linkId: string): string[] {
  return tx.all<{ id: string }>(tx.qb.selectFrom('procedure_tooth_condition').select('condition_id as id').where('procedure_tooth_id', '=', linkId).orderBy('condition_id')).map((r) => r.id)
}

/** Work planned on a tooth is for this version of the finding, once also when it was for both. */
export function pointWorkAt(tx: Tx, linkId: string, wasId: string, findingId: string): void {
  tx.run(tx.qb.deleteFrom('procedure_tooth_condition').where('procedure_tooth_id', '=', linkId).where('condition_id', 'in', [wasId, findingId]))
  insertLinkFindings(tx, linkId, [findingId])
}

function insertLinkFindings(tx: Tx, linkId: string, findingIds: readonly string[]): void {
  if (findingIds.length > 0) tx.run(tx.qb.insertInto('procedure_tooth_condition').values(findingIds.map((id) => ({ procedure_tooth_id: linkId, condition_id: id }))))
}

/** Rule 15's answer to a mistake: the row stays, marked as one. */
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
  addressesConditionIds: readonly string[]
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
      role: link.role,
      note: link.note,
    }),
  )
  insertLinkFindings(tx, link.id, link.addressesConditionIds)
}

export interface NewSession {
  id: string
  procedureId: string
  sessionNumber: number
  performedBy: string
  assistantId: string | null
  visitId: string | null
  nextStepNote: string | null
}

export function insertSession(tx: Tx, session: NewSession): void {
  tx.run(
    tx.qb.insertInto('procedure_session').values({
      id: session.id,
      procedure_id: session.procedureId,
      session_number: session.sessionNumber,
      status: 'Scheduled',
      performed_by: session.performedBy,
      assistant_id: session.assistantId,
      visit_id: session.visitId,
      next_step_note: session.nextStepNote,
    }),
  )
}

/** Who did an open session; null keeps what is written. */
/** A doctor of null and an assistant of undefined stay as they are. */
export function setSessionStaff(tx: Tx, id: string, staff: { performedBy: string | null; assistantId: string | null | undefined }): void {
  const set = {
    ...(staff.performedBy === null ? {} : { performed_by: staff.performedBy }),
    ...(staff.assistantId === undefined ? {} : { assistant_id: staff.assistantId }),
  }
  if (Object.keys(set).length === 0) return
  tx.run(tx.qb.updateTable('procedure_session').set(set).where('id', '=', id).where('status', '=', 'Scheduled'))
}

export interface SessionCompletion {
  completedAt: string
  progressNote: string | null
  nextStepNote: string | null
  visitId: string | null
}

export function completeSessionRow(tx: Tx, id: string, done: SessionCompletion): void {
  tx.run(
    tx.qb
      .updateTable('procedure_session')
      .set({
        status: 'Completed',
        completed_at: done.completedAt,
        progress_note: done.progressNote,
        visit_id: done.visitId,
        // a next step written when the session opened stays unless replaced
        ...(done.nextStepNote === null ? {} : { next_step_note: done.nextStepNote }),
      })
      .where('id', '=', id),
  )
}

/** A completed session's notes, corrected in place; the trail keeps what they were. */
export function correctSessionNotes(
  tx: Tx,
  id: string,
  notes: { progressNote: string | null; nextStepNote: string | null },
): void {
  tx.run(
    tx.qb
      .updateTable('procedure_session')
      .set({ progress_note: notes.progressNote, next_step_note: notes.nextStepNote })
      .where('id', '=', id),
  )
}

export function staffNameOf(tx: Tx, staffId: string): string | undefined {
  return tx.get<{ full_name: string }>(
    tx.qb
      .selectFrom('staff_profile as sp')
      .innerJoin('app_user as u', 'u.id', 'sp.user_id')
      .select('u.full_name as full_name')
      .where('sp.id', '=', staffId),
  )?.full_name
}

// ---- what finished work changes on the chart ----------------------------

/** What the item's service leaves on a tooth once it is done, null for nothing. */
export function resultOf(tx: Tx, procedureId: string): string | null {
  return tx.get<{ leaves: string | null }>(
    tx.qb
      .selectFrom('treatment_procedure as pr')
      .innerJoin('service_category as sc', 'sc.id', 'pr.service_category_id')
      .select('sc.resulting_condition_type as leaves')
      .where('pr.id', '=', procedureId),
  )?.leaves ?? null
}

export function teethOfProcedure(
  tx: Tx,
  procedureId: string,
): Array<{ tooth_code: string; surfaces: string | null; condition_ids: string[]; role: string | null }> {
  return tx.all<{ id: string; tooth_code: string; surfaces: string | null; role: string | null }>(
    tx.qb
      .selectFrom('procedure_tooth')
      .select(['id', 'tooth_code', 'surfaces', 'role'])
      .where('procedure_id', '=', procedureId)
      .orderBy('tooth_code'),
  ).map(({ id, ...link }) => ({ ...link, condition_ids: findingsOfLink(tx, id) }))
}

/** What is on one tooth now, by this record: active and watched, not treated or mistaken. */
export function currentFindingsOn(tx: Tx, recordId: string, toothCode: string): Array<FindingHeadRow & { layer: Layer }> {
  return tx.all<FindingHeadRow & { layer: Layer }>(
    tx.qb
      .selectFrom('tooth_condition as c')
      .innerJoin('condition_type as ct', 'ct.code', 'c.condition_type')
      .select(['c.id as id', 'c.patient_id as patient_id', 'c.tooth_code as tooth_code', 'c.surfaces as surfaces', 'c.condition_type as condition_type', 'c.status as status', 'ct.layer as layer'])
      .where('c.clinical_record_id', '=', recordId)
      .where('c.tooth_code', '=', toothCode)
      .where('c.status', 'in', ['Active', 'Monitoring'])
      .orderBy('c.observed_at')
      .orderBy('c.id'),
  )
}

/** Findings that work still ahead of the patient is planned against. */
export function findingsStillNeedingWork(tx: Tx, patientId: string): string[] {
  return tx.all<{ id: string }>(
    tx.qb
      .selectFrom('procedure_tooth_condition as pc')
      .innerJoin('procedure_tooth as pt', 'pt.id', 'pc.procedure_tooth_id')
      .innerJoin('treatment_procedure as pr', 'pr.id', 'pt.procedure_id')
      .innerJoin('treatment_plan as tp', 'tp.id', 'pr.treatment_plan_id')
      .select('pc.condition_id as id')
      .where('tp.patient_id', '=', patientId)
      .where('pr.status', 'in', [...OPEN_PROCEDURE_STATUSES])
      .where('tp.status', 'in', [...OPEN_PLAN_STATUSES]),
  ).map((r) => r.id)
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
  condition_name: string
  layer: Layer
  status: string
  decay_level: number | null
  grade: number | null
  severity: string | null
  note: string | null
  observed_by: string
  observed_by_name: string
  observed_by_role: string
  observed_at: string
  resolved_at: string | null
  replaces_id: string | null
  /** The item whose finished work put it there. */
  observed_during_procedure_id: string | null
}

/** Every finding on one record, mistakes included — the record shows them. */
export function findingsOf(tx: Tx, recordId: string): FindingRow[] {
  return tx.all<FindingRow>(
    tx.qb
      .selectFrom('tooth_condition as c')
      .innerJoin('app_user as u', 'u.id', 'c.observed_by')
      .innerJoin('condition_type as ct', 'ct.code', 'c.condition_type')
      .select([
        'c.id as id',
        'c.tooth_code as tooth_code',
        'c.surfaces as surfaces',
        'c.condition_type as condition_type',
        'c.status as status',
        'ct.name_vi as condition_name',
        'ct.layer as layer',
        'c.decay_level as decay_level',
        'c.grade as grade',
        'c.severity as severity',
        'c.note as note',
        'c.observed_by as observed_by',
        'u.full_name as observed_by_name',
        'u.role as observed_by_role',
        'c.observed_at as observed_at',
        'c.resolved_at as resolved_at',
        'c.replaces_id as replaces_id',
        'c.observed_during_procedure_id as observed_during_procedure_id',
      ])
      .where('c.clinical_record_id', '=', recordId)
      .orderBy('c.tooth_code')
      .orderBy('c.observed_at'),
  )
}

export interface ProcedureToothRow {
  id: string
  procedure_id: string
  tooth_code: string
  surfaces: string | null
  /** The findings it is for. */
  condition_ids: string[]
  role: string | null
  service: string
  procedure_status: string
}

export function procedureTeethOf(tx: Tx, patientId: string): ProcedureToothRow[] {
  const chosenFor = new Map<string, string[]>()
  for (const { link, condition } of tx.all<{ link: string; condition: string }>(
    tx.qb
      .selectFrom('procedure_tooth_condition as pc')
      .innerJoin('tooth_condition as c', 'c.id', 'pc.condition_id')
      .select(['pc.procedure_tooth_id as link', 'pc.condition_id as condition'])
      .where('c.patient_id', '=', patientId)
      .orderBy('pc.condition_id'),
  )) chosenFor.set(link, [...(chosenFor.get(link) ?? []), condition])
  return tx.all<Omit<ProcedureToothRow, 'condition_ids'>>(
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
        'pt.role as role',
        'sc.name as service',
        'pr.status as procedure_status',
      ])
      .where('tp.patient_id', '=', patientId)
      .orderBy('pt.tooth_code'),
  ).map((row) => ({ ...row, condition_ids: chosenFor.get(row.id) ?? [] }))
}

export interface PatientProcedureRow {
  id: string
  plan_id: string
  clinical_record_id: string
  plan_title: string
  plan_status: string
  sequence: number
  service: string
  service_description: string | null
  material: string | null
  status: string
  planned_sessions: number
  area: string | null
  quantity: number
  tooth_scope: string
  /** What its result means for the tooth; null when it leaves nothing. */
  leaves_layer: string | null
}

export function proceduresOfPatient(tx: Tx, patientId: string): PatientProcedureRow[] {
  return tx.all<PatientProcedureRow>(
    tx.qb
      .selectFrom('treatment_procedure as pr')
      .innerJoin('treatment_plan as tp', 'tp.id', 'pr.treatment_plan_id')
      .innerJoin('service_category as sc', 'sc.id', 'pr.service_category_id')
      .leftJoin('material_option as mo', 'mo.id', 'pr.material_option_id')
      .leftJoin('condition_type as rt', 'rt.code', 'sc.resulting_condition_type')
      .select([
        'pr.id as id',
        'tp.id as plan_id',
        'tp.clinical_record_id as clinical_record_id',
        'tp.title as plan_title',
        'tp.status as plan_status',
        'pr.sequence as sequence',
        'sc.name as service',
        'sc.description as service_description',
        'mo.name as material',
        'pr.status as status',
        'pr.planned_sessions as planned_sessions',
        'pr.area as area',
        'pr.quantity as quantity',
        'sc.tooth_scope as tooth_scope',
        'rt.layer as leaves_layer',
      ])
      .where('tp.patient_id', '=', patientId)
      .orderBy('tp.created_at', 'desc')
      .orderBy('pr.sequence'),
  )
}

export interface SessionRow {
  id: string
  procedure_id: string
  session_number: number
  status: string
  performed_by: string
  performed_by_name: string
  assistant_name: string | null
  visit_id: string | null
  completed_at: string | null
  progress_note: string | null
  next_step_note: string | null
}

export function sessionsFor(tx: Tx, procedureIds: readonly string[]): SessionRow[] {
  if (procedureIds.length === 0) return []
  return tx.all<SessionRow>(
    tx.qb
      .selectFrom('procedure_session as s')
      .innerJoin('staff_profile as sd', 'sd.id', 's.performed_by')
      .innerJoin('app_user as du', 'du.id', 'sd.user_id')
      .leftJoin('staff_profile as sa', 'sa.id', 's.assistant_id')
      .leftJoin('app_user as au', 'au.id', 'sa.user_id')
      .select([
        's.id as id',
        's.procedure_id as procedure_id',
        's.session_number as session_number',
        's.status as status',
        's.performed_by as performed_by',
        'du.full_name as performed_by_name',
        'au.full_name as assistant_name',
        's.visit_id as visit_id',
        's.completed_at as completed_at',
        's.progress_note as progress_note',
        's.next_step_note as next_step_note',
      ])
      .where('s.procedure_id', 'in', procedureIds)
      .orderBy('s.procedure_id')
      .orderBy('s.session_number'),
  )
}

/** What each procedure drew from stock, one row per item. */
export function materialsUsedIn(
  tx: Tx,
  procedureIds: readonly string[],
): Array<{ procedure_id: string; item: string; unit: string; quantity: number }> {
  if (procedureIds.length === 0) return []
  return tx.all<{ procedure_id: string; item: string; unit: string; quantity: number }>(
    tx.qb
      .selectFrom('inventory_log as l')
      .innerJoin('inventory_item as i', 'i.id', 'l.inventory_item_id')
      .select((eb) => ['l.related_procedure_id as procedure_id', 'i.name as item', 'i.unit as unit', eb.fn.sum<number>('l.quantity_delta').as('quantity')])
      .where('l.related_procedure_id', 'in', procedureIds)
      .where('l.change_type', '=', 'Consumed')
      .groupBy(['l.related_procedure_id', 'i.id'])
      .orderBy('i.name'),
  )
}

export function listClinicalStaff(
  tx: Tx,
): Array<{ id: string; full_name: string; role: string; employment_status: string }> {
  return tx.all<{ id: string; full_name: string; role: string; employment_status: string }>(
    tx.qb
      .selectFrom('staff_profile as sp')
      .innerJoin('app_user as u', 'u.id', 'sp.user_id')
      .select([
        'sp.id as id',
        'u.full_name as full_name',
        'u.role as role',
        'sp.employment_status as employment_status',
      ])
      .where('u.role', 'in', ['Doctor', 'Assistant'])
      .orderBy('u.full_name'),
  )
}
