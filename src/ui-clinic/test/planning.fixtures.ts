/** A few services of each kind the clinic has, and a condition to choose them for. */

import type { ChartFinding } from '../src/features/clinical/api'
import type { Service } from '../src/features/planning/suggest'

export const service = (id: string, over: Partial<Service> = {}): Service => ({
  id, code: id, name: id, nameVi: null, group: 'Filling', toothScope: 'SingleTooth', pricingBasis: 'PerTooth', isSpecial: false, unitPriceVnd: null, resultingConditionType: null,
  usualWork: null, cavityClass: null, meantFor: null, ...over,
})
const filling = (id: string, cavityClass: string | null, over: Partial<Service> = {}) => service(id, { usualWork: 'Filling', cavityClass, resultingConditionType: 'FilledHere', ...over })
const pull = (id: string, meantFor: string | null) => service(id, { usualWork: 'Extraction', meantFor, resultingConditionType: 'Extracted' })
export const scaling = service('scaling', { usualWork: 'Scaling', toothScope: 'FullMouth' })
export const partScaling = service('part', { usualWork: 'Scaling', toothScope: 'Area' })
export const crown = service('crown', { resultingConditionType: 'PorcelainCrown' })
export const bridge = service('bridge', { toothScope: 'Bridge', resultingConditionType: 'Bridge' })
export const film = service('film')
export const pieces = service('pieces', { toothScope: 'Quantity', pricingBasis: 'PerUnit' })
export const services = [
  ...['I', 'II', 'III', 'IV', 'V'].map((c) => filling(c, c)), filling('milk', null, { meantFor: 'Milk' }), filling('any', null), service('neck', { usualWork: 'Cervical' }),
  pull('pull', null), pull('pullMilk', 'Milk'), pull('upper8', 'UpperWisdom'), pull('lower8', 'LowerWisdom'), pull('any8', 'Wisdom'), scaling, partScaling, crown, bridge, film, pieces,
]
export const finding = (id: string, toothCode: string, usualWork: string | null = 'Filling', surfaces: string | null = null): ChartFinding => ({
  id, toothCode, surfaces, conditionType: 'x', conditionName: 'x', layer: 'Care', usualWork, status: 'Active', decayLevel: null, grade: null, severity: null, note: null, observedById: '', observedByName: '', observedByRole: 'Doctor', observedAt: '', replacesId: null, lastEntry: null,
})
