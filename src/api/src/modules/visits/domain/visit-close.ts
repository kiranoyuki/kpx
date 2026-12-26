/**
 * When may the desk let the patient go (slice S11, TT07: "Khi đã dặn dò, số dư
 * bằng 0 và không còn việc trực tiếp, cho khách về từ ghế"). Pure: the caller
 * reads the facts for one visit.
 *
 * | Rule | Code                    | Refused when |
 * |------|-------------------------|--------------|
 * | —    | `VISIT_NOT_OPEN`        | the visit is already closed |
 * | —    | `VISIT_NOT_AT_CHECKOUT` | the patient has not left the chair yet |
 * | 95   | `VISIT_CLOSE_BLOCKED`   | a wait is still open, a handover still waits for an answer, or the desk has not accepted the chair's handover |
 * | 96   | `VISIT_CLOSE_BALANCE`   | money is still owed on the visit and nobody owns collecting it (an open payment follow-up task) |
 * | —    | `VISIT_WORK_NOT_INVOICED` | work finished on this visit is on no invoice, and nobody owns collecting it either |
 *
 * `closeBlockers` lists every reason that applies, in this order, so the
 * checkout screen can show them all before the button is pressed; the close
 * command refuses with the first.
 */

export type CloseRefusal = 'VISIT_NOT_OPEN' | 'VISIT_NOT_AT_CHECKOUT' | 'VISIT_CLOSE_BLOCKED' | 'VISIT_CLOSE_BALANCE' | 'VISIT_WORK_NOT_INVOICED'

export interface CloseFacts {
  status: string
  openWaits: number
  pendingHandovers: number
  deskHandoverAccepted: boolean
  balanceVnd: number
  /** Work finished on this visit is on no invoice, so `balanceVnd` does not know of it. */
  workNotInvoiced: boolean
  /** An Open or InProgress PaymentFollowUp / UnconfirmedTransfer task on this visit. */
  paymentFollowUpOpen: boolean
}

/** The follow-up kinds that count as "someone owns the money still owed" (rule 96). */
export const PAYMENT_TASK_TYPES = ['PaymentFollowUp', 'UnconfirmedTransfer'] as const

const CLOSED: ReadonlySet<string> = new Set(['Closed', 'LeftWithoutBeingSeen'])

export function closeBlockers(f: CloseFacts): CloseRefusal[] {
  if (CLOSED.has(f.status)) return ['VISIT_NOT_OPEN']
  const out: CloseRefusal[] = []
  if (f.status !== 'Checkout') out.push('VISIT_NOT_AT_CHECKOUT')
  if (f.openWaits > 0 || f.pendingHandovers > 0 || !f.deskHandoverAccepted) out.push('VISIT_CLOSE_BLOCKED')
  if (f.balanceVnd > 0 && !f.paymentFollowUpOpen) out.push('VISIT_CLOSE_BALANCE')
  if (f.workNotInvoiced && !f.paymentFollowUpOpen) out.push('VISIT_WORK_NOT_INVOICED')
  return out
}

export function closeRefusal(f: CloseFacts): CloseRefusal | null {
  return closeBlockers(f)[0] ?? null
}
