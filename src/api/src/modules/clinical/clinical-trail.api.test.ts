/**
 * S13's dedicated assertion set, through the real router and staff guard.
 *
 * **No clinical write path exists without a trail row.** Proved two ways for
 * each of the four record types `clinical_entry_log` covers:
 *
 * 1. *Behaviour* — every route that writes a ToothCondition or a
 *    ProcedureSession is called by the manager for the receptionist and leaves exactly one new
 *    trail row on that record, with the receptionist as who did it.
 * 2. *Inventory* — the source is scanned for every statement that writes a
 *    clinical table. Each writer must be on the list below, and every use case
 *    calling one must also append a trail row. The routes that write a
 *    PatientMedia are called in `pictures.api.test.ts`.
 *
 * **No route mutates the trail** (rule 129): there is a GET and nothing else.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { createTestApi, type TestApi } from '../../../test/helpers/api.js'
import { peopleRoutes } from '../people/people.routes.js'
import { clinicalRoutes } from './clinical.routes.js'

const open: TestApi[] = []
function api(): TestApi {
  const created = createTestApi({ routes: { clinic: [clinicalRoutes, peopleRoutes] } })
  open.push(created)
  return created
}
afterEach(async () => {
  for (const created of open.splice(0)) await created.close()
})

const RECEPTIONIST = 'u-rec01'
const post = (t: TestApi, url: string, payload: Record<string, unknown> = {}) =>
  t.inject({ method: 'POST', url: `/api/clinic${url}`, as: 'u-mgr01', payload: { ...payload, doneBy: RECEPTIONIST } })
const trailOn = (t: TestApi, entityId: string) =>
  t.db.sqlite
    .prepare('SELECT action, recorded_by FROM clinical_entry_log WHERE entity_id = ? ORDER BY rowid')
    .all(entityId) as Array<{ action: string; recorded_by: string }>

describe('127 — each clinical write route leaves exactly one trail row, typed by the principal', () => {
  it('ToothCondition: charting a finding', async () => {
    const t = api()
    const response = await post(t, '/patients/u-pat03/findings', { findings: [{ toothCode: '37', surfaces: 'MO', conditionType: 'Caries' }] })
    expect(response.statusCode).toBe(201)
    const id = response.json<{ findings: Array<{ id: string }> }>().findings[0]?.id ?? ''
    expect(trailOn(t, id)).toEqual([{ action: 'Created', recorded_by: RECEPTIONIST }])
  })

  it('HealthRecord: saving it, with what it said before', async () => {
    const t = api()
    const id = (t.db.sqlite.prepare("SELECT h.id FROM health_record h JOIN patient_profile p ON p.id = h.patient_id WHERE p.user_id = 'u-pat01'").get() as { id: string }).id
    const before = trailOn(t, id).length
    expect((await post(t, '/patients/u-pat01/health', { allergies: 'Latex' })).statusCode).toBe(200)
    expect(trailOn(t, id).slice(before)).toEqual([{ action: 'Updated', recorded_by: RECEPTIONIST }])
  })

  it('ToothCondition: marking a finding entered in error', async () => {
    const t = api()
    const before = trailOn(t, 'tc-08').length
    expect((await post(t, '/findings/tc-08/entered-in-error')).statusCode).toBe(200)
    expect(trailOn(t, 'tc-08').slice(before)).toEqual([{ action: 'EnteredInError', recorded_by: RECEPTIONIST }])
  })

  it('ProcedureSession: opening a session', async () => {
    const t = api()
    const response = await post(t, '/procedures/pr-08/sessions', { performedBy: 'st-doc01' })
    expect(response.statusCode).toBe(201)
    expect(trailOn(t, response.json<{ id: string }>().id)).toEqual([{ action: 'Created', recorded_by: RECEPTIONIST }])
  })

  it('ProcedureSession: completing it from dictation', async () => {
    const t = api()
    const response = await post(t, '/sessions/ps-05/complete', { progressNote: 'Obturated.', dictatedBy: 'st-doc01' })
    expect(response.statusCode).toBe(200)
    expect(trailOn(t, 'ps-05')).toEqual([{ action: 'Updated', recorded_by: RECEPTIONIST }])
  })

  it('ProcedureSession: correcting its note', async () => {
    const t = api()
    const before = trailOn(t, 'ps-09').length
    const response = await post(t, '/sessions/ps-09/corrections', { progressNote: 'MOD composite on 37. Shade A3.', reason: 'Shade read back as A3.' })
    expect(response.statusCode).toBe(200)
    expect(trailOn(t, 'ps-09').slice(before)).toEqual([{ action: 'Corrected', recorded_by: RECEPTIONIST }])
  })
})

// ---- the inventory ---------------------------------------------------------

const SRC = join(import.meta.dirname, '../..')
const CLINICAL_TABLES = ['health_record', 'tooth_condition', 'procedure_session', 'patient_media'] as const

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return path.endsWith('.ts') && !path.endsWith('.test.ts') ? [path] : []
  })
}

/** `file#function` for every statement that inserts, updates or deletes a clinical table. */
function writersOf(table: string): string[] {
  const statement = new RegExp(
    `(insertInto|updateTable|deleteFrom)\\(\\s*'${table}'|(INSERT INTO|UPDATE|DELETE FROM)\\s+${table}\\b`,
    'g',
  )
  return sourceFiles(SRC).flatMap((file) => {
    const text = readFileSync(file, 'utf8')
    return [...text.matchAll(statement)].map((match) => {
      const head = text.slice(0, match.index)
      const fn = [...head.matchAll(/export function (\w+)/g)].at(-1)?.[1] ?? '?'
      return `${relative(SRC, file)}#${fn}`
    })
  })
}

