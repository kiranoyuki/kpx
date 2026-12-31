/**
 * "Thêm ghế", and another name for a chair the clinic has. Adding the name of a
 * removed chair brings that one back. Giving its name to another chair leaves
 * the removed one as "… (đã xoá)", so what happened there still names it.
 *
 * | Rule | Code               | Field  | Status |
 * |------|--------------------|--------|--------|
 * | —    | `CHAIR_NAME_TAKEN` | `name` | 409    |
 */

import type { Transactor, Tx } from '@kpx/db'

import { conflict, notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { allChairs, insertChair, updateChair } from './chairs.repository.js'
import { nameAfterRemoval, sameChairName } from './domain/chair-names.js'
import type { ChairRow } from './scheduling.repository.js'

/** The removed chair that has this name, if there is one. One in use refuses it. */
function removedWithName(t: Tx, name: string, self?: string): ChairRow | undefined {
  const same = allChairs(t).filter((c) => c.id !== self && sameChairName(c.code, name))
  if (same.some((c) => c.status !== 'Retired')) throw conflict('CHAIR_NAME_TAKEN', undefined, 'name')
  return same[0]
}

export function addChair({ name, tx, ids }: { name: string; tx: Transactor; ids: Ids }): { id: string } {
  return tx.write((t) => {
    const removed = removedWithName(t, name)
    if (removed !== undefined) {
      updateChair(t, removed.id, { code: name, status: 'Available' })
      return { id: removed.id }
    }
    const id = ids.next()
    insertChair(t, { id, name })
    return { id }
  })
}

export function renameChair({ id, name, tx }: { id: string; name: string; tx: Transactor }): { id: string } {
  return tx.write((t) => {
    if (!allChairs(t).some((c) => c.id === id && c.status !== 'Retired')) throw notFound('NOT_FOUND')
    const removed = removedWithName(t, name, id)
    if (removed !== undefined) updateChair(t, removed.id, { code: nameAfterRemoval(removed.code, allChairs(t).map((c) => c.code)) })
    updateChair(t, id, { code: name })
    return { id }
  })
}
