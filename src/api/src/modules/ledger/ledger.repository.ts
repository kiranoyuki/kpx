/** SQL for the ledger (module 13): `v_ledger`, whoever each entry names, and its corrections. */

import { sql, type Tx } from '@kpx/db'

export const ENTRY_KINDS = [
  'Plan', 'Procedure', 'Session', 'SessionAssistant', 'Payment', 'Deposit', 'DepositUse', 'Appointment', 'AppointmentChange',
  'CheckIn', 'Handover', 'CheckOut', 'Stock', 'Contact', 'Lab',
] as const
export type EntryKind = (typeof ENTRY_KINDS)[number]

export interface LedgerFilter {
  planId: string | null
  patientUserId: string | null
  /** Entries this person is on, after corrections. */
  byUserId: string | null
  /** Entries anyone with this role is on, after corrections. */
  role: string | null
  /** Stored-form instants (`YYYY-MM-DD HH:MM:SS`): from inclusive, until exclusive. */
  from: string | null
  until: string | null
}

export interface LedgerRow {
  kind: string
  entry_id: string
  at: string
  patient_user_id: string | null
  patient: string | null
  plan_id: string | null
  plan: string | null
  procedure_id: string | null
  event: string
  from_event: string | null
  subject: string | null
  subject_text: string | null
  detail: string | null
  number: number | null
  total: number | null
  amount_vnd: number | null
  note: string | null
  reason: string | null
  risk_explained: number | null
  by_id: string | null
  by_name: string | null
  by_role: string | null
  was_name: string | null
  fix_reason: string | null
  helper_id: string | null
  helper_name: string | null
  helper_role: string | null
  helper_kind: string | null
  helper_was_name: string | null
}

/**
 * When an entry was written, to the millisecond. The view cuts its time to the second, and the seed has whole
 * seconds only: `strftime` gives both one form. The columns are those of `v_ledger`, one for each kind.
 */
const EXACT_TIME = sql<string>`strftime('%Y-%m-%d %H:%M:%f', CASE l.kind
  WHEN 'Plan' THEN (SELECT decided_at FROM plan_decision WHERE id = l.entry_id)
  WHEN 'Procedure' THEN (SELECT decided_at FROM procedure_decision WHERE id = l.entry_id)
  WHEN 'Session' THEN (SELECT completed_at FROM procedure_session WHERE id = l.entry_id)
  WHEN 'Payment' THEN (SELECT paid_at FROM payment WHERE id = l.entry_id)
  WHEN 'Deposit' THEN (SELECT received_at FROM deposit WHERE id = l.entry_id)
  WHEN 'DepositUse' THEN (SELECT allocated_at FROM deposit_allocation WHERE id = l.entry_id)
  WHEN 'Appointment' THEN (SELECT created_at FROM appointment WHERE id = l.entry_id)
  WHEN 'AppointmentChange' THEN (SELECT changed_at FROM appointment_change WHERE id = l.entry_id)
  WHEN 'CheckIn' THEN (SELECT arrived_at FROM visit WHERE id = l.entry_id)
  WHEN 'Handover' THEN (SELECT coalesce(accepted_at, sent_at) FROM visit_handover WHERE id = l.entry_id)
  WHEN 'CheckOut' THEN (SELECT closed_at FROM visit WHERE id = l.entry_id)
  WHEN 'Stock' THEN (SELECT logged_at FROM inventory_log WHERE id = l.entry_id)
  WHEN 'Contact' THEN (SELECT attempted_at FROM contact_attempt WHERE id = l.entry_id)
  WHEN 'Lab' THEN (SELECT recorded_at FROM lab_order_event WHERE id = l.entry_id)
END)`

function ledgerQuery(tx: Tx, f: LedgerFilter) {
  let q = tx.qb
    .selectFrom('v_ledger as l')
    .leftJoin('v_attribution as fix', (j) => j.onRef('fix.entry_kind', '=', 'l.kind').onRef('fix.entry_id', '=', 'l.entry_id'))
    .leftJoin('v_attribution as hfix', (j) => j.onRef('hfix.entry_kind', '=', 'l.helper_kind').onRef('hfix.entry_id', '=', 'l.entry_id'))
    .leftJoin('app_user as b', (j) => j.on('b.id', '=', sql<string>`coalesce(fix.now_by, l.by_id)`))
    .leftJoin('app_user as h', (j) => j.on('h.id', '=', sql<string>`coalesce(hfix.now_by, l.helper_id)`))
  if (f.planId !== null) q = q.where('l.plan_id', '=', f.planId)
  if (f.patientUserId !== null) q = q.where('l.patient_user_id', '=', f.patientUserId)
  if (f.from !== null) q = q.where('l.at', '>=', f.from)
  if (f.until !== null) q = q.where('l.at', '<', f.until)
  const { byUserId, role } = f
  if (byUserId !== null) q = q.where((eb) => eb.or([eb('b.id', '=', byUserId), eb('h.id', '=', byUserId)]))
  if (role !== null) q = q.where((eb) => eb.or([eb('b.role', '=', role), eb('h.role', '=', role)]))
  return q
}

