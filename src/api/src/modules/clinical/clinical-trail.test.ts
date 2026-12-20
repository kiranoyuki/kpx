/**
 * The clinical audit trail (slice S13) on the use cases: no HTTP, a fresh
 * seeded database. Rule tests assert codes only (`conventions.md` §8).
 *
 * - 127: each clinical write leaves its trail row, and a failed trail row
 *   rolls the record back with it (one rollback test per command).
 * - 128: a trail row naming the wrong patient is refused, for each of the four
 *   record types.
 * - Golden scenario: seed `cel-03` — the receptionist typed Dr Minh's
 *   composite note on `ps-09`, and the record still names Dr Minh.
 *
 * Seed facts (`0509`, `1209`): `ps-05` is `pp-03`'s (u-pat03) open RCT session,
 * performed by `st-doc01` (Trần Văn Minh); `ps-09` is `pp-03`'s completed
 * filling, also `st-doc01`. `tc-01` and `hr-01`/`pm-01` belong to `pp-01`;
 * `cel-01..03` are seed trail ids, used to force a collision.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds, type Ids } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { appendClinicalEntry } from './append-clinical-entry.js'
import type { ClinicalEntityType } from './clinical-trail.repository.js'
import { completeSession } from './complete-session.js'
import { getClinicalTrail } from './get-clinical-trail.js'
import { markFindingEnteredInError } from './mark-finding-entered-in-error.js'
import { recordFindings } from './record-findings.js'
import { startSession } from './start-session.js'

const open: TestDatabase[] = []
function database(): TestDatabase {
  const db = createTestDatabase()
  open.push(db)
  return db
}
afterEach(() => {
  for (const db of open.splice(0)) db.close()
})

function refusal(fn: () => unknown): AppError {
  try {
    fn()
  } catch (error) {
    if (AppError.is(error)) return error
    throw error
  }
  throw new Error('expected a refusal, but the command succeeded')
}

const queuedIds = (...queue: string[]): Ids => ({ next: () => queue.shift() ?? 'exhausted' })
const deps = (db: TestDatabase, ids: Ids = SeqIds('n'), actingUserId = 'u-rec01') => ({
  tx: db.tx,
  clock: FixedClock(TEST_NOW),
  ids,
  actingUserId,
})
const entriesFor = (db: TestDatabase, entityId: string) =>
  db.sqlite
    .prepare('SELECT action, recorded_by, recorded_at, summary, before_summary, after_summary, reason FROM clinical_entry_log WHERE entity_id = ? ORDER BY rowid')
    .all(entityId)
const trailCount = (db: TestDatabase): number =>
  (db.sqlite.prepare('SELECT count(*) AS n FROM clinical_entry_log').get() as { n: number }).n
const session = (db: TestDatabase, id: string) =>
  db.sqlite.prepare('SELECT status, performed_by, progress_note, next_step_note FROM procedure_session WHERE id = ?').get(id)

const complete = (db: TestDatabase, ids?: Ids, dictatedBy: string | null = 'st-doc01') =>
  completeSession({
    input: { sessionId: 'ps-05', progressNote: 'Canals shaped and obturated. Temporary filling placed.', nextStepNote: null, dictatedBy },
    ...deps(db, ids),
  })
describe('127 — every clinical write commits its trail row', () => {
  it('charting: one Created row per finding, typed by the principal at the server time', () => {
    const db = database()
    const [a, b] = recordFindings({
      input: {
        personId: 'u-pat03',
        findings: [
          { toothCode: '37', surfaces: 'MO', conditionType: 'Caries', status: 'Active', severity: null, note: 'Dark shadow on bitewing.' },
          { toothCode: '11', surfaces: null, conditionType: 'Discolouration', status: 'Monitoring', severity: null, note: null },
        ],
      },
      ...deps(db),
    })
    expect(entriesFor(db, a?.id ?? '')).toEqual([
      { action: 'Created', recorded_by: 'u-rec01', recorded_at: '2026-09-04T10:00:00.000Z', summary: 'Charted Caries on 37 (MO).', before_summary: null, after_summary: 'Dark shadow on bitewing.', reason: null },
    ])
    expect(entriesFor(db, b?.id ?? '')).toMatchObject([{ action: 'Created', summary: 'Charted Discolouration on 11.' }])
  })

  it('charting rolls back: a failed trail row leaves no finding', () => {
    const db = database()
    expect(() =>
      recordFindings({
        input: { personId: 'u-pat03', findings: [{ toothCode: '37', surfaces: 'MO', conditionType: 'Caries', status: 'Active', severity: null, note: null }] },
        ...deps(db, queuedIds('tc-new-1', 'cel-01')),
      }),
    ).toThrow(/UNIQUE|PRIMARY KEY/i)
    expect(db.sqlite.prepare("SELECT count(*) AS n FROM tooth_condition WHERE id = 'tc-new-1'").get()).toEqual({ n: 0 })
  })

  it('entered in error: the mark is on the trail, with what it was before', () => {
    const db = database()
    markFindingEnteredInError({ input: { findingId: 'tc-01' }, ...deps(db) })
    expect(entriesFor(db, 'tc-01').at(-1)).toMatchObject({ action: 'EnteredInError', recorded_by: 'u-rec01', after_summary: 'EnteredInError' })
  })

  it('entered in error rolls back: a failed trail row leaves the finding as it was', () => {
    const db = database()
    expect(() => markFindingEnteredInError({ input: { findingId: 'tc-01' }, ...deps(db, queuedIds('cel-01')) })).toThrow(/UNIQUE|PRIMARY KEY/i)
    expect(db.sqlite.prepare("SELECT status FROM tooth_condition WHERE id = 'tc-01'").get()).toEqual({ status: 'Resolved' })
  })

  it('a session opened by the desk names the treating clinician, not the typist', () => {
    const db = database()
    const opened = startSession({ input: { procedureId: 'pr-08', performedBy: 'st-doc01', assistantId: null, nextStepNote: null }, ...deps(db) })
    expect(entriesFor(db, opened.id)).toMatchObject([
      { action: 'Created', recorded_by: 'u-rec01', summary: 'Opened session 1; treating clinician Trần Văn Minh.' },
    ])
    expect(session(db, opened.id)).toMatchObject({ performed_by: 'st-doc01' })
  })

  it('transcribing: the desk completes the session from the doctor’s dictation', () => {
    const db = database()
    complete(db)
    expect(entriesFor(db, 'ps-05')).toEqual([
      {
        action: 'Updated',
        recorded_by: 'u-rec01',
        recorded_at: '2026-09-04T10:00:00.000Z',
        summary: "Completed session 1. Note transcribed from Trần Văn Minh's dictation.",
        before_summary: null,
        after_summary: 'Canals shaped and obturated. Temporary filling placed.',
        reason: null,
      },
    ])
    expect(session(db, 'ps-05')).toMatchObject({ status: 'Completed', performed_by: 'st-doc01' })
  })

  it('completing rolls back: a failed trail row leaves the session open', () => {
    const db = database()
    // Two decision rows (Scheduled→InProgress→Completed), then the trail row collides.
    expect(() => complete(db, queuedIds('d-x1', 'd-x2', 'cel-01'))).toThrow(/UNIQUE|PRIMARY KEY/i)
    expect(session(db, 'ps-05')).toMatchObject({ status: 'Scheduled', progress_note: null })
  })

  it('a dictating clinician who does not exist is refused on its field', () => {
    const db = database()
    expect(refusal(() => complete(db, undefined, 'st-nobody'))).toMatchObject({ code: 'REFERENCED_ROW_MISSING', field: 'dictatedBy' })
  })

})

describe('128 — CLINICAL_LOG_ENTITY_OTHER_PATIENT', () => {
  // Each record belongs to pp-01 or pp-03; the trail row claims the other patient.
  it.each<[ClinicalEntityType, string, string]>([
    ['ToothCondition', 'tc-01', 'pp-03'],
    ['ProcedureSession', 'ps-05', 'pp-01'],
    ['HealthRecord', 'hr-01', 'pp-03'],
    ['PatientMedia', 'pm-01', 'pp-03'],
  ])('a %s trail row must name its own patient', (entityType, entityId, wrongPatient) => {
    const db = database()
    const before = trailCount(db)
    const write = (patientId: string) =>
      db.tx.write((t) =>
        appendClinicalEntry(t, { patientId, entityType, entityId, action: 'Updated', recordedBy: 'u-rec01', at: FixedClock(TEST_NOW).now(), summary: 'Test entry.', ids: SeqIds('cel-t') }),
      )
    expect(refusal(() => write(wrongPatient))).toMatchObject({ code: 'CLINICAL_LOG_ENTITY_OTHER_PATIENT', field: 'entityId' })
    expect(trailCount(db)).toBe(before)
  })

  it('a record that does not exist is refused, not logged', () => {
    const db = database()
    const error = refusal(() =>
      db.tx.write((t) =>
        appendClinicalEntry(t, { patientId: 'pp-01', entityType: 'HealthRecord', entityId: 'hr-nope', action: 'Updated', recordedBy: 'u-rec01', at: FixedClock(TEST_NOW).now(), summary: 'Test entry.', ids: SeqIds('cel-t') }),
      ),
    )
    expect(error).toMatchObject({ code: 'REFERENCED_ROW_MISSING', field: 'entityId' })
  })
})

describe('golden — seed cel-03: the desk typed Dr Minh’s composite note (decisions ruling 2)', () => {
  it('the trail names the typist and their role; the record still names the doctor', () => {
    const db = database()
    const trail = getClinicalTrail(db.tx, 'u-pat03')
    const cel03 = trail?.entries.find((e) => e.id === 'cel-03')
    expect(cel03).toMatchObject({
      entityType: 'ProcedureSession',
      entityId: 'ps-09',
      action: 'Created',
      recordedBy: { id: 'u-rec01', name: 'Phạm Thu Hà', role: 'Receptionist' },
      recordedAt: '2026-09-03T03:35:00.000Z',
      afterSummary: 'MOD composite on 37. Shade A2.',
    })
    expect(session(db, 'ps-09')).toMatchObject({ performed_by: 'st-doc01' })
  })

  it('newest first, across the seed’s stamps and the API’s', () => {
    const db = database()
    complete(db)
    const stamps = getClinicalTrail(db.tx, 'u-pat03')?.entries.map((e) => e.recordedAt) ?? []
    expect(stamps[0]).toBe('2026-09-04T10:00:00.000Z')
    expect([...stamps].sort().reverse()).toEqual(stamps)
  })
})
