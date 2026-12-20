/**
 * The end-of-shift sweep (slice S12). No HTTP; a fresh seeded database. "Now"
 * is 2026-09-06 10:00 in the clinic.
 *
 * Seed facts relied on (`1209`): Lý Văn Hùng's walk-in `v-08` waits on the lab
 * (`vw-07`, owner Phạm Thu Hà, expected 09-03 10:40). Open tasks: `ft-03` lab
 * (next try 09-04 09:00), `ft-04` payment (next try 09-03 09:00), `ft-02` the
 * crown-quote call (next try 09-06 09:00). `ft-01` is Done.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { SeqIds } from '../../shared/ids.js'
import { toLocalTime } from '../../shared/time.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { addVisitWait } from './add-visit-wait.js'
import { sweepOfTask, sweepOfWait } from './domain/end-of-shift.js'
import { getEndOfShift } from './get-end-of-shift.js'

const open: TestDatabase[] = []
const clock = FixedClock('2026-09-06T03:00:00Z')

function database(): TestDatabase {
  const db = createTestDatabase()
  open.push(db)
  return db
}

afterEach(() => {
  for (const db of open.splice(0)) db.close()
})

const brief = (rows: Array<{ id: string; owner: string; nextDue: { date: string; time: string } | null; overdue: boolean }>) =>
  rows.map((r) => [r.id, r.owner, r.nextDue === null ? null : `${r.nextDue.date} ${r.nextDue.time}`, r.overdue])

describe('golden — TT08 "Cuối ca rà hàng chờ, thanh toán chưa xác nhận, việc chờ labo và các cuộc gọi còn mở"', () => {
  it('every open item lands in one pile, with its owner and next due time; overdue first', () => {
    const sweep = getEndOfShift(database().tx, clock)

    expect(sweep.now).toMatchObject({ date: '2026-09-06', time: '10:00' })
    expect(brief(sweep.sweeps.lab)).toEqual([
      ['vw-07', 'Phạm Thu Hà', '2026-09-03 10:40', true],
      ['ft-03', 'Phạm Thu Hà', '2026-09-04 09:00', true],
    ])
    expect(brief(sweep.sweeps.payments)).toEqual([['ft-04', 'Phạm Thu Hà', '2026-09-03 09:00', true]])
    expect(brief(sweep.sweeps.calls)).toEqual([['ft-02', 'Phạm Thu Hà', '2026-09-06 09:00', true]])
    expect(sweep.sweeps.waits).toEqual([])
    expect(sweep.sweeps.lab[0]).toMatchObject({ kind: 'wait', patient: 'Lý Văn Hùng', what: 'LabNotBack', visitId: 'v-08' })
    expect(sweep.sweeps.calls[0]).toMatchObject({ kind: 'task', what: 'NewTreatmentQuote', detail: 'Crown quote — tooth 36' })
  })

  it('a new pending payment joins payments; a wait with no time goes last in its pile, flagged by a null', () => {
    const db = database()
    const wait = (reason: 'PaymentPending' | 'MissingSupplies' | 'DoctorBusy', expected: string | null, n: number) =>
      addVisitWait({
        input: { visitId: 'v-08', reason, detail: null, ownerId: 'u-ast01', expectedTime: expected === null ? null : toLocalTime(expected), blocksChair: false },
        tx: db.tx, clock, ids: SeqIds(`vw-${String(n)}`),
      })
    wait('PaymentPending', '17:00', 1)
    wait('MissingSupplies', null, 2)
    wait('DoctorBusy', '11:00', 3)

    const sweep = getEndOfShift(db.tx, clock)
    expect(brief(sweep.sweeps.payments)).toEqual([
      ['ft-04', 'Phạm Thu Hà', '2026-09-03 09:00', true],
      ['vw-1-1', 'Đỗ Văn Nam', '2026-09-06 17:00', false],
    ])
    expect(brief(sweep.sweeps.waits)).toEqual([
      ['vw-3-1', 'Đỗ Văn Nam', '2026-09-06 11:00', false],
      ['vw-2-1', 'Đỗ Văn Nam', null, false],
    ])
  })
})

describe('the piles', () => {
  it.each([
    ['PaymentPending', 'payments'], ['LabNotBack', 'lab'], ['ChairNotReady', 'waits'], ['DoctorBusy', 'waits'],
  ])('a %s wait goes to %s', (reason, pile) => expect(sweepOfWait(reason)).toBe(pile))

  it.each([
    ['PaymentFollowUp', 'payments'], ['UnconfirmedTransfer', 'payments'], ['LabFollowUp', 'lab'],
    ['AfterCareCall', 'calls'], ['NewTreatmentQuote', 'calls'], ['Other', 'calls'],
  ])('a %s task goes to %s', (taskType, pile) => expect(sweepOfTask(taskType)).toBe(pile))
})
