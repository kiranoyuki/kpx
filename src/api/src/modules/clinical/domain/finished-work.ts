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
  /** The findings the doctor chose this work for, if any. */
  addressesConditionIds: readonly string[]
  /** Active and watched findings on this tooth. */
  current: readonly CurrentFinding[]
  /** Findings that other work, not finished yet, is still going to treat. */
  stillNeeded: ReadonlySet<string>
}

/** A bridge leaves a different thing on each of its teeth: the ones that carry it, and the ones it stands in for. */
export const leftOn = (result: string | null, role: string | null): string | null =>
  result !== 'Bridge' ? result : role === 'Abutment' ? 'BridgeAbutment' : role === 'Pontic' ? 'BridgePontic' : result

/**
 * Pulling the tooth ends everything on it. Otherwise it is the findings the
 * doctor chose the work for, and no other: KPX does not guess what a service
 * is good for. Work planned for none treats none. A tooth that is gone no longer
 * is once a bridge or an implant stands there. What is already in the mouth is
 * not a problem to treat, so a filling stays when a crown is made over it. A
 * finding that also needs other work waits for it: caries under a root canal and
 * a crown is treated when both are done.
 */
export function treatedBy({ result, addressesConditionIds, current, stillNeeded }: FinishedTooth): CurrentFinding[] {
  if (result?.layer === 'Gone') return current.filter((f) => f.conditionType !== result.code)
  return current.filter((f) => !stillNeeded.has(f.id) && ((addressesConditionIds.includes(f.id) && f.layer !== 'Fixed') || (f.layer === 'Gone' && result?.layer === 'Fixed')))
}
