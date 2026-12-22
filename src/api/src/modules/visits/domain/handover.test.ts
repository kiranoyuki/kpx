/** Rule 101 as a pure function: who answers is a fact on the ticket, not a condition. */

import { describe, expect, it } from 'vitest'

import { handoverAnswerRefusal } from './handover.js'

describe('handoverAnswerRefusal', () => {
  it('a pending ticket may be answered', () => {
    expect(handoverAnswerRefusal({ status: 'Pending' })).toBeNull()
  })

  it('101 — a declined ticket is final; an accepted one is no longer pending', () => {
    expect(handoverAnswerRefusal({ status: 'Declined' })).toBe('HANDOVER_DECLINED_FINAL')
    expect(handoverAnswerRefusal({ status: 'Accepted' })).toBe('HANDOVER_NOT_PENDING')
  })
})
