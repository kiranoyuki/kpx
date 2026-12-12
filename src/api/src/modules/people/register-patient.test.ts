/**
 * The use case on its own: no HTTP, no Fastify, a fresh seeded database.
 *
 * The rollback test is the reason this slice exists (`conventions.md` §11). A
 * failure after the person insert must take that insert with it — an orphan
 * `app_user` is a real bug, not a half-saved patient.
 */

import { afterEach, describe, expect, it } from 'vitest'

import type { Ids } from '../../shared/ids.js'
import type { Clock } from '../../shared/clock.js'
import { FixedClock } from '../../shared/clock.js'
import { SeqIds } from '../../shared/ids.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { registerPatient, type RegisterPatientInput } from './register-patient.js'

const open: TestDatabase[] = []

function database(): TestDatabase {
  const db = createTestDatabase()
  open.push(db)
  return db
}

afterEach(() => {
  for (const db of open.splice(0)) db.close()
})

const INPUT: RegisterPatientInput = {
  fullName: 'Nguyễn Thị Walk-in',
  phone: '0912345999',
  nationalId: '079199001122',
}

function register(
  db: TestDatabase,
  input: RegisterPatientInput = INPUT,
  ids: Ids = SeqIds('person'),
  clock: Clock = FixedClock(TEST_NOW),
) {
  return registerPatient({ input, tx: db.tx, clock, ids, staffId: 'u-rec01' })
}

describe('registerPatient', () => {
  it('writes the person and the care relationship together', () => {
    const db = database()

    const patient = register(db)

    expect(patient).toEqual({
      id: 'person-1',
      fullName: INPUT.fullName,
      phone: INPUT.phone,
      nationalId: INPUT.nationalId,
      status: 'Active',
      createdAt: '2026-09-04T10:00:00.000Z',
    })

    const user = db.sqlite
      .prepare(
        `SELECT full_name, phone, national_id, role, status, verified_at, verified_by, created_at
         FROM app_user WHERE id = ?`,
      )
      .get('person-1')

    expect(user).toEqual({
      full_name: INPUT.fullName,
      phone: INPUT.phone,
      national_id: INPUT.nationalId,
      role: 'Patient',
      status: 'Active',
      verified_at: '2026-09-04T10:00:00.000Z',
      verified_by: 'u-rec01',
      created_at: '2026-09-04T10:00:00.000Z',
    })

    const profile = db.sqlite
      .prepare('SELECT user_id, created_by, created_at FROM patient_profile WHERE id = ?')
      .get('person-2')

    expect(profile).toEqual({
      user_id: 'person-1',
      created_by: 'u-rec01',
      created_at: '2026-09-04T10:00:00.000Z',
    })
  })

  it('accepts a walk-in with no national ID', () => {
    const db = database()

    const patient = register(db, { fullName: 'Lê Văn Không CCCD', phone: '0912345888' })

    expect(patient.nationalId).toBeNull()
    expect(
      db.sqlite.prepare('SELECT national_id FROM app_user WHERE id = ?').get('person-1'),
    ).toEqual({ national_id: null })
  })

  it('leaves no orphan app_user when the profile insert fails mid-transaction', () => {
    const db = database()
    const before = db.sqlite.prepare('SELECT count(*) AS n FROM app_user').get() as { n: number }

    // The second id is an existing patient_profile primary key, so the first
    // insert succeeds and the second is refused — exactly the mid-transaction
    // failure the rollback test needs to force.
    let calls = 0
    const collidingIds: Ids = {
      next: () => {
        calls += 1
        return calls === 1 ? 'u-orphan' : 'pp-01'
      },
    }

    expect(() => register(db, INPUT, collidingIds)).toThrow(/UNIQUE|PRIMARY KEY/i)

    expect(
      db.sqlite.prepare('SELECT count(*) AS n FROM app_user WHERE id = ?').get('u-orphan'),
    ).toEqual({ n: 0 })
    expect(
      db.sqlite.prepare('SELECT count(*) AS n FROM patient_profile WHERE user_id = ?').get('u-orphan'),
    ).toEqual({ n: 0 })

    // And the seed is untouched: the failed transaction wrote nothing at all.
    expect(db.sqlite.prepare('SELECT count(*) AS n FROM app_user').get()).toEqual(before)
  })
})
