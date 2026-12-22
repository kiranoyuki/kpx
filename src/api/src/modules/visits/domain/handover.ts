/**
 * Whether a handover ticket may still be answered (slice S8, rule 101). Pure.
 *
 * | Rule | Code                      | Refused when |
 * |------|---------------------------|--------------|
 * | 101  | `HANDOVER_DECLINED_FINAL` | the ticket was declined; it is never re-opened — raise a new one |
 * | —    | `HANDOVER_NOT_PENDING`    | the ticket was already accepted or cancelled |
 *
 * Who answers is a fact on the ticket, not a condition: the manager types both
 * sides of a handover, so rule 100 (the ticket's role) no longer refuses
 * anyone (`decisions.md`, 2026-12-22).
 */

export type HandoverRefusal = 'HANDOVER_DECLINED_FINAL' | 'HANDOVER_NOT_PENDING'

export function handoverAnswerRefusal(ticket: { status: string }): HandoverRefusal | null {
  if (ticket.status === 'Declined') return 'HANDOVER_DECLINED_FINAL'
  if (ticket.status !== 'Pending') return 'HANDOVER_NOT_PENDING'
  return null
}
