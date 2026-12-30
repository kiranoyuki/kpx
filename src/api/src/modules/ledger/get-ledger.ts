/**
 * The ledger read ("Sổ ghi nhận", and a plan's or a patient's history): what
 * was done and who it is recorded for, newest first. Structured facts only;
 * the page words them, in either language.
 */

import type { Transactor } from '@kpx/db'

import { vietnameseName } from '../services/domain/names.js'
import { countLedger, listLedger, type LedgerFilter, type LedgerRow } from './ledger.repository.js'
import { clinicDateOf, clinicTimeOf, instantOfStored } from '../../shared/time.js'

export interface LedgerPerson {
  userId: string
  name: string
  role: string
  /** What a correction calls this person's place on the entry; null when it cannot be corrected. */
  entryKind: string | null
  /** The name first written, when it has been corrected. */
  wasName: string | null
}

export interface LedgerEntry {
  id: string
  kind: string
  entryId: string
  at: string
  date: string
  time: string
  personId: string | null
  patient: string | null
  planId: string | null
  plan: string | null
  procedureId: string | null
  event: string
  fromEvent: string | null
  subject: string | null
  /** The service's Vietnamese name, when the entry is about a service. */
  subjectVi: string | null
  detail: string | null
  number: number | null
  total: number | null
  amountVnd: number | null
  note: string | null
  reason: string | null
  riskExplained: boolean
  people: LedgerPerson[]
  correctionReason: string | null
}

const num = (v: number | null): number | null => (v === null ? null : Number(v))

function toEntry(row: LedgerRow): LedgerEntry {
  const at = instantOfStored(row.at)
  const people: LedgerPerson[] = []
  if (row.by_id !== null) {
    people.push({ userId: row.by_id, name: row.by_name ?? '', role: row.by_role ?? '', entryKind: row.kind, wasName: row.was_name })
  }
  if (row.helper_id !== null) {
    people.push({ userId: row.helper_id, name: row.helper_name ?? '', role: row.helper_role ?? '', entryKind: row.helper_kind, wasName: row.helper_was_name })
  }
  return {
    id: `${row.kind}:${row.entry_id}`, kind: row.kind, entryId: row.entry_id,
    at, date: clinicDateOf(at), time: clinicTimeOf(at),
    personId: row.patient_user_id, patient: row.patient, planId: row.plan_id, plan: row.plan, procedureId: row.procedure_id,
    event: row.event, fromEvent: row.from_event, subject: row.subject, subjectVi: vietnameseName(row.subject_text), detail: row.detail,
    number: num(row.number), total: num(row.total), amountVnd: num(row.amount_vnd),
    note: row.note, reason: row.reason, riskExplained: Number(row.risk_explained) === 1,
    people, correctionReason: row.fix_reason,
  }
}

export function getLedger(tx: Transactor, filter: LedgerFilter, limit: number): { entries: LedgerEntry[]; total: number } {
  return tx.read((t) => ({ entries: listLedger(t, filter, limit).map(toEntry), total: countLedger(t, filter) }))
}
