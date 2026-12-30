import { describe, expect, it } from 'vitest'

import { nextStep, progressOf, type SummaryItem } from './plan-summary.js'

const item = (id: string, status: string, over: Partial<SummaryItem> = {}): SummaryItem =>
  ({ id, name: `Item ${id}`, status, priceVnd: 100_000, vatAddedVnd: 0, nextVisitAt: null, ...over })

describe('nextStep', () => {
  it.each([
    ['Draft', [], 'AddItems', null],
    ['Draft', [item('a', 'Proposed')], 'AskPatient', 'a'],
    ['Draft', [item('a', 'Declined')], 'AddItems', null],
    ['PendingApproval', [item('a', 'Proposed')], 'AskPatient', 'a'],
    ['Active', [item('a', 'Proposed'), item('b', 'InProgress')], 'Working', 'b'],
    ['Active', [item('a', 'Accepted'), item('b', 'Scheduled', { nextVisitAt: '2026-09-05 09:00:00' })], 'Visit', 'b'],
    ['Active', [item('a', 'Proposed'), item('b', 'Accepted')], 'Book', 'b'],
    ['Active', [item('a', 'Completed'), item('b', 'Proposed')], 'AskPatient', 'b'],
    ['Active', [item('a', 'Completed'), item('b', 'Declined')], 'Complete', null],
  ])('%s %# → %s', (status, items, kind, itemId) => {
    expect(nextStep(status, items)).toMatchObject({ kind, itemId })
  })

  it('names the earliest booked visit', () => {
    const items = [item('a', 'Scheduled', { nextVisitAt: '2026-09-09 09:00:00' }), item('b', 'Scheduled', { nextVisitAt: '2026-09-05 09:00:00' })]
    expect(nextStep('Active', items)).toMatchObject({ kind: 'Visit', itemId: 'b', at: '2026-09-05 09:00:00' })
  })

  it('is nothing once the plan is closed', () => {
    expect(nextStep('Completed', [])).toBeNull()
    expect(nextStep('Cancelled', [item('a', 'Skipped')])).toBeNull()
  })
})

it('progress leaves declined and skipped items out of the count and the value; an unpriced item adds nothing', () => {
  const items = [item('a', 'Completed'), item('b', 'Proposed', { priceVnd: null }), item('c', 'Declined'), item('d', 'Skipped')]
  expect(progressOf(items)).toEqual({ done: 1, total: 2, open: 1, valueVnd: 100_000 })
})

it('the value has the VAT an older invoice put on top of a price', () => {
  expect(progressOf([item('a', 'Completed', { vatAddedVnd: 10_000 }), item('b', 'Accepted'), item('c', 'Skipped', { vatAddedVnd: 10_000 })]).valueVnd).toBe(210_000)
})
