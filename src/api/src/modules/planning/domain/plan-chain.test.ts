import { describe, expect, it } from 'vitest'

import { PLAN_STATUSES, isOpenWork, isPlanClosed, mayMovePlan } from './plan-chain.js'

describe('the plan chain', () => {
  it('allows exactly these moves', () => {
    const allowed = PLAN_STATUSES.flatMap((from) => PLAN_STATUSES.filter((to) => mayMovePlan(from, to)).map((to) => `${from}→${to}`))
    expect(allowed.sort()).toEqual([
      'Active→Cancelled', 'Active→Completed',
      'Draft→Active', 'Draft→Cancelled',
      'PendingApproval→Active', 'PendingApproval→Cancelled',
    ])
  })

  it('a completed or cancelled plan is closed', () => {
    expect(PLAN_STATUSES.filter(isPlanClosed)).toEqual(['Completed', 'Cancelled'])
  })
})

it('open work is everything not completed, declined or skipped', () => {
  expect(['Proposed', 'Accepted', 'Scheduled', 'InProgress', 'Completed', 'Declined', 'Skipped'].filter(isOpenWork))
    .toEqual(['Proposed', 'Accepted', 'Scheduled', 'InProgress'])
})
