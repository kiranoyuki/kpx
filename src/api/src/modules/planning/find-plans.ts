/**
 * The plan list screen: search every plan, count what each tab holds, and send
 * one page. Only that page's plans are priced; the rest are read by name.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { clinicDateOf } from '../../shared/time.js'
import { whoIsHere, type Lane, type PersonHere } from '../visits/who-is-here.js'
import type { PlanStatus } from './domain/plan-chain.js'
import { matchPlan, type PlanService } from './domain/plan-search.js'
import { standing } from './domain/plan-summary.js'
import { vietnameseName } from '../services/domain/names.js'
import { boardOf, type PlanBoardEntry } from './get-plans.js'
import { servicesOfAllPlans, type PlanServiceRow } from './plan-reads.repository.js'
import { allPlans, type PlanRow } from './planning.repository.js'

export const PLANS_PER_PAGE = 10

/** What each tab holds, in the order it lists them. */
const TABS = {
  open: ['Draft', 'PendingApproval', 'Active'],
  Draft: ['Draft', 'PendingApproval'],
  Active: ['Active'],
  Completed: ['Completed'],
  Cancelled: ['Cancelled'],
} satisfies Record<string, PlanStatus[]>

export type PlanTab = keyof typeof TABS
export const PLAN_TABS = Object.keys(TABS) as PlanTab[]

const placeIn = (tab: PlanTab, plan: PlanRow): number => (TABS[tab] as string[]).indexOf(plan.status)

export interface FindPlansInput {
  tab: PlanTab
  /** Part of a patient's name or phone, a plan's name, or a service. Blank finds every plan. */
  search: string
  page: number
  /** Only the plans of patients who are in the clinic now, in the order of "Hôm nay". */
  here: boolean
}

export interface PlanListEntry extends PlanBoardEntry {
  patientPhone: string
  /** The service the search found it by, when that is the only reason. */
  matchedService: PlanService | null
  /** Where the patient is in the clinic now; null when they are not. */
  lane: Lane | null
}

/** A patient who is here and has no open plan, and how many they have in the tabs of ended ones. */
export interface HereWithoutPlan extends PersonHere {
  ended: { Completed: number; Cancelled: number }
}

export interface PlanList {
  plans: PlanListEntry[]
  /** The page sent: the last one when the page asked for no longer exists. */
  page: number
  perPage: number
  /** Plans found in this tab, on every page. */
  total: number
  /** Plans found in each tab. */
  counts: Record<PlanTab, number>
  /** Patients in the clinic now, whatever the tab and the search. */
  inClinic: number
  /** Those the open tab leaves out, when it is asked who is here and nothing is searched for. */
  hereWithoutPlan: HereWithoutPlan[]
}

export function findPlans(tx: Transactor, clock: Clock, { tab, search, page: asked, here }: FindPlansInput): PlanList {
  return tx.read((t) => {
    const queue = whoIsHere(t)
    const placeOf = new Map(queue.map((p, place) => [p.personId, place]))
    const place = (plan: PlanRow): number => placeOf.get(plan.person_id) ?? -1

    const items = new Map<string, PlanServiceRow[]>()
    if (search.trim() !== '') for (const i of servicesOfAllPlans(t)) items.set(i.plan_id, [...(items.get(i.plan_id) ?? []), i])
    const found = allPlans(t).filter((plan) => !here || place(plan) >= 0).flatMap((plan) => {
      const own = items.get(plan.id) ?? []
      const match = matchPlan(search, {
        patientName: plan.patient_name, patientPhone: plan.patient_phone, title: plan.title,
        // Cancelling closes every open item, so there the closed ones are what the plan was for.
        services: (plan.status === 'Cancelled' ? own : standing(own)).map((i) => ({ name: i.service, nameVi: vietnameseName(i.service_description) })),
      })
      return match === null ? [] : [{ plan, service: match.service }]
    })
    const heldBy = (key: PlanTab) => found.filter((f) => placeIn(key, f.plan) >= 0)

    // A stable sort: within a status, the newest stays first. Of who is here, one patient's plans stay together.
    const listed = heldBy(tab).sort((a, b) => (here ? place(a.plan) - place(b.plan) : 0) || placeIn(tab, a.plan) - placeIn(tab, b.plan))
    const page = Math.min(asked, Math.max(1, Math.ceil(listed.length / PLANS_PER_PAGE)))
    const shown = listed.slice((page - 1) * PLANS_PER_PAGE, page * PLANS_PER_PAGE)
    const has = (key: PlanTab, personId: string) => heldBy(key).filter((f) => f.plan.person_id === personId).length
    const hereWithoutPlan = !here || tab !== 'open' || search.trim() !== '' ? [] : queue
      .filter((p) => has('open', p.personId) === 0)
      .map((p) => ({ ...p, ended: { Completed: has('Completed', p.personId), Cancelled: has('Cancelled', p.personId) } }))
    const entryOf = boardOf(t, shown.map((f) => f.plan), clinicDateOf(clock.now()))
    return {
      plans: shown.map(({ plan, service }) => ({ ...entryOf(plan), patientPhone: plan.patient_phone, matchedService: service, lane: queue[place(plan)]?.lane ?? null })),
      page, perPage: PLANS_PER_PAGE, total: listed.length,
      counts: Object.fromEntries(PLAN_TABS.map((key) => [key, heldBy(key).length])) as Record<PlanTab, number>,
      inClinic: queue.length, hereWithoutPlan,
    }
  })
}
