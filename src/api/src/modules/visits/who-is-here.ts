/**
 * Who is in the clinic now, for the lists that filter by it (Dịch vụ điều trị,
 * Bệnh nhân). The people and the columns are those of "Hôm nay": a visit is
 * here until it is finished, also one from an earlier day nobody closed.
 */

import type { Tx } from '@kpx/db'

import { openVisitPeople } from './visits.repository.js'

/** The columns of "Hôm nay", in the order a patient goes through them. */
const LANES = ['Waiting', 'InChair', 'Checkout'] as const
export type Lane = (typeof LANES)[number]

/** Before the chair every state is waiting. */
export const laneOf = (status: string): Lane => LANES.find((lane) => lane === status) ?? 'Waiting'

export interface PersonHere {
  personId: string
  fullName: string
  phone: string
  lane: Lane
}

/** By column, and in each column first come first. Nobody is in it twice (`uq_visit_open_person`). */
export function whoIsHere(tx: Tx): PersonHere[] {
  return openVisitPeople(tx)
    .map((v) => ({ personId: v.person_id, fullName: v.full_name, phone: v.phone, lane: laneOf(v.status) }))
    .sort((a, b) => LANES.indexOf(a.lane) - LANES.indexOf(b.lane))
}
