/** Rules 100–101 and the addressee checks as a pure function. */

import { describe, expect, it } from 'vitest'

import { handoverAnswerRefusal, type HandoverTicket } from './handover.js'

const TO_ASSISTANTS: HandoverTicket = { fromUserId: 'u-rec01', toUserId: null, toRole: 'Assistant', status: 'Pending' }
const NAM = { id: 'u-ast01', role: 'Assistant' }

describe('handoverAnswerRefusal', () => {
  it('any assistant may answer a ticket sent to the assistants', () => {
    expect(handoverAnswerRefusal(TO_ASSISTANTS, NAM)).toBeNull()
  })

  it('100 — a doctor cannot answer a ticket sent to the assistants', () => {
    expect(handoverAnswerRefusal(TO_ASSISTANTS, { id: 'u-doc01', role: 'Doctor' })).toBe('HANDOVER_ROLE_MISMATCH')
  })

  it('a ticket to a named person is theirs alone', () => {
    const named = { ...TO_ASSISTANTS, toUserId: 'u-ast01', toRole: null }
    expect(handoverAnswerRefusal(named, NAM)).toBeNull()
    expect(handoverAnswerRefusal(named, { id: 'u-ast02', role: 'Assistant' })).toBe('HANDOVER_NOT_ADDRESSEE')
  })

  it('the sender cannot accept their own ticket', () => {
    const own = { ...TO_ASSISTANTS, fromUserId: 'u-ast01' }
    expect(handoverAnswerRefusal(own, NAM)).toBe('HANDOVER_SELF_ACCEPT')
  })

  it('101 — a declined ticket is final; an accepted one is no longer pending', () => {
    expect(handoverAnswerRefusal({ ...TO_ASSISTANTS, status: 'Declined' }, NAM)).toBe('HANDOVER_DECLINED_FINAL')
    expect(handoverAnswerRefusal({ ...TO_ASSISTANTS, status: 'Accepted' }, NAM)).toBe('HANDOVER_NOT_PENDING')
  })
})