/**
 * Every writer of a clinical table, and whether its writes are clinical data.
 * `setSessionWorth` is the exception: it stamps a session's price when it
 * is invoiced (rules 29/32) — money, not a clinical fact.
 */
const WRITERS: Record<(typeof CLINICAL_TABLES)[number], Record<string, 'logged' | 'price, not clinical data' | 'logged by the completion in the same write'>> = {
  health_record: { 'modules/people/people.repository.ts#putHealth': 'logged' },
  patient_media: {
    'modules/pictures/pictures.repository.ts#insertPicture': 'logged',
    'modules/pictures/pictures.repository.ts#setPictureStatus': 'logged',
  },
  tooth_condition: {
    'modules/clinical/clinical.repository.ts#insertFinding': 'logged',
    'modules/clinical/clinical.repository.ts#markFindingEnteredInError': 'logged',
    'modules/clinical/clinical.repository.ts#replaceFinding': 'logged',
    'modules/clinical/clinical.repository.ts#resolveFinding': 'logged',
  },
  procedure_session: {
    'modules/clinical/clinical.repository.ts#insertSession': 'logged',
    'modules/clinical/clinical.repository.ts#completeSessionRow': 'logged',
    'modules/clinical/clinical.repository.ts#correctSessionNotes': 'logged',
    'modules/clinical/clinical.repository.ts#setSessionStaff': 'logged by the completion in the same write',
    'modules/planning/planning.repository.ts#cancelSession': 'logged',
    'modules/ledger/ledger.repository.ts#setSessionPerson': 'logged',
    'modules/billing/billing.repository.ts#setSessionWorth': 'price, not clinical data',
  },
}

