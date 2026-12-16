/**
 * The planning use cases on their own: no HTTP, a fresh seeded database.
 *
 * Seed facts relied on (`0409`): `tp-03` is an Active PerSession plan for
 * `u-pat03`; `sc-06` crown requires a material, `sc-05` RCT does not.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { createPlan } from './create-plan.js'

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

describe('createPlan', () => {
  it('opens a Draft plan for the person, owned by the lead doctor', () => {
    const db = database()

    const plan = createPlan({
      input: {
        personId: 'u-pat01',
        doctorId: 'st-doc01',
        title: 'Crown review',
        paymentMode: 'PerSession',
        startDate: null,
        notes: null,
      },
      tx: db.tx,
      clock: FixedClock(TEST_NOW),
      ids: SeqIds('tp-new'),
    })

    expect(plan).toMatchObject({ id: 'tp-new-1', patientId: 'pp-01', status: 'Draft' })
    expect(
      db.sqlite.prepare("SELECT patient_id, doctor_id, status, created_at FROM treatment_plan WHERE id = 'tp-new-1'").get(),
    ).toEqual({ patient_id: 'pp-01', doctor_id: 'st-doc01', status: 'Draft', created_at: '2026-09-04T10:00:00.000Z' })
  })

  it('refuses a person with no patient profile, on personId', () => {
    const db = database()
    const error = refusal(() =>
      createPlan({
        input: { personId: 'u-rec01', doctorId: 'st-doc01', title: 'x', paymentMode: 'PerSession', startDate: null, notes: null },
        tx: db.tx,
        clock: FixedClock(TEST_NOW),
        ids: SeqIds('tp-new'),
      }),
    )
    expect(error).toMatchObject({ code: 'REFERENCED_ROW_MISSING', field: 'personId' })
  })
})
