/**
 * "Ra quầy": the patient leaves the chair for the desk, in one entry. It is
 * `send-to-desk.ts` with the desk's acceptance recorded in the same `write()`,
 * because the person who sends the ticket is the person who would answer it.
 * The note for the desk stays optional: an empty one records only the move.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import type { Ids } from '../../shared/ids.js'
import { sendToDeskWithin } from './send-to-desk.js'
import { acceptHandoverRow } from './visits.repository.js'

export interface LeaveChairDeps {
  input: { visitId: string; note: string | null; assistantUserId: string | null }
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}

export function leaveChairForDesk({ input, tx, clock, ids, staffId }: LeaveChairDeps): { id: string; status: 'Checkout' } {
  return tx.write((t) => {
    const at = clock.now()
    const sent = sendToDeskWithin(t, {
      input: {
        visitId: input.visitId, toUserId: null, actualWorkNote: input.note?.trim() || '—',
        deferredNote: null, extraWorkNote: null, nextVisitNote: null, followUpNote: null,
      },
      at, ids, staffId: input.assistantUserId ?? staffId,
    })
    acceptHandoverRow(t, sent.id, staffId, at)
    return { id: sent.visitId, status: 'Checkout' }
  })
}