describe('127 — the write-path inventory', () => {
  it.each(CLINICAL_TABLES)('every writer of %s is known', (table) => {
    expect(writersOf(table).sort()).toEqual(Object.keys(WRITERS[table]).sort())
  })

  it('every use case that calls a logged writer also appends a trail row', () => {
    const logged = CLINICAL_TABLES.flatMap((table) =>
      Object.entries(WRITERS[table]).flatMap(([writer, kind]) => (kind === 'logged' ? [writer.split('#')[1] ?? ''] : [])),
    )
    // A caller is any file importing a logged writer from a repository.
    const imports = /import \{([^}]*)\} from '[^']*\.repository\.js'/g
    const callers = sourceFiles(SRC).filter((file) =>
      [...readFileSync(file, 'utf8').matchAll(imports)].some((m) =>
        (m[1] ?? '').split(',').some((name) => logged.includes(name.trim().split(/\s+as\s+/)[0] ?? '')),
      ),
    )
    expect(callers.map((f) => relative(SRC, f)).sort()).toEqual([
      'modules/clinical/chart-finished-work.ts',
      'modules/clinical/complete-session.ts',
      'modules/clinical/correct-session.ts',
      'modules/clinical/mark-finding-entered-in-error.ts',
      'modules/clinical/record-findings.ts',
      'modules/clinical/start-session.ts',
      'modules/ledger/correct-attribution.ts',
      'modules/people/save-health.ts',
      'modules/pictures/add-picture.ts',
      'modules/pictures/correct-picture.ts',
      'modules/pictures/mark-picture-entered-in-error.ts',
      'modules/planning/record-decision.ts',
    ])
    for (const file of callers) expect(readFileSync(file, 'utf8')).toMatch(/\bappendClinicalEntry\(t,/)
  })
})

// ---- the trail itself -------------------------------------------------------

describe('129 — the trail is append-only', () => {
  it.each([
    ['PUT', '/api/clinic/clinical-trail/cel-03'],
    ['PATCH', '/api/clinic/clinical-trail/cel-03'],
    ['DELETE', '/api/clinic/clinical-trail/cel-03'],
    ['DELETE', '/api/clinic/patients/u-pat03/clinical-trail'],
    ['PUT', '/api/clinic/patients/u-pat03/clinical-trail'],
    ['POST', '/api/clinic/patients/u-pat03/clinical-trail'],
  ] as const)('%s %s does not exist', async (method, url) => {
    const t = api()
    const response = await t.inject({ method, url, as: 'u-mgr01', payload: {} })
    expect(response.statusCode).toBe(404)
    expect(t.db.sqlite.prepare("SELECT summary FROM clinical_entry_log WHERE id = 'cel-03'").get()).toEqual({
      summary: "Receptionist entered the composite filling note from Dr Minh's dictation.",
    })
  })
})

describe('the trail read', () => {
  it("names who typed each entry and their role — Ngọc's record, typed by the desk", async () => {
    const t = api()
    const response = await t.inject({ method: 'GET', url: '/api/clinic/patients/u-pat03/clinical-trail', as: 'u-mgr01' })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      patientName: 'Phạm Thị Ngọc',
      entries: [{ id: 'cel-03', entityId: 'ps-09', recordedBy: { name: 'Phạm Thu Hà', role: 'Receptionist' } }],
    })
  })

  it('the chart says who last entered each session', async () => {
    const t = api()
    const chart = await t.inject({ method: 'GET', url: '/api/clinic/patients/u-pat03/chart', as: 'u-mgr01' })
    const sessions = chart.json<{ procedures: Array<{ sessions: Array<{ id: string; performedBy: string; lastEntry: unknown }> }> }>()
      .procedures.flatMap((p) => p.sessions)
    expect(sessions.find((s) => s.id === 'ps-09')).toMatchObject({
      performedBy: 'st-doc01',
      lastEntry: { name: 'Phạm Thu Hà', role: 'Receptionist', action: 'Created' },
    })
  })

  it('404 for a person who is not a patient', async () => {
    const t = api()
    expect((await t.inject({ method: 'GET', url: '/api/clinic/patients/u-nobody/clinical-trail', as: 'u-mgr01' })).statusCode).toBe(404)
  })
})

describe('130 — at the HTTP edge', () => {
  it('a correction that names another clinician is refused on performedBy', async () => {
    const t = api()
    const response = await post(t, '/sessions/ps-09/corrections', { performedBy: 'st-doc04', progressNote: 'x', reason: 'Wrong doctor' })
    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ error: { code: 'CLINICAL_PERFORMER_IMMUTABLE', field: 'performedBy' } })
  })
})
