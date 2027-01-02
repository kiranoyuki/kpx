/**
 * "Xoá labo": it is no longer offered, and its price list goes with it. Its old
 * orders go on naming it, so the row stays, out of sight, and it can be brought
 * back. It takes no more work while it is off the list, not even its own again.
 *
 * | Rule | Code                | Field   | Status |
 * |------|---------------------|---------|--------|
 * | —    | `LAB_HAS_OPEN_WORK` |         | 409 — at the labo, or back and not fitted |
 * | —    | `LAB_NAME_TAKEN`    | `name`  | 409 — on bringing it back: a new one has its name |
 * | —    | `LAB_REMOVED`       | `labId` | 409 — work sent to one that is off the list |
 */

import type { Tx } from '@kpx/db'

import { conflict, notFound } from '../../shared/errors/AppError.js'
import { everyLab, openByLab, setLabRemoved, type KnownLab } from './lab.repository.js'
import { refuseTakenName } from './new-lab.js'
import type { LabDeps } from './send-work.js'

function labIn(t: Tx, id: string, onList: boolean): KnownLab {
  const lab = everyLab(t).find((l) => l.id === id && (l.removed_at === null) === onList)
  if (lab === undefined) throw notFound('NOT_FOUND')
  return lab
}

export function removeLab({ labId, tx, clock }: Pick<LabDeps, 'tx' | 'clock'> & { labId: string }): { id: string } {
  return tx.write((t) => {
    labIn(t, labId, true)
    if (openByLab(t).has(labId)) throw conflict('LAB_HAS_OPEN_WORK')
    setLabRemoved(t, labId, clock.now())
    return { id: labId }
  })
}

export function restoreLab({ labId, tx }: Pick<LabDeps, 'tx'> & { labId: string }): { id: string } {
  return tx.write((t) => {
    refuseTakenName(t, labIn(t, labId, false).name, 'name')
    setLabRemoved(t, labId, null)
    return { id: labId }
  })
}

/** Before work goes to a labo. One there has never been is the database's to refuse. */
export function refuseRemoved(t: Tx, labId: string, field?: string): void {
  if (everyLab(t).some((l) => l.id === labId && l.removed_at !== null)) throw conflict('LAB_REMOVED', undefined, field)
}
