import { describe, expect, it } from 'vitest'

import { PLAN_STATUSES, isOpenWork, isPlanClosed, mayMovePlan, workRefusal } from './plan-chain.js'

describe('the plan chain', () => {
  it('allows exactly these moves', () => {
    const allowed = PLAN_STATUSES.flatMap((from) => PLAN_STATUSES.filter((to) => mayMovePlan(from, to)).map((to) => `${from}→${to}`))
    expect(allowed.sort()).toEqual([
      'Active→Cancelled', 'Active→Completed',
      'Draft→Active', 'Draft→Cancelled', 'Draft→PendingApproval',
      'PendingApproval→Active', 'PendingApproval→Cancelled', 'PendingApproval→Draft',
    ])
  })

  it('a completed or cancelled plan is closed', () => {
    expect(PLAN_STATUSES.filter(isPlanClosed)).toEqual(['Completed', 'Cancelled'])
  })
})

describe('workRefusal', () => {
  it('ordinary work needs an open plan; special work needs a started one', () => {
    expect(workRefusal({ status: 'Draft' }, { isSpecial: false })).toBeNull()
    expect(workRefusal({ status: 'Draft' }, { isSpecial: true })).toBe('PLAN_NOT_STARTED')
    expect(workRefusal({ status: 'PendingApproval' }, { isSpecial: true })).toBe('PLAN_NOT_STARTED')
    expect(workRefusal({ status: 'Active' }, { isSpecial: true })).toBeNull()
    expect(workRefusal({ status: 'Completed' }, { isSpecial: false })).toBe('PLAN_CLOSED')
  })
})

it('open work is everything not completed, declined or skipped', () => {
  expect(['Proposed', 'Accepted', 'Scheduled', 'InProgress', 'Completed', 'Declined', 'Skipped'].filter(isOpenWork))
    .toEqual(['Proposed', 'Accepted', 'Scheduled', 'InProgress'])
})
