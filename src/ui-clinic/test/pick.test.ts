import { describe, expect, it } from 'vitest'

import type { ChartFinding } from '../src/features/clinical/api'
import { inArea, linesOf, NOTHING, pickTooth, type Picked } from '../src/features/planning/pick'
import { hints, suggestions, type Service } from '../src/features/planning/suggest'

const service = (id: string, over: Partial<Service> = {}): Service => ({
  id, code: id, name: id, nameVi: null, group: 'Filling', toothScope: 'SingleTooth', pricingBasis: 'PerTooth', isSpecial: false, unitPriceVnd: null, resultingConditionType: null,
  usualWork: null, cavityClass: null, meantFor: null, ...over,
})
const filling = (id: string, cavityClass: string | null, over: Partial<Service> = {}) => service(id, { usualWork: 'Filling', cavityClass, resultingConditionType: 'FilledHere', ...over })
const pull = (id: string, meantFor: string | null) => service(id, { usualWork: 'Extraction', meantFor, resultingConditionType: 'Extracted' })
const scaling = service('scaling', { usualWork: 'Scaling', toothScope: 'FullMouth' })
const partScaling = service('part', { usualWork: 'Scaling', toothScope: 'Area' })
const crown = service('crown', { resultingConditionType: 'PorcelainCrown' })
const bridge = service('bridge', { toothScope: 'Bridge', resultingConditionType: 'Bridge' })
const film = service('film')
const pieces = service('pieces', { toothScope: 'Quantity', pricingBasis: 'PerUnit' })
const services = [
  ...['I', 'II', 'III', 'IV', 'V'].map((c) => filling(c, c)), filling('milk', null, { meantFor: 'Milk' }), filling('any', null), service('neck', { usualWork: 'Cervical' }),
  pull('pull', null), pull('pullMilk', 'Milk'), pull('upper8', 'UpperWisdom'), pull('lower8', 'LowerWisdom'), pull('any8', 'Wisdom'), scaling, partScaling, crown, bridge, film, pieces,
]
const finding = (id: string, toothCode: string, usualWork: string | null = 'Filling', surfaces: string | null = null): ChartFinding => ({
  id, toothCode, surfaces, conditionType: 'x', conditionName: 'x', layer: 'Care', usualWork, status: 'Active', decayLevel: null, grade: null, severity: null, note: null, observedByName: '', observedByRole: 'Doctor', observedAt: '', replacesId: null, lastEntry: null,
})
const pick = (codes: string[], from: Picked = NOTHING, open: ChartFinding[] = []) => codes.reduce((was, code) => pickTooth(was, code, services, open), from)
const lines = (picked: Partial<Picked>, chosen: Service, open: ChartFinding[] = [], gone: string[] = []) => linesOf({ ...NOTHING, ...picked }, chosen, open, new Set(gone))

describe('what is suggested', () => {
  const offered = (toothCode: string, work: string, surfaces: string | null = null) => suggestions(services, finding('f', toothCode, work, surfaces)).map((s) => s.id)

  it('fillings for the cavity the surfaces make, on a back or a front tooth', () => {
    expect([offered('36', 'Filling', 'O'), offered('36', 'Filling', 'MO'), offered('36', 'Filling', 'B')]).toEqual([['I'], ['II'], ['I', 'V']])
    expect([offered('11', 'Filling', 'M'), offered('11', 'Filling', 'MI'), offered('11', 'Filling', 'B')]).toEqual([['III'], ['IV'], ['V']])
    expect([offered('36', 'Filling'), offered('11', 'Filling')]).toEqual([['I', 'II'], ['III', 'IV']])
    expect(offered('75', 'Filling', 'O')).toEqual(['milk', 'any'])
  })

  it('the neck of a tooth: a neck repair, or a filling there', () => {
    expect(offered('13', 'Cervical', 'B')).toEqual(['V', 'neck'])
  })

  it('milk and wisdom teeth are pulled by services of their own', () => {
    expect([offered('36', 'Extraction'), offered('75', 'Extraction'), offered('18', 'Extraction'), offered('48', 'Extraction')]).toEqual([['pull'], ['pullMilk'], ['upper8', 'any8'], ['lower8', 'any8']])
  })

  it('for several teeth, what suits all of them, or else any', () => {
    const open = [finding('a', '36', 'Filling', 'O'), finding('b', '37', 'Filling', 'O'), finding('c', '11', 'Extraction')]
    expect(hints(services, open, ['36', '37', '38']).map((s) => s.id)).toEqual(['I'])
    expect(hints(services, open, ['36', '11']).map((s) => s.id)).toEqual(['I', 'pull'])
    expect(hints(services, open, ['38'])).toEqual([])
  })
})

