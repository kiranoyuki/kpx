/**
 * Rules 92–94 as a pure function: every branch, no database. Rule 93 is
 * proven here because the API's only road into the chair is accepting the
 * ToChair ticket, which satisfies it on the way in.
 */

import { describe, expect, it } from 'vitest'

import { chairEntryRefusal, type ChairEntryFacts } from './chair-entry.js'

const CLEAR: ChairEntryFacts = {
  booked: true, readinessStatus: 'Ready', toChairAccepted: true,
  newIssueReported: false, assessmentRequested: false, openAssessmentWaits: 0,
}

const refusal = (facts: Partial<ChairEntryFacts>) => chairEntryRefusal({ ...CLEAR, ...facts })

describe('chairEntryRefusal', () => {
  it('a ready chair, an accepted handover and no new issue: in they go', () => {
    expect(refusal({})).toBeNull()
  })

  it.each([['Preparing'], ['Blocked'], [null]])('92 — a booked chair that is %s is not ready', (status) => {
    expect(refusal({ readinessStatus: status })).toBe('VISIT_CHAIR_NOT_READY')
  })

  it('92 does not apply to a walk-in: there is no booked chair to check', () => {
    expect(refusal({ booked: false, readinessStatus: null })).toBeNull()
  })

  it('93 — without an accepted handover nobody has taken the patient', () => {
    expect(refusal({ toChairAccepted: false })).toBe('VISIT_TO_CHAIR_NOT_ACCEPTED')
  })

  it('94 — a new issue with an open assessment, or none requested, is not assessed', () => {
    expect(refusal({ newIssueReported: true, assessmentRequested: true, openAssessmentWaits: 1 })).toBe('VISIT_NEW_ISSUE_NOT_ASSESSED')
    expect(refusal({ newIssueReported: true, assessmentRequested: false })).toBe('VISIT_NEW_ISSUE_NOT_ASSESSED')
  })

  it('94 — once every assessment wait is resolved, the new issue no longer blocks', () => {
    expect(refusal({ newIssueReported: true, assessmentRequested: true, openAssessmentWaits: 0 })).toBeNull()
  })

  it('answers in rule order: 92 before 93 before 94', () => {
    const all = { readinessStatus: 'Blocked', toChairAccepted: false, newIssueReported: true, openAssessmentWaits: 1 }
    expect(refusal(all)).toBe('VISIT_CHAIR_NOT_READY')
    expect(refusal({ ...all, readinessStatus: 'Ready' })).toBe('VISIT_TO_CHAIR_NOT_ACCEPTED')
  })
})
