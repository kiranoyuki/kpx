import { describe, expect, it } from 'vitest'

import { billsOf, paidOf, unfinished } from '../src/features/treatment/pay'
import type { InvoiceSummary, PlanItem, PlanPageData, UnbilledPlan } from '../src/shared/desk/api'

const item = (over: Partial<PlanItem>) => ({ isFree: false, status: 'Accepted', plannedSessions: 1, sessionsDone: 0, priceVnd: 100, ...over }) as PlanItem
const plan = (procedures: PlanItem[], over: Partial<PlanPageData> = {}) => ({ status: 'Active', paymentMode: 'PerSession', procedures, ...over }) as PlanPageData
const invoice = (leftVnd: number, ...lines: Array<[string | null, number]>) => ({ leftVnd, lines: lines.map(([procedureId, amountVnd]) => ({ procedureId, amountVnd, description: '' })) }) as unknown as InvoiceSummary
const unbilled = (...items: Array<[string | null, number | null]>) => ({ items: items.map(([procedureId, amountVnd]) => ({ procedureId, amountVnd })) }) as unknown as UnbilledPlan

describe('what is not finished yet', () => {
  it('counts the sessions that are left, and neither free nor finished work', () => {
    expect(unfinished([plan([item({}), item({ status: 'InProgress', plannedSessions: 3, sessionsDone: 1, priceVnd: 900 }), item({ status: 'Completed' }), item({ isFree: true }), item({ status: 'Proposed', priceVnd: null })])])).toEqual({ n: 3, vnd: 700 })
  })
  it('of a plan paid up front is only what the patient has not agreed to', () => {
    expect(unfinished([plan([item({}), item({ status: 'Proposed' })], { paymentMode: 'Upfront' })])).toEqual({ n: 1, vnd: 100 })
  })
  it('leaves out a plan that is closed', () => {
    expect(unfinished([plan([item({})], { status: 'Cancelled' })])).toEqual({ n: 0, vnd: 0 })
  })
})

describe('what a service has been paid', () => {
  it('says so once all its finished work is on invoices', () => {
    const paid = paidOf([invoice(0, ['a', 100], ['b', 50]), invoice(30, ['b', 50], [null, 10])], [unbilled(['c', 20])])
    expect([...paid]).toEqual([['a', 'Paid'], ['b', 'Owed']])
    expect(paidOf([invoice(0, ['a', 100])], [unbilled(['a', 100])]).size).toBe(0)
  })
  it('nothing of what was credited in full', () => {
    expect(paidOf([invoice(0, ['a', 100], ['a', -100])], []).size).toBe(0)
  })
})

it('a plan is invoiced only when something on it has a price', () => {
  const priced = unbilled(['a', null], ['b', 10])
  expect(billsOf([unbilled(['a', null]), priced])).toEqual([priced])
})
