/**
 * Take a service out of use and put it back ("Ngừng dùng", "Dùng lại"), or take
 * one added by mistake off the list ("Xoá dịch vụ").
 *
 * | Rule | Code                    | Status |
 * |------|-------------------------|--------|
 * | —    | `SERVICE_NOT_REMOVABLE` | 409 — it came with the clinic's own list, or a patient has it: stop it instead |
 *
 * A stopped service cannot be chosen any more. Patients who have it keep it: it
 * is done and invoiced as before, and its price can still be changed. Removing
 * erases nothing either. The service leaves its group and gives up its number,
 * so both can be used again; its prices and changes stay as they were written.
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { activeTo, changeServiceRow, type Change } from './record-change.js'
import { hadByPatient, listedService, type ServiceColumns, type ServiceRow } from './services.repository.js'

interface StopServiceDeps {
  serviceId: string
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}

function change({ serviceId, tx, clock, ids, actingUserId }: StopServiceDeps, to: (t: Tx, row: ServiceRow) => Array<Change<ServiceColumns>>): { id: string } {
  return tx.write((t) => {
    const row = listedService(t, serviceId)
    if (row === undefined) throw notFound('NOT_FOUND')
    changeServiceRow(t, serviceId, to(t, row), { ids, at: clock.now(), userId: actingUserId })
    return { id: serviceId }
  })
}

export const stopService = (deps: StopServiceDeps): { id: string } => change(deps, (_, row) => [activeTo(row.is_active, 0)])

export const resumeService = (deps: StopServiceDeps): { id: string } => change(deps, (_, row) => [activeTo(row.is_active, 1)])

export const removeService = (deps: StopServiceDeps): { id: string } =>
  change(deps, (t, row) => {
    if (row.added_at === null || hadByPatient(t, row.id)) throw conflict('SERVICE_NOT_REMOVABLE')
    return [
      activeTo(row.is_active, 0),
      { field: 'Group', was: row.service_group, now: null, set: { service_group: null } },
      { field: 'Code', was: row.code, now: null, set: { code: null } },
    ]
  })
