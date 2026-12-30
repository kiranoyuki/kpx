/**
 * Change a service ("Sửa dịch vụ"): its name, number, group, how it is counted,
 * what it leaves on the chart, and whether choosing it needs a reason.
 *
 * | Rule | Code                       | Field        | Status |
 * |------|----------------------------|--------------|--------|
 * | —    | `SERVICE_CODE_REQUIRED`    | `code`       | 422 — once it has a number it keeps one |
 * | —    | `SERVICE_CODE_TAKEN`       | `code`       | 409 |
 * | —    | `SERVICE_CHARGE_LOCKED`    | `toothScope` | 409 — a patient has it, counted the old way |
 * | —    | `SERVICE_GROUP_NAME_TAKEN` | `newGroup`   | 409 |
 * | —    | `REFERENCED_ROW_MISSING`   | `groupId`    | 422 |
 *
 * A plan shows the name a service has now, so a new name shows there too; an
 * invoice keeps the words it was made with. Prices are not changed here
 * (`set-prices.ts`).
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { groupFor, type AddServiceInput } from './add-service.js'
import { leftBy, PRICED_BY, type Scope } from './domain/charging.js'
import { shownName, withName } from './domain/names.js'
import { changeServiceRow } from './record-change.js'
import { codeTaken, hadByPatient, listedService } from './services.repository.js'

export interface ChangeServiceInput extends Omit<AddServiceInput, 'code' | 'toothScope' | 'unitPriceVnd'> {
  /** Null only on a service that has none, Khám và tư vấn. */
  code: string | null
  /** Null leaves it counted as it is. */
  toothScope: Scope | null
}

export function changeService({ serviceId, input, tx, clock, ids, actingUserId }: {
  serviceId: string
  input: ChangeServiceInput
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}): { id: string } {
  return tx.write((t) => {
    const row = listedService(t, serviceId)
    if (row === undefined) throw notFound('NOT_FOUND')
    if (input.code === null && row.code !== null) throw unprocessable('SERVICE_CODE_REQUIRED', undefined, 'code')
    if (input.code !== null && codeTaken(t, input.code, serviceId)) throw conflict('SERVICE_CODE_TAKEN', undefined, 'code')

    const scope = input.toothScope ?? row.tooth_scope
    const recounted = input.toothScope !== null && input.toothScope !== row.tooth_scope
    if (recounted && hadByPatient(t, serviceId)) throw conflict('SERVICE_CHARGE_LOCKED', undefined, 'toothScope')
    const leaves = leftBy(scope, input.leaves, { scope: row.tooth_scope, leaves: row.resulting_condition_type })
    const group = groupFor(t, input.group, ids)

    changeServiceRow(t, serviceId, [
      { field: 'Name', was: shownName(row), now: input.name, set: withName(row, input.name) },
      { field: 'Code', was: row.code, now: input.code, set: { code: input.code } },
      { field: 'Group', was: row.service_group, now: group, set: { service_group: group } },
      { field: 'ToothScope', was: row.tooth_scope, now: scope, set: recounted && input.toothScope !== null ? { tooth_scope: scope, pricing_basis: PRICED_BY[input.toothScope] } : {} },
      { field: 'Leaves', was: row.resulting_condition_type, now: leaves, set: { resulting_condition_type: leaves } },
      { field: 'Special', was: String(row.is_special), now: input.isSpecial ? '1' : '0', set: { is_special: input.isSpecial ? 1 : 0 } },
    ], { ids, at: clock.now(), userId: actingUserId })
    return { id: serviceId }
  })
}