describe('choosing teeth', () => {
  it('adds teeth up in the order of the mouth, and lets one go when it is chosen again', () => {
    expect(pick(['36', '11', '37']).teeth).toEqual(['11', '36', '37'])
    expect(pick(['36', '37', '36']).teeth).toEqual(['37'])
  })

  it('the service stays while it is for these teeth, and gives way when it is not', () => {
    expect(pick(['37'], { ...NOTHING, teeth: ['36'], serviceId: 'crown' })).toMatchObject({ teeth: ['36', '37'], serviceId: 'crown' })
    expect(pick(['36'], { ...NOTHING, serviceId: 'scaling', group: 'Perio' })).toMatchObject({ teeth: ['36'], serviceId: null, group: 'Perio' })
    expect(pick(['36'], { ...NOTHING, teeth: ['75'], serviceId: 'pullMilk' }).serviceId).toBeNull()
  })

  it('what is suggested for the teeth comes up', () => {
    expect(pick(['36'], { ...NOTHING, group: 'Crown' }, [finding('f', '36')]).group).toBeNull()
  })
})

describe('the items to add', () => {
  it('one for each tooth, naming the condition it is for', () => {
    const open = [finding('f', '36', 'Filling', 'O'), finding('t', '36', 'Scaling'), finding('g', '37')]
    expect(lines({ teeth: ['36', '37'] }, services[0] as Service, open)).toEqual([{ teeth: [{ toothCode: '36', addressesConditionId: 'f' }] }, { teeth: [{ toothCode: '37', addressesConditionId: 'g' }] }])
  })

  it('work that changes the tooth is for the only condition there; with two it names neither, and a film none', () => {
    const [one, two] = [finding('f', '36'), finding('t', '36', 'Scaling')]
    expect(lines({ teeth: ['36'] }, crown, [one])).toEqual([{ teeth: [{ toothCode: '36', addressesConditionId: 'f' }] }])
    expect(lines({ teeth: ['36'] }, crown, [one, two])).toEqual([{ teeth: [{ toothCode: '36' }] }])
    expect(lines({ teeth: ['36'] }, film, [one])).toEqual([{ teeth: [{ toothCode: '36' }] }])
  })

  it('a bridge is one item: a tooth that is gone is the pontic, unless it is said otherwise', () => {
    expect(lines({ teeth: ['24', '25', '26'], roles: { 26: 'Pontic' } }, bridge, [], ['25'])).toEqual([{ teeth: [{ toothCode: '24', role: 'Abutment' }, { toothCode: '25', role: 'Pontic' }, { toothCode: '26', role: 'Pontic' }] }])
    expect(lines({}, bridge)).toEqual([])
  })

  it('a scaling is one item for every tooth it takes the tartar from, each named once', () => {
    const open = [finding('a', '16', 'Scaling'), finding('b', '16', 'Scaling'), finding('c', '45', 'Scaling'), finding('d', '45')]
    expect(lines({}, scaling, open)).toEqual([{ teeth: [{ toothCode: '16', addressesConditionId: 'a' }, { toothCode: '45', addressesConditionId: 'c' }] }])
    expect(lines({ areas: ['Lower', 'Sextant1'] }, partScaling, open)).toEqual([{ area: 'Lower', teeth: [{ toothCode: '45', addressesConditionId: 'c' }] }, { area: 'Sextant1', teeth: [{ toothCode: '16', addressesConditionId: 'a' }] }])
    expect(lines({}, partScaling, open)).toEqual([])
    expect(lines({}, pieces, open)).toEqual([{ teeth: [] }])
  })

  it('knows the sextant of every tooth, milk teeth too', () => {
    const at = (code: string) => ['1', '2', '3', '4', '5', '6'].find((n) => inArea(code, `Sextant${n}`))
    expect(['18', '14', '13', '23', '24', '38', '34', '33', '43', '44', '48'].map(at)).toEqual(['1', '1', '2', '2', '3', '4', '4', '5', '5', '6', '6'])
    expect(['55', '53', '65', '75', '73', '85'].map(at)).toEqual(['1', '2', '3', '4', '5', '6'])
  })
})
