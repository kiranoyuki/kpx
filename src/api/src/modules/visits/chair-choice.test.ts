/**
 * The at-chair choices on their own (slice S9): no HTTP, a fresh seeded
 * database. Codes only (`conventions.md` §8).
 *
 * Seed facts relied on: `v-06` is Phạm Thị Ngọc's open visit (`pp-03`, plan
 * `tp-03`: `pr-08` crown Accepted, `pr-09` filling); `pr-01` is Hoàng Văn
 * Tuấn's (`pp-01`); `ft-02` is Ngọc's open follow-up, `ft-04` is another
 * patient's; `v-01` is Closed. `inv-05` is `tp-03`'s only invoice, not a draft.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { addLine } from '../billing/add-line.js'
import { openInvoice } from '../billing/open-invoice.js'
import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { getChairChoices } from './get-chair-choices.js'
import { recordChairChoice, type RecordChairChoiceInput } from './record-chair-choice.js'

const open: TestDatabase[] = []
const clock = FixedClock(TEST_NOW)
let ids = SeqIds('cc-new')

function database(): TestDatabase {
  ids = SeqIds('cc-new')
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

const ADD_FILLING: RecordChairChoiceInput = {
  visitId: 'v-06', choice: 'AddNow', procedureId: 'pr-09', patientConsent: true, contactAgreed: false,
  quotedAmountVnd: 500_000, followUpTaskId: null, note: 'Small occlusal lesion on #37; patient agreed to fill it today',
}
const DEFER_CROWN: RecordChairChoiceInput = {
  visitId: 'v-06', choice: 'AnotherDay', procedureId: 'pr-08', patientConsent: true, contactAgreed: false,
  quotedAmountVnd: 4_500_000, followUpTaskId: null, note: 'Crown after the root canal settles; book next month',
}

const record = (db: TestDatabase, input: Partial<RecordChairChoiceInput> = {}, at = clock) =>
  recordChairChoice({ input: { ...ADD_FILLING, ...input }, tx: db.tx, clock: at, ids, staffId: 'u-doc01' })

describe('recordChairChoice', () => {
  it('golden — "add it now", 500,000đ with consent, before the work: it shows on the visit', () => {
    const db = database()

    expect(record(db)).toEqual({ id: 'cc-new-1', visitId: 'v-06', choice: 'AddNow', decidedAt: '2026-09-04T10:00:00.000Z' })

    const panel = getChairChoices(db.tx, 'v-06')
    expect(panel.patient).toBe('Phạm Thị Ngọc')
    expect(panel.choices.at(-1)).toMatchObject({
      id: 'cc-new-1', choice: 'AddNow', procedureId: 'pr-09', quotedAmountVnd: 500_000, patientConsent: true, decidedBy: 'Trần Văn Minh',
    })
    // The seed's "still considering" on this visit comes first: history in decision order.
    expect(panel.choices.map((c) => c.choice)).toEqual(['Considering', 'AddNow'])
    expect(panel.procedures.map((p) => p.id)).toContain('pr-08')
    expect(panel.followUpTasks.map((t) => t.id)).toEqual(['ft-02'])
  })

  it('the required fields are checked before anything is read', () => {
    const db = database()

    expect(refusal(() => record(db, { patientConsent: false }))).toMatchObject({ code: 'REQUIRED_FIELD_MISSING', status: 422, field: 'patientConsent' })
    expect(refusal(() => record(db, { choice: 'KeepPlan', procedureId: null, note: 'x' })))
      .toMatchObject({ code: 'CHOICE_FIELD_NOT_ALLOWED', field: 'quotedAmountVnd' })
  })

  it('105 — the procedure must be this patient\'s', () => {
    const db = database()

    expect(refusal(() => record(db, { procedureId: 'pr-01' }))).toMatchObject({ code: 'CHOICE_PROCEDURE_OTHER_PATIENT', status: 422, field: 'procedureId' })
  })

  it('106 — the follow-up task must be this patient\'s', () => {
    const db = database()

    expect(refusal(() => record(db, { ...DEFER_CROWN, followUpTaskId: 'ft-04' })))
      .toMatchObject({ code: 'CHOICE_TASK_OTHER_PATIENT', status: 422, field: 'followUpTaskId' })
    expect(record(db, { ...DEFER_CROWN, followUpTaskId: 'ft-02' }).choice).toBe('AnotherDay')
  })

  it('107 — a closed visit takes no more choices', () => {
    const db = database()

    expect(refusal(() => record(db, { visitId: 'v-01', procedureId: 'pr-01' })))
      .toMatchObject({ code: 'CHOICE_VISIT_CLOSED', status: 409, field: 'visitId' })
  })
})

describe('108 — deferred work is not billed today', () => {
  const addCrown = (db: TestDatabase) => {
    const invoice = openInvoice({ input: { planId: 'tp-03' }, tx: db.tx, ids: SeqIds('inv-new') })
    return () => addLine({ input: { invoiceId: invoice.id, sessionId: null, procedureId: 'pr-08' }, tx: db.tx, clock, ids: SeqIds('il-new') })
  }

  it('the crown deferred at the chair today is refused on today\'s invoice, and nothing is written', () => {
    const db = database()
    record(db, DEFER_CROWN)
    const add = addCrown(db)

    expect(refusal(add)).toMatchObject({ code: 'CHOICE_FUTURE_WORK_BILLED_TODAY', status: 409, field: 'procedureId' })
    expect(db.sqlite.prepare("SELECT count(*) AS n FROM invoice_line WHERE procedure_id = 'pr-08'").get()).toEqual({ n: 0 })
  })

  it('the patient changed their mind later the same day: "add it now" makes it billable', () => {
    const db = database()
    record(db, DEFER_CROWN, FixedClock('2026-09-04T09:40:00.000Z'))
    record(db, { ...DEFER_CROWN, choice: 'AddNow', note: null })
    const add = addCrown(db)

    expect(add().lines.map((l) => l.procedureId)).toContain('pr-08')
  })
})
