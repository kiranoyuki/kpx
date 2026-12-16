/**
 * The procedure decision chain — rules 8, 9 and 10, as pure predicates.
 *
 * `procedure_decision` is an append-only log and `treatment_procedure.status`
 * is a cache of its head (rule 7). These are the three checks the removed
 * `trg_decision_chain` made before a row could join the log:
 *
 * - **8** — `from_status` must be where the procedure actually is, so the log
 *   is one coherent chain rather than disconnected claims. Null only for the
 *   very first decision, when the procedure is created.
 * - **9** — time moves forward. Without it "the latest decision" by timestamp
 *   and by insertion order can disagree.
 * - **10** — only clinically meaningful transitions. `Proposed → Completed`
 *   skips consent and is refused.
 *
 * No database, no clock: the caller passes what it read.
 */

export const PROCEDURE_STATUSES = [
  'Proposed',
  'Accepted',
  'Declined',
  'Scheduled',
  'InProgress',
  'Completed',
  'Skipped',
] as const

export type ProcedureStatus = (typeof PROCEDURE_STATUSES)[number]

/**
 * Rule 10's table, ported verbatim from the trigger. `null` is "no decision
 * yet": the only way in is `Proposed`.
 */
const LEGAL: ReadonlyMap<ProcedureStatus | null, readonly ProcedureStatus[]> = new Map<
  ProcedureStatus | null,
  readonly ProcedureStatus[]
>([
  [null, ['Proposed']],
  ['Proposed', ['Accepted', 'Declined', 'Skipped']],
  // A refusal is not final: treatment is routinely re-proposed.
  ['Declined', ['Proposed']],
  ['Accepted', ['Scheduled', 'Skipped']],
  ['Scheduled', ['InProgress', 'Accepted', 'Skipped']],
  ['InProgress', ['Completed', 'Skipped']],
  // Completed and Skipped are terminal.
])

/** Rule 10 — whether `from → to` is a transition the clinic recognises. */
export function isLegalTransition(from: ProcedureStatus | null, to: ProcedureStatus): boolean {
  return LEGAL.get(from)?.includes(to) ?? false
}

/** Where a procedure may go next — for the UI's action buttons, not a rule. */
export function nextStatuses(from: ProcedureStatus | null): readonly ProcedureStatus[] {
  return LEGAL.get(from) ?? []
}

/**
 * `ck_decision_reason_required`, stated where the API can name the field:
 * declining or skipping needs a reason. The CHECK stays as the backstop.
 */
export function needsReason(to: ProcedureStatus): boolean {
  return to === 'Declined' || to === 'Skipped'
}

/**
 * Rule 8 — the head the next decision must start from. A procedure with no
 * decision yet has no head, whatever its status column says.
 */
export function chainHead(
  currentStatus: ProcedureStatus,
  hasDecisions: boolean,
): ProcedureStatus | null {
  return hasDecisions ? currentStatus : null
}

/**
 * Event timestamps arrive in two spellings: the seed's SQLite
 * `YYYY-MM-DD HH:MM:SS` (UTC) and the API's ISO instant
 * `YYYY-MM-DDTHH:MM:SS.sssZ`. Compared as raw strings, `' '` sorts before
 * `'T'`, so a same-day seed row would always read as earlier. Both are put
 * into one canonical spelling first; the comparison is then a string compare.
 */
export function canonicalStamp(stamp: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?Z?$/.exec(stamp)
  if (match === null) throw new RangeError(`${stamp} is not a UTC timestamp`)
  const [, date, time, fraction = ''] = match
  return `${date ?? ''}T${time ?? ''}.${fraction.padEnd(3, '0')}Z`
}

/** Rule 9 — `candidate` is strictly earlier than `previous`. Equal is allowed. */
export function isEarlier(candidate: string, previous: string): boolean {
  return canonicalStamp(candidate) < canonicalStamp(previous)
}
