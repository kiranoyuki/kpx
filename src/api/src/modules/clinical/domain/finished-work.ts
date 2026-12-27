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
  /** The finding this work was planned against, if one was named. */
  addressesConditionId: string | null
  /** Active and watched findings on this tooth. */
  current: readonly CurrentFinding[]
  /** Findings that other work, not finished yet, is still going to treat. */
  stillNeeded: ReadonlySet<string>
}

/** A bridge leaves a different thing on each of its teeth: the ones that carry it, and the ones it stands in for. */
export const leftOn = (result: string | null, role: string | null): string | null =>
  result !== 'Bridge' ? result : role === 'Abutment' ? 'BridgeAbutment' : role === 'Pontic' ? 'BridgePontic' : result

/**
 * Pulling the tooth ends everything on it. Otherwise it is the finding the
 * work names, and with none named the open problems on the tooth. A finding
 * that also needs other work waits for it: caries under a root canal and a
 * crown is treated when both are done.
 */
export function treatedBy({ result, addressesConditionId, current, stillNeeded }: FinishedTooth): CurrentFinding[] {
  if (result?.layer === 'Gone') return current.filter((f) => f.conditionType !== result.code)
  const waiting = current.filter((f) => !stillNeeded.has(f.id))
  if (addressesConditionId !== null) return waiting.filter((f) => f.id === addressesConditionId)
  if (result === null) return []
  return waiting.filter((f) => f.status === 'Active' && (f.layer === 'Care' || f.layer === 'Gone'))
}
