/** A few services of each kind the clinic has, and a condition to choose them for. */

import type { ChartFinding } from '../src/features/clinical/api'
import type { Service } from '../src/features/planning/services'

export const service = (id: string, over: Partial<Service> = {}): Service => ({
  id, code: id, name: id, nameVi: null, group: 'Filling', toothScope: 'SingleTooth', pricingBasis: 'PerTooth', isSpecial: false, unitPriceVnd: null, resultingConditionType: null,
  meantFor: null, ...over,
})
const pull = (id: string, meantFor: string | null) => service(id, { meantFor, resultingConditionType: 'Extracted' })
export const filling = service('filling', { resultingConditionType: 'FilledHere' })
export const scaling = service('scaling', { toothScope: 'FullMouth' })
export const partScaling = service('part', { toothScope: 'Area' })
export const crown = service('crown', { resultingConditionType: 'PorcelainCrown' })
export const bridge = service('bridge', { toothScope: 'Bridge', resultingConditionType: 'Bridge' })
export const film = service('film')
export const pieces = service('pieces', { toothScope: 'Quantity', pricingBasis: 'PerUnit' })
export const services = [filling, pull('pull', null), pull('pullMilk', 'Milk'), pull('upper8', 'UpperWisdom'), pull('lower8', 'LowerWisdom'), pull('any8', 'Wisdom'), scaling, partScaling, crown, bridge, film, pieces]
export const finding = (id: string, toothCode: string, over: Partial<ChartFinding> = {}): ChartFinding => ({
  id, toothCode, surfaces: null, conditionType: 'x', conditionName: 'x', layer: 'Care', status: 'Active', decayLevel: null, grade: null, severity: null, note: null, observedById: '', observedByName: '', observedByRole: 'Doctor', observedAt: '', replacesId: null, lastEntry: null, ...over,
})
