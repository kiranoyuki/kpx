import { describe, expect, it } from 'vitest'

import { finishesProcedure, isAtLeastAccepted, stepsToward } from './session-progress.js'

describe('20 — isAtLeastAccepted', () => {
  it.each([
    ['Accepted', true],
    ['Scheduled', true],
    ['InProgress', true],
    ['Completed', true],
    ['Proposed', false],
    ['Declined', false],
    ['Skipped', false],
  ])('%s → %s', (status, expected) => {
    expect(isAtLeastAccepted(status)).toBe(expected)
  })
})

describe('stepsToward', () => {
  const walk = (from: string, to: Parameters<typeof stepsToward>[1]) =>
    stepsToward(from, to).map((s) => `${s.from}→${s.to}`)

  it('walks an Accepted procedure through Scheduled to InProgress, one legal step at a time', () => {
    expect(walk('Accepted', 'InProgress')).toEqual(['Accepted→Scheduled', 'Scheduled→InProgress'])
  })

  it('walks a Scheduled procedure all the way to Completed', () => {
    expect(walk('Scheduled', 'Completed')).toEqual(['Scheduled→InProgress', 'InProgress→Completed'])
  })

  it('takes no step when the procedure is already there', () => {
    expect(walk('InProgress', 'InProgress')).toEqual([])
  })

  it('never walks backwards', () => {
    expect(walk('Completed', 'InProgress')).toEqual([])
  })

  it('takes no step off the forward path', () => {
    expect(walk('Proposed', 'InProgress')).toEqual([])
    expect(walk('Skipped', 'Completed')).toEqual([])
  })
})

describe('finishesProcedure', () => {
  it('the last planned session finishes it', () => {
    expect(finishesProcedure(2, 2)).toBe(true)
  })

  it('an earlier session does not', () => {
    expect(finishesProcedure(1, 2)).toBe(false)
  })

  it('an extra session beyond the plan still counts as finished', () => {
    expect(finishesProcedure(3, 2)).toBe(true)
  })
})
