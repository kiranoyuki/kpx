/**
 * May this visit go into the chair? (slice S8, rules 92–94). A pure rule over
 * facts the caller has already read, so every branch is testable with no
 * database (`conventions.md` §2).
 *
 * | Rule | Code                          | Refused when |
 * |------|-------------------------------|--------------|
 * | 92   | `VISIT_CHAIR_NOT_READY`       | a booked visit's chair check is not Ready (or was never made) |
 * | 93   | `VISIT_TO_CHAIR_NOT_ACCEPTED` | nobody has accepted the reception → chair handover |
 * | 94   | `VISIT_NEW_ISSUE_NOT_ASSESSED`| a new issue was reported and no doctor has assessed it yet |
 *
 * A walk-in has no appointment, so no chair check: rule 92 is about the
 * booked chair the assistant prepared. A new issue counts as assessed once an
 * assessment was requested and every `NewIssueAssessment` wait on the visit is
 * resolved — the resolution note is the doctor's assessment. Refusals come in
 * rule order: the first that applies is the answer.
 */

export type ChairEntryRefusal = 'VISIT_CHAIR_NOT_READY' | 'VISIT_TO_CHAIR_NOT_ACCEPTED' | 'VISIT_NEW_ISSUE_NOT_ASSESSED'

export interface ChairEntryFacts {
  booked: boolean
  /** The appointment's chair check, or null when none was made. */
  readinessStatus: string | null
  toChairAccepted: boolean
  newIssueReported: boolean
  assessmentRequested: boolean
  openAssessmentWaits: number
}

export function chairEntryRefusal(facts: ChairEntryFacts): ChairEntryRefusal | null {
  if (facts.booked && facts.readinessStatus !== 'Ready') return 'VISIT_CHAIR_NOT_READY'
  if (!facts.toChairAccepted) return 'VISIT_TO_CHAIR_NOT_ACCEPTED'
  if (facts.newIssueReported && (!facts.assessmentRequested || facts.openAssessmentWaits > 0)) {
    return 'VISIT_NEW_ISSUE_NOT_ASSESSED'
  }
  return null
}
