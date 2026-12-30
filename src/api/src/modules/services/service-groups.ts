/**
 * The groups services are filed in: add one, give it another name, take an empty
 * one off the list. A new group goes last, and doctors see it once there is a
 * service in it.
 *
 * | Rule | Code                       | Field  | Status |
 * |------|----------------------------|--------|--------|
 * | —    | `SERVICE_GROUP_NAME_TAKEN` | `name` | 409 — however it is typed: "noi nha" is Nội nha |
 * | —    | `SERVICE_GROUP_NOT_EMPTY`  |        | 409 — a stopped service is still in its group |
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { plain } from '../../shared/text.js'
import { activeTo, changeGroupRow } from './record-change.js'
import { groups, insertGroup, servicesIn, type GroupRow } from './services.repository.js'

interface Deps {
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}

function refuseTaken(t: Tx, name: string, field: string, self?: string): void {
  if (groups(t).some((g) => g.id !== self && plain(g.name) === plain(name))) throw conflict('SERVICE_GROUP_NAME_TAKEN', undefined, field)
}

/** In the caller's `write()`: a service can be added together with the group it goes in. */
export function newGroup(t: Tx, name: string, ids: Ids, field: string): string {
  refuseTaken(t, name, field)
  const id = ids.next()
  insertGroup(t, { id, name })
  return id
}

function known(t: Tx, groupId: string): GroupRow {
  const group = groups(t).find((g) => g.id === groupId)
  if (group === undefined) throw notFound('NOT_FOUND')
  return group
}

export function addGroup({ name, tx, ids }: { name: string; tx: Transactor; ids: Ids }): { id: string } {
  return tx.write((t) => ({ id: newGroup(t, name, ids, 'name') }))
}

export function renameGroup({ groupId, name, tx, clock, ids, actingUserId }: Deps & { groupId: string; name: string }): { id: string } {
  return tx.write((t) => {
    const group = known(t, groupId)
    refuseTaken(t, name, 'name', groupId)
    changeGroupRow(t, groupId, [{ field: 'Name', was: group.name, now: name, set: { name } }], { ids, at: clock.now(), userId: actingUserId })
    return { id: groupId }
  })
}

export function removeGroup({ groupId, tx, clock, ids, actingUserId }: Deps & { groupId: string }): { id: string } {
  return tx.write((t) => {
    known(t, groupId)
    if (servicesIn(t, groupId) > 0) throw conflict('SERVICE_GROUP_NOT_EMPTY')
    changeGroupRow(t, groupId, [activeTo(1, 0)], { ids, at: clock.now(), userId: actingUserId })
    return { id: groupId }
  })
}
