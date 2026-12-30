/**
 * Add a service to the clinic's list ("Thêm dịch vụ"), with a new group for it
 * and its first price when there are any: all in one `write()`.
 *
 * | Rule | Code                       | Field      | Status |
 * |------|----------------------------|------------|--------|
 * | —    | `SERVICE_CODE_TAKEN`       | `code`     | 409 |
 * | —    | `SERVICE_GROUP_NAME_TAKEN` | `newGroup` | 409 |
 * | —    | `REFERENCED_ROW_MISSING`   | `groupId`  | 422 |
 *
 * It can be chosen at once and goes last in its group. Two services may have the
 * same name: the clinic's own list has four. VAT is the 10% every service has
 * (2026-12-17), and patients do not see it on their site.
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Vnd } from '../../shared/money.js'
import { clinicDateOf } from '../../shared/time.js'
import { leftBy, PRICED_BY, type Leaves, type Scope } from './domain/charging.js'
import { newGroup } from './service-groups.js'
import { codeTaken, groups, insertPrice, insertService } from './services.repository.js'

const VAT_RATE = 10

/** One of the two: a group there is, or the name of a new one. */
export type InGroup = { groupId: string; newGroup: null } | { groupId: null; newGroup: string }

export interface AddServiceInput {
  name: string
  code: string
  group: InGroup
  toothScope: Scope
  leaves: Leaves | null
  isSpecial: boolean
  /** What the patient pays from today on, VAT included. */
  unitPriceVnd: Vnd | null
}

export function groupFor(t: Tx, group: InGroup, ids: Ids): string {
  if (group.newGroup !== null) return newGroup(t, group.newGroup, ids, 'newGroup')
  if (!groups(t).some((g) => g.id === group.groupId)) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'groupId')
  return group.groupId
}

export function addService({ input, tx, clock, ids, actingUserId }: {
  input: AddServiceInput
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}): { id: string } {
  const at = clock.now()
  return tx.write((t) => {
    if (codeTaken(t, input.code)) throw conflict('SERVICE_CODE_TAKEN', undefined, 'code')
    const group = groupFor(t, input.group, ids)
    const id = ids.next()
    insertService(t, {
      id, code: input.code, name: input.name, group, toothScope: input.toothScope, pricingBasis: PRICED_BY[input.toothScope], vatRate: VAT_RATE,
      leaves: leftBy(input.toothScope, input.leaves), isSpecial: input.isSpecial, by: actingUserId, at,
    })
    if (input.unitPriceVnd !== null) insertPrice(t, { id: ids.next(), serviceId: id, unitPriceVnd: input.unitPriceVnd, effectiveFrom: clinicDateOf(at), setBy: actingUserId, setAt: at })
    return { id }
  })
}