export function listLedger(tx: Tx, filter: LedgerFilter, limit: number): LedgerRow[] {
  return tx.all<LedgerRow>(
    ledgerQuery(tx, filter)
      .leftJoin('app_user as p', 'p.id', 'l.patient_user_id')
      .leftJoin('treatment_plan as tp', 'tp.id', 'l.plan_id')
      .leftJoin('app_user as w', 'w.id', 'fix.was_by')
      .leftJoin('app_user as hw', 'hw.id', 'hfix.was_by')
      .select([
        'l.kind as kind', 'l.entry_id as entry_id', 'l.at as at', 'l.patient_user_id as patient_user_id', 'p.full_name as patient',
        'l.plan_id as plan_id', 'tp.title as plan', 'l.procedure_id as procedure_id', 'l.event as event', 'l.from_event as from_event',
        'l.subject as subject', 'l.subject_text as subject_text', 'l.detail as detail', 'l.number as number', 'l.total as total', 'l.amount_vnd as amount_vnd',
        'l.note as note', 'l.reason as reason', 'l.risk_explained as risk_explained',
        'b.id as by_id', 'b.full_name as by_name', 'b.role as by_role', 'w.full_name as was_name', 'fix.reason as fix_reason',
        'h.id as helper_id', 'h.full_name as helper_name', 'h.role as helper_role', 'l.helper_kind as helper_kind', 'hw.full_name as helper_was_name',
      ])
      // The newest first, to the millisecond. What one press wrote has one time: there the plan stands over its services.
      .orderBy('l.at', 'desc').orderBy(EXACT_TIME, 'desc').orderBy(sql`l.kind = 'Plan'`, 'desc').orderBy('l.number', 'desc').orderBy('l.entry_id', 'desc')
      .limit(limit),
  )
}

export function countLedger(tx: Tx, filter: LedgerFilter): number {
  return Number(tx.get<{ n: number }>(ledgerQuery(tx, filter).select((eb) => eb.fn.countAll<number>().as('n')))?.n ?? 0)
}

/** How many entries each person is on in a period: the staff list's "work" column. */
export function entriesPerPerson(tx: Tx, from: string, until: string): Map<string, number> {
  const base = { planId: null, patientUserId: null, byUserId: null, role: null, from, until }
  const n = new Map<string, number>()
  for (const row of tx.all<{ by_id: string | null; helper_id: string | null }>(ledgerQuery(tx, base).select(['b.id as by_id', 'h.id as helper_id']))) {
    for (const id of new Set([row.by_id, row.helper_id])) if (id !== null) n.set(id, (n.get(id) ?? 0) + 1)
  }
  return n
}

/** The people one entry names as written, or undefined when there is no such entry. */
export function entryPeople(tx: Tx, kind: EntryKind, id: string): { by_id: string | null; helper_id: string | null } | undefined {
  return tx.get<{ by_id: string | null; helper_id: string | null }>(
    tx.qb.selectFrom('v_ledger').select(['by_id', 'helper_id'])
      .where('kind', '=', kind === 'SessionAssistant' ? 'Session' : kind).where('entry_id', '=', id),
  )
}

export function latestCorrection(tx: Tx, kind: EntryKind, id: string): { now_by: string } | undefined {
  return tx.get<{ now_by: string }>(tx.qb.selectFrom('v_attribution').select('now_by').where('entry_kind', '=', kind).where('entry_id', '=', id))
}

export function insertCorrection(tx: Tx, c: {
  id: string; kind: EntryKind; entryId: string; wasBy: string | null; nowBy: string; reason: string | null; correctedBy: string; correctedAt: string
}): void {
  tx.run(tx.qb.insertInto('attribution_correction').values({
    id: c.id, entry_kind: c.kind, entry_id: c.entryId, was_by: c.wasBy, now_by: c.nowBy, reason: c.reason,
    corrected_by: c.correctedBy, corrected_at: c.correctedAt,
  }))
}

export function personExists(tx: Tx, userId: string): boolean {
  return tx.get<{ id: string }>(tx.qb.selectFrom('app_user').select('id').where('id', '=', userId)) !== undefined
}

export function staffOfUser(tx: Tx, userId: string): string | undefined {
  return tx.get<{ id: string }>(tx.qb.selectFrom('staff_profile').select('id').where('user_id', '=', userId))?.id
}

/** Commission already written for a session. It is money owed to someone, so a new name never moves it. */
export function sessionHasCommission(tx: Tx, sessionId: string): boolean {
  return tx.get<{ id: string }>(tx.qb.selectFrom('commission_entry').select('id').where('session_id', '=', sessionId)) !== undefined
}

export function setSessionPerson(tx: Tx, sessionId: string, column: 'performed_by' | 'assistant_id', staffId: string): void {
  tx.run(tx.qb.updateTable('procedure_session').set({ [column]: staffId }).where('id', '=', sessionId))
}
