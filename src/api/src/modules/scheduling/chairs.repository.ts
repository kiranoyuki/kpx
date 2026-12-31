/** SQL for the clinic's chairs. A removed chair stays as `Retired`, because visits and changes name it. */

import { sql, type Tx } from '@kpx/db'

import { byChairName } from './domain/chair-names.js'
import { BEFORE_CHAIR } from '../visits/send-to-chair.js'
import type { AppointmentRow, ChairRow } from './scheduling.repository.js'

/** Every chair there ever was, in the order of their names. */
export const allChairs = (tx: Tx): ChairRow[] =>
  tx.all<ChairRow>(tx.qb.selectFrom('chair').select(['id', 'code', 'status'])).sort(byChairName)

/** The chairs the clinic has now: what every list and form offers. */
export const chairsInUse = (tx: Tx): ChairRow[] => allChairs(tx).filter((c) => c.status !== 'Retired')

/** An ordinary treatment chair: what one is equipped for is not asked, and nothing uses it yet. */
export function insertChair(tx: Tx, chair: { id: string; name: string }): void {
  const type = tx.get<{ id: string }>(tx.qb.selectFrom('chair_type').select('id').orderBy(sql`name <> 'Standard'`).orderBy('id').limit(1))
  const last = tx.get<{ last: number | null }>(tx.qb.selectFrom('chair').select(({ fn }) => fn.max('display_order').as('last')))
  tx.run(tx.qb.insertInto('chair').values({
    id: chair.id, code: chair.name, chair_type_id: type?.id ?? '', status: 'Available', display_order: (last?.last ?? 0) + 1,
  }))
}

export function updateChair(tx: Tx, id: string, change: { code?: string; status?: 'Available' | 'Retired' }): void {
  tx.run(tx.qb.updateTable('chair').set(change).where('id', '=', id))
}

/** Bookings on this chair from this clinic day on, whose patient has not sat down. */
export function bookingsAhead(tx: Tx, chairId: string, today: string): AppointmentRow[] {
  return tx.all<AppointmentRow>(
    tx.qb.selectFrom('appointment as a').leftJoin('visit as v', 'v.appointment_id', 'a.id')
      .select(['a.id as id', 'a.doctor_id as doctor_id', 'a.chair_id as chair_id', 'a.scheduled_at as scheduled_at'])
      .select(['a.duration_minutes as duration_minutes', 'a.status as status'])
      .where('a.chair_id', '=', chairId)
      .where('a.status', 'in', ['Scheduled', 'Confirmed'])
      .where(sql<boolean>`date(a.scheduled_at) >= ${today}`)
      .where((eb) => eb.or([eb('v.id', 'is', null), eb('v.status', 'in', [...BEFORE_CHAIR])]))
      .orderBy('a.scheduled_at').orderBy('a.id'),
  )
}

/** Those waiting for this chair now wait for any. */
export function freeWaitingVisits(tx: Tx, chairId: string): void {
  tx.run(tx.qb.updateTable('visit').set({ chair_id: null }).where('chair_id', '=', chairId).where('status', 'in', [...BEFORE_CHAIR]))
}
