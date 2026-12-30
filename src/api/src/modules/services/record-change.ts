/**
 * Every change of a service or a group goes through here, inside the command's
 * `write()`: what differs is written, and `service_change` keeps what it was, who
 * changed it and when. Nothing different writes nothing.
 */

import type { Tx } from '@kpx/db'

import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { insertServiceChange, updateGroup, updateService, type GroupColumns, type ServiceColumns } from './services.repository.js'

type Field = 'Name' | 'Code' | 'Group' | 'ToothScope' | 'Leaves' | 'Special' | 'Active'

export interface Change<Columns> {
  field: Field
  was: string | null
  now: string | null
  /** The columns that say so. */
  set: Columns
}

export interface By {
  ids: Ids
  at: Instant
  userId: string
}

function record(t: Tx, of: { serviceId: string } | { groupId: string }, changes: ReadonlyArray<Change<unknown>>, by: By): void {
  for (const { field, was, now } of changes) insertServiceChange(t, { id: by.ids.next(), ...of, field, was, now, by: by.userId, at: by.at })
}

export function changeServiceRow(t: Tx, serviceId: string, changes: ReadonlyArray<Change<ServiceColumns>>, by: By): void {
  const real = changes.filter((c) => c.was !== c.now)
  if (real.length === 0) return
  updateService(t, serviceId, Object.assign({}, ...real.map((c) => c.set)) as ServiceColumns)
  record(t, { serviceId }, real, by)
}

export function changeGroupRow(t: Tx, groupId: string, changes: ReadonlyArray<Change<GroupColumns>>, by: By): void {
  const real = changes.filter((c) => c.was !== c.now)
  if (real.length === 0) return
  updateGroup(t, groupId, Object.assign({}, ...real.map((c) => c.set)) as GroupColumns)
  record(t, { groupId }, real, by)
}

export const activeTo = (was: number, now: 0 | 1): Change<{ is_active: number }> => ({ field: 'Active', was: String(was), now: String(now), set: { is_active: now } })
