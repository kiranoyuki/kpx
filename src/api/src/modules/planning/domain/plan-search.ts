/** What a search on the plan list finds: the patient's name or phone, the plan's name, or a service in it. */

import { phoneHas } from '../../../shared/phone.js'

export interface PlanService {
  name: string
  nameVi: string | null
}

export interface SearchablePlan {
  patientName: string
  patientPhone: string
  title: string
  services: readonly PlanService[]
}

/** Lower case, no diacritics: "boc rang su" finds "Bọc răng sứ". */
const plain = (text: string): string =>
  text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ').trim()

/**
 * Null when the plan is not what was typed. `service` is set only when a
 * service is why it was found, because nothing else on the row would say so.
 */
export function matchPlan(typed: string, plan: SearchablePlan): { service: PlanService | null } | null {
  const wanted = plain(typed)
  const has = (text: string | null): boolean => text !== null && plain(text).includes(wanted)
  if (wanted === '' || has(plan.patientName) || has(plan.title) || phoneHas(plan.patientPhone, typed)) return { service: null }
  const service = plan.services.find((s) => has(s.name) || has(s.nameVi))
  return service === undefined ? null : { service }
}
