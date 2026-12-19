/**
 * Who may answer a handover ticket (slice S8, rules 100–101). Pure, like
 * `chair-entry.ts`: the caller reads the ticket and the acting user's role.
 *
 * | Rule | Code                      | Refused when |
 * |------|---------------------------|--------------|
 * | 100  | `HANDOVER_ROLE_MISMATCH`  | the ticket went to a role the acting user does not hold |
 * | —    | `HANDOVER_NOT_ADDRESSEE`  | the ticket went to a named person, and this is someone else |
 * | —    | `HANDOVER_SELF_ACCEPT`    | the sender is answering their own ticket |
 * | 101  | `HANDOVER_DECLINED_FINAL` | the ticket was declined; it is never re-opened — raise a new one |
 * | —    | `HANDOVER_NOT_PENDING`    | the ticket was already accepted or cancelled |
 */

export type HandoverRefusal =
  | 'HANDOVER_ROLE_MISMATCH'
  | 'HANDOVER_NOT_ADDRESSEE'
  | 'HANDOVER_SELF_ACCEPT'
  | 'HANDOVER_DECLINED_FINAL'
  | 'HANDOVER_NOT_PENDING'

export interface HandoverTicket {
  fromUserId: string
  toUserId: string | null
  toRole: string | null
  status: string
}

export function handoverAnswerRefusal(
  ticket: HandoverTicket,
  actor: { id: string; role: string },
): HandoverRefusal | null {
  if (ticket.toRole !== null && ticket.toRole !== actor.role) return 'HANDOVER_ROLE_MISMATCH'
  if (ticket.toUserId !== null && ticket.toUserId !== actor.id) return 'HANDOVER_NOT_ADDRESSEE'
  if (ticket.fromUserId === actor.id) return 'HANDOVER_SELF_ACCEPT'
  if (ticket.status === 'Declined') return 'HANDOVER_DECLINED_FINAL'
  if (ticket.status !== 'Pending') return 'HANDOVER_NOT_PENDING'
  return null
}
