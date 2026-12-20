/**
 * Attendance (slice S18) on the use cases: no HTTP, a fresh seeded database,
 * the test clock (2026-09-04 17:00 in the clinic). Codes only (§8).
 *
 * Seed facts (`0809`): Đỗ Văn Nam (`st-ast01`, `u-ast01`) is the one hourly
 * wage, from 2026-07-01. His August shifts `at-01`–`at-08` are paid
 * (`pay-2608-ast01`), 63.5 hours. September's `at-09` (08:00–17:00) and
 * `at-10` (08:00–16:00) are unpaid, and `at-11` was opened on 3 September at
 * 08:00 and never closed. Everyone else is on a monthly wage.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds } from '../../shared/ids.js'
import { toLocalDate, toLocalTime } from '../../shared/time.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { clockIn, clockOut } from './clock.js'
import { getMyAttendance } from './get-attendance.js'
import { correctShift, logShift } from './log-shift.js'

const open: TestDatabase[] = []
afterEach(() => {
  for (const db of open.splice(0)) db.close()
})

function setup() {
  const db = createTestDatabase()
  open.push(db)
  const clock = FixedClock(TEST_NOW)
  const ids = SeqIds('at-new')
  return {
    db, clock,
    clockIn: (user: string) => clockIn({ tx: db.tx, clock, ids, actingUserId: user }),
    clockOut: (user: string) => clockOut({ tx: db.tx, clock, actingUserId: user }),
    log: (staffId: string, date: string, from: string, to: string, totalMinutes: number | null = null) =>
      logShift({ input: { staffId, date: toLocalDate(date), clockIn: toLocalTime(from), clockOut: toLocalTime(to), totalMinutes, notes: null }, tx: db.tx, ids }),
    correct: (shiftId: string, date: string, from: string, to: string, totalMinutes: number | null = null, reason = 'Paper timesheet.') =>
      correctShift({ shiftId, input: { date: toLocalDate(date), clockIn: toLocalTime(from), clockOut: toLocalTime(to), totalMinutes, reason }, tx: db.tx, actingUserId: 'u-acc01' }),
    mine: (user: string, month: string | null = null) => getMyAttendance({ tx: db.tx, clock, actingUserId: user, month }),
  }
}

function refusal(fn: () => unknown): [string, string | undefined] {
  try {
    fn()
  } catch (error) {
    if (AppError.is(error)) return [error.code, error.field]
    throw error
  }
  throw new Error('expected a refusal, but the command succeeded')
}

describe('the E-example (`Design/workflows/attendance.md`): a forgotten clock-out, corrected, then a shift clocked', () => {
  it('the open shift blocks a new one and is too long to close; corrected, it frees the day', () => {
    const s = setup()
    expect(refusal(() => s.clockIn('u-ast01'))).toEqual(['ATT_NO_OVERLAP', undefined])
    expect(refusal(() => s.clockOut('u-ast01'))).toEqual(['ATT_SHIFT_TOO_LONG', undefined])

    const fixed = s.correct('at-11', '2026-09-03', '08:00', '16:00', 480, 'Forgot to clock out; the sheet says 16:00.')
    expect(fixed).toMatchObject({ id: 'at-11', date: '2026-09-03', clockIn: '08:00', clockOut: '16:00', totalMinutes: 480, paid: false })
    expect(fixed.notes).toBe('Corrected by Vũ Thị Lan: Forgot to clock out; the sheet says 16:00. (was 08:00–open)')

    expect(s.clockIn('u-ast01')).toMatchObject({ date: '2026-09-04', clockIn: '17:00', clockOut: null, totalMinutes: null })
    expect(refusal(() => s.clockIn('u-ast01'))).toEqual(['ATT_NO_OVERLAP', undefined])
    s.clock.advance(3.5 * 3_600_000)
    expect(s.clockOut('u-ast01')).toMatchObject({ clockIn: '17:00', clockOut: '20:30', totalMinutes: 210 })
    expect(refusal(() => s.clockOut('u-ast01'))).toEqual(['ATT_NO_OPEN_SHIFT', undefined])
  })

  it('reads back a month: August is 63.5 hours, every shift paid', () => {
    const august = setup().mine('u-ast01', '2026-08')
    expect([august.hourly, august.shifts.length, august.totalMinutes, august.shifts.every((x) => x.paid)]).toEqual([true, 8, 3810, true])
    expect(august.shifts[7]).toMatchObject({ date: '2026-08-26', clockIn: '08:00', clockOut: '15:30', totalMinutes: 450 })
  })

  it('clocking out under a minute after clocking in is refused', () => {
    const s = setup()
    s.correct('at-11', '2026-09-03', '08:00', '16:00')
    s.clockIn('u-ast01')
    s.clock.advance(30_000)
    expect(refusal(() => s.clockOut('u-ast01'))).toEqual(['ATT_SHIFT_TOO_SHORT', undefined])
  })
})

describe('rule 48 — only an hourly wage clocks in', () => {
  it.each([
    ['the receptionist clocks in', (s: ReturnType<typeof setup>) => s.clockIn('u-rec01'), undefined],
    ['a timesheet for the receptionist', (s: ReturnType<typeof setup>) => s.log('st-rec01', '2026-09-05', '08:00', '12:00'), 'staffId'],
    ['the assistant before any wage was set', (s: ReturnType<typeof setup>) => s.log('st-ast01', '2026-06-15', '08:00', '12:00'), 'staffId'],
  ])('%s → ATT_HOURLY_ONLY', (_name, act, field) => {
    expect(refusal(() => act(setup()))).toEqual(['ATT_HOURLY_ONLY', field])
  })

  it('a monthly wage reads as not hourly, with no shifts', () => {
    expect(setup().mine('u-rec01')).toMatchObject({ hourly: false, open: null, shifts: [], totalMinutes: 0 })
  })
})

describe('rule 49 — a paid shift is not changed here', () => {
  it('correcting a shift settled into August payroll → ATT_LOCKED_ONCE_SETTLED, and it is unchanged', () => {
    const s = setup()
    expect(refusal(() => s.correct('at-01', '2026-08-03', '08:00', '15:00'))).toEqual(['ATT_LOCKED_ONCE_SETTLED', undefined])
    expect(s.mine('u-ast01', '2026-08').shifts[0]).toMatchObject({ id: 'at-01', clockOut: '16:00', totalMinutes: 480 })
  })
})

describe('rules 50 and 51 — the total on the sheet matches the clocks', () => {
  it.each([
    [null, 'derived', 270],
    [270, 'kept', 270],
    [269, 'ATT_MINUTES_MATCH', null],
    [300, 'ATT_MINUTES_MATCH', null],
  ])('logging 08:00–12:30 with total %s → %s', (total, outcome, minutes) => {
    const s = setup()
    if (minutes === null) expect(refusal(() => s.log('st-ast01', '2026-08-31', '08:00', '12:30', total))).toEqual([outcome, 'totalMinutes'])
    else expect(s.log('st-ast01', '2026-08-31', '08:00', '12:30', total).totalMinutes).toBe(minutes)
  })

  it.each([
    [480, null],
    [null, null],
    [540, 'ATT_MINUTES_MATCH_ON_CORRECTION'],
  ])('correcting at-09 to 08:00–16:00 with total %s → %s', (total, code) => {
    const s = setup()
    if (code === null) expect(s.correct('at-09', '2026-09-01', '08:00', '16:00', total).totalMinutes).toBe(480)
    else expect(refusal(() => s.correct('at-09', '2026-09-01', '08:00', '16:00', total))).toEqual([code, 'totalMinutes'])
  })
})

describe('rule 52 — no two shifts of one person share a minute', () => {
  it('a timesheet over at-10 (08:00–16:00) is refused on clockIn; one starting as it ends is not', () => {
    const s = setup()
    expect(refusal(() => s.log('st-ast01', '2026-09-02', '15:00', '18:00'))).toEqual(['ATT_NO_OVERLAP', 'clockIn'])
    expect(s.log('st-ast01', '2026-09-02', '16:00', '18:00')).toMatchObject({ clockIn: '16:00', clockOut: '18:00', totalMinutes: 120 })
  })

  it('a shift left open runs on: no timesheet after it is taken until it is closed', () => {
    const s = setup()
    expect(refusal(() => s.log('st-ast01', '2026-09-05', '08:00', '12:00'))).toEqual(['ATT_NO_OVERLAP', 'clockIn'])
    s.correct('at-11', '2026-09-03', '08:00', '16:00')
    expect(s.log('st-ast01', '2026-09-05', '08:00', '12:00').totalMinutes).toBe(240)
  })

  it('a correction does not overlap the shift it corrects, but does any other', () => {
    const s = setup()
    expect(s.correct('at-10', '2026-09-02', '09:00', '16:00').totalMinutes).toBe(420)
    expect(refusal(() => s.correct('at-10', '2026-09-01', '09:00', '12:00'))).toEqual(['ATT_NO_OVERLAP', 'clockIn'])
  })
})

describe('the shape of a shift', () => {
  it.each([
    ['ends before it starts', () => setup().log('st-ast01', '2026-09-05', '12:00', '08:00'), ['ATT_SHIFT_ENDS_BEFORE_START', 'clockOut']],
    ['lasts over 16 hours', () => setup().log('st-ast01', '2026-09-05', '06:00', '23:00'), ['ATT_SHIFT_TOO_LONG', 'clockOut']],
    ['is corrected without a reason', () => setup().correct('at-09', '2026-09-01', '08:00', '16:00', null, '  '), ['ATT_CORRECTION_NEEDS_REASON', 'reason']],
    ['names a shift that does not exist', () => setup().correct('at-99', '2026-09-01', '08:00', '16:00'), ['NOT_FOUND', undefined]],
  ])('a shift that %s is refused', (_name, act, expected) => {
    expect(refusal(act)).toEqual(expected)
  })
})
