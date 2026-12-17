import { describe, expect, it } from 'vitest'

import { isOpenProcedure, toothLinkRefusal, toothUnlinkRefusal } from './tooth-links.js'

// rule 10's seven statuses (planning's decision chain) and the plan's five (`ck` on treatment_plan.status)
const PROCEDURE_STATUSES = ['Proposed', 'Accepted', 'Declined', 'Scheduled', 'InProgress', 'Completed', 'Skipped'] as const
const PLAN_STATUSES = ['Draft', 'PendingApproval', 'Active', 'Completed', 'Cancelled'] as const

describe('toothLinkRefusal', () => {
  it.each([
    ['Proposed', 'Active', null],
    ['Accepted', 'Draft', null],
    ['Scheduled', 'PendingApproval', null],
    ['InProgress', 'Active', null],
    ['Completed', 'Active', 'PROC_TOOTH_PROCEDURE_CLOSED'],
    ['Declined', 'Active', 'PROC_TOOTH_PROCEDURE_CLOSED'],
    ['Skipped', 'Active', 'PROC_TOOTH_PROCEDURE_CLOSED'],
    ['Accepted', 'Completed', 'PROC_TOOTH_PLAN_CLOSED'],
    ['Proposed', 'Cancelled', 'PROC_TOOTH_PLAN_CLOSED'],
    // the procedure is named first when both are closed
    ['Completed', 'Cancelled', 'PROC_TOOTH_PROCEDURE_CLOSED'],
  ] as const)('%s procedure on a %s plan → %s', (procedure, plan, expected) => {
    expect(toothLinkRefusal(procedure, plan)).toBe(expected)
  })

  it('opens exactly the planned statuses, on exactly the open plans', () => {
    const open = PROCEDURE_STATUSES.flatMap((procedure) =>
      PLAN_STATUSES.filter((plan) => toothLinkRefusal(procedure, plan) === null).map((plan) => `${procedure}/${plan}`),
    )
    expect(open).toHaveLength(4 * 3)
    expect(PROCEDURE_STATUSES.filter(isOpenProcedure)).toEqual(['Proposed', 'Accepted', 'Scheduled', 'InProgress'])
  })
})

describe('toothUnlinkRefusal', () => {
  it.each([
    ['Proposed', 'Active', 0, null],
    ['Accepted', 'Draft', 0, null],
    ['Scheduled', 'Active', 0, null],
    ['InProgress', 'Active', 0, 'PROC_TOOTH_WORK_STARTED'],
    ['Scheduled', 'Active', 1, 'PROC_TOOTH_WORK_STARTED'],
    ['Completed', 'Active', 1, 'PROC_TOOTH_PROCEDURE_CLOSED'],
    ['Accepted', 'Cancelled', 0, 'PROC_TOOTH_PLAN_CLOSED'],
  ] as const)('%s procedure on a %s plan, %i sessions done → %s', (procedure, plan, done, expected) => {
    expect(toothUnlinkRefusal(procedure, plan, done)).toBe(expected)
  })
})
