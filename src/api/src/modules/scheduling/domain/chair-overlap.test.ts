/**
 * The predicate on its own: no database, no clock (`conventions.md` §2).
 *
 * Intervals are minutes from an arbitrary zero, so the cases read as a
 * timeline: A = [600, 630) is "10:00–10:30".
 */

import { describe, expect, it } from 'vitest'

import {
  intervalFor,
  intervalFromScheduledAt,
  intervalsOverlap,
  toAbsoluteMinutes,
  type Interval,
} from './chair-overlap.js'

const iv = (startMinutes: number, endMinutes: number): Interval => ({ startMinutes, endMinutes })

describe('intervalsOverlap', () => {
  it('touching ends do not overlap — one ends at 10:30, the next starts there', () => {
    expect(intervalsOverlap(iv(600, 630), iv(630, 660))).toBe(false)
    expect(intervalsOverlap(iv(630, 660), iv(600, 630))).toBe(false)
  })

  it('identical intervals overlap', () => {
    expect(intervalsOverlap(iv(600, 630), iv(600, 630))).toBe(true)
  })

  it('containment overlaps, both ways round', () => {
    expect(intervalsOverlap(iv(600, 700), iv(620, 640))).toBe(true)
    expect(intervalsOverlap(iv(620, 640), iv(600, 700))).toBe(true)
  })

  it('a partial overlap overlaps', () => {
    expect(intervalsOverlap(iv(600, 630), iv(615, 645))).toBe(true)
    expect(intervalsOverlap(iv(615, 645), iv(600, 630))).toBe(true)
  })

  it('disjoint intervals do not overlap', () => {
    expect(intervalsOverlap(iv(600, 630), iv(660, 690))).toBe(false)
    expect(intervalsOverlap(iv(660, 690), iv(600, 630))).toBe(false)
  })

  it('a zero-length interval overlaps nothing, even inside another interval', () => {
    expect(intervalsOverlap(iv(600, 600), iv(600, 630))).toBe(false)
    expect(intervalsOverlap(iv(615, 615), iv(600, 630))).toBe(false)
    expect(intervalsOverlap(iv(600, 630), iv(615, 615))).toBe(false)
    expect(intervalsOverlap(iv(600, 600), iv(600, 600))).toBe(false)
  })

  it('an inverted interval is empty, so it overlaps nothing', () => {
    expect(intervalsOverlap(iv(630, 600), iv(600, 660))).toBe(false)
  })
})

describe('toAbsoluteMinutes / intervalFor', () => {
  it('is ordered across midnight and across days', () => {
    const late = toAbsoluteMinutes('2026-09-10', '23:30')
    const nextDay = toAbsoluteMinutes('2026-09-11', '00:00')
    expect(nextDay - late).toBe(30)
  })

  it('builds the half-open interval a booking occupies', () => {
    const a = intervalFor('2026-09-10', '09:00', 30)
    const b = intervalFor('2026-09-10', '09:30', 30)
    expect(intervalsOverlap(a, b)).toBe(false)
    expect(intervalsOverlap(a, intervalFor('2026-09-10', '09:29', 30))).toBe(true)
  })

  it('reads a stored scheduled_at as written, with no timezone conversion', () => {
    expect(intervalFromScheduledAt('2026-09-10 09:00:00', 30)).toEqual(
      intervalFor('2026-09-10', '09:00', 30),
    )
    expect(intervalFromScheduledAt('2026-09-10T09:00:00', 30)).toEqual(
      intervalFor('2026-09-10', '09:00', 30),
    )
  })
})
