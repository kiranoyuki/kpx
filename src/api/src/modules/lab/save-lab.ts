/**
 * A labo on the clinic's list: a new one, or another name or phone for one it
 * has. There is nothing to delete: orders name it.
 *
 * | Rule | Code             | Field  | Status |
 * |------|------------------|--------|--------|
 * | —    | `LAB_NAME_TAKEN` | `name` | 409    |
 */

import { notFound } from '../../shared/errors/AppError.js'
import { labs, updateLab } from './lab.repository.js'
import { addNewLab, refuseTakenName } from './new-lab.js'
import type { LabDeps } from './send-work.js'

export function addLab({ input, tx, clock, ids, recordedBy }: LabDeps & { input: { name: string; phone: string | null } }): { id: string } {
  return tx.write((t) => ({ id: addNewLab(t, input, 'name', { id: ids.next(), by: recordedBy, at: clock.now() }) }))
}

export function changeLab({ input, tx }: Pick<LabDeps, 'tx'> & { input: { id: string; name: string; phone: string | null } }): { id: string } {
  return tx.write((t) => {
    if (!labs(t).some((l) => l.id === input.id)) throw notFound('NOT_FOUND')
    refuseTakenName(t, input.name, 'name', input.id)
    updateLab(t, input)
    return { id: input.id }
  })
}
