/**
 * What finished work changes on a tooth (`entities.md`, ToothCondition): the
 * service leaves its resulting condition behind, and the findings it treated
 * are resolved. Pure functions; `chart-finished-work.ts` does the writing.
 */

import type { ConditionType, Layer } from './conditions.js'

export interface CurrentFinding {
  id: string
  toothCode: string
  surfaces: string | null
  conditionType: string
  layer: Layer
  status: string
}

export interface FinishedTooth {
  /** `service_category.resulting_condition_type`; null for a service that leaves nothing on the tooth. */
  result: Pick<ConditionType, 'code' | 'layer'> | null
  /** Findings this work was for that are over now. */
  over: ReadonlySet<string>
  /** Findings that are not: the doctor says so, or other work is still to be done for them. */
  staying: ReadonlySet<string>
  /** Active and watched findings on this tooth. */
  current: readonly CurrentFinding[]
}

/** A bridge leaves a different thing on each of its teeth: the ones that carry it, and the ones it stands in for. */
export const leftOn = (result: string | null, role: string | null): string | null =>
  result !== 'Bridge' ? result : role === 'Abutment' ? 'BridgeAbutment' : role === 'Pontic' ? 'BridgePontic' : result

/**
 * Pulling the tooth ends everything on it. Otherwise it is the findings that the
 * doctor chose the work for and that are over now, and no other: KPX does not
 * guess what a service is good for. A tooth that is gone no longer is once a
 * bridge or an implant stands there. What is already in the mouth is not a
 * problem to treat, so a filling stays when a crown is made over it.
 */
export function treatedBy({ result, over, staying, current }: FinishedTooth): CurrentFinding[] {
  if (result?.layer === 'Gone') return current.filter((f) => f.conditionType !== result.code)
  return current.filter((f) => (over.has(f.id) && f.layer !== 'Fixed') || (f.layer === 'Gone' && result?.layer === 'Fixed' && !staying.has(f.id)))
}
