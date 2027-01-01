import { describe, expect, it } from 'vitest'

import type { ChartFinding } from '../src/features/clinical/api'
import { choicesOf, inArea, linesOf, NOTHING, pickTooth, type Picked } from '../src/features/planning/pick'
import { findServices, fits, type Service } from '../src/features/planning/services'
import { bridge, crown, filling, film, finding, partScaling, pieces, scaling, service, services } from './planning.fixtures'

const pick = (codes: string[], from: Picked = NOTHING) => codes.reduce((was, code) => pickTooth(was, code, services), from)
const lines = (picked: Partial<Picked>, chosen: Service, asked: ChartFinding[] = [], gone: string[] = []) => linesOf({ ...NOTHING, ...picked }, chosen, asked, new Set(gone))

describe('the list of services', () => {
  it('milk and wisdom teeth are pulled by services of their own', () => {
    const pulls = (toothCode: string) => services.filter((s) => s.resultingConditionType === 'Extracted' && s.meantFor !== null && fits(s, toothCode)).map((s) => s.id)
    expect([pulls('36'), pulls('75'), pulls('18'), pulls('48')]).toEqual([[], ['pullMilk'], ['upper8', 'any8'], ['lower8', 'any8']])
  })

  it('is searched by any words of a name or a number, without accents', () => {
    const all = [service('DV00066', { name: 'Composite filling', nameVi: 'Trám răng cửa' }), service('DV00133', { name: 'Full denture', nameVi: 'Hàm giả toàn phần' })]
    const found = (typed: string) => findServices(all, typed).map((s) => s.id)
    expect([found(''), found('cua tram'), found('dv00133'), found('tram 133')]).toEqual([['DV00066', 'DV00133'], ['DV00066'], ['DV00133'], []])
  })
})

describe('choosing teeth', () => {
  it('adds teeth up in the order of the mouth, and lets one go when it is chosen again', () => {
    expect(pick(['36', '11', '37']).teeth).toEqual(['11', '36', '37'])
    expect(pick(['36', '37', '36']).teeth).toEqual(['37'])
  })

  it('the service stays while it is for these teeth, and gives way when it is not; the group on screen stays', () => {
    expect(pick(['37'], { ...NOTHING, teeth: ['36'], serviceId: 'crown' })).toMatchObject({ teeth: ['36', '37'], serviceId: 'crown' })
    expect(pick(['36'], { ...NOTHING, serviceId: 'scaling', group: 'Perio' })).toMatchObject({ teeth: ['36'], serviceId: null, group: 'Perio' })
    expect(pick(['36'], { ...NOTHING, teeth: ['75'], serviceId: 'pullMilk' }).serviceId).toBeNull()
  })
})

describe('the items to add', () => {
  it('one for each tooth, for the condition it was chosen for, whatever the service is', () => {
    const asked = [finding('f', '36', { surfaces: 'O' }), finding('g', '37')]
    const each = [{ teeth: [{ toothCode: '36', addressesConditionIds: ['f'] }] }, { teeth: [{ toothCode: '37', addressesConditionIds: ['g'] }] }]
    for (const chosen of [filling, crown, film]) expect(lines({ teeth: ['36', '37'] }, chosen, asked)).toEqual(each)
  })

  it('of two conditions on a tooth, for both when both are ticked', () => {
    const both = [finding('worn', '11'), finding('loose', '11')]
    expect(lines({ teeth: ['11'] }, crown, both)).toEqual([{ teeth: [{ toothCode: '11', addressesConditionIds: ['worn', 'loose'] }] }])
    expect(lines({}, scaling, both)).toEqual([{ teeth: [{ toothCode: '11', addressesConditionIds: ['worn', 'loose'] }] }])
  })

  it('a tooth chosen with no condition is for none', () => {
    expect(lines({ teeth: ['36'] }, filling)).toEqual([{ teeth: [{ toothCode: '36' }] }])
    expect(lines({ teeth: ['11', '21'] }, crown, [finding('worn', '11')])).toEqual([{ teeth: [{ toothCode: '11', addressesConditionIds: ['worn'] }] }, { teeth: [{ toothCode: '21' }] }])
  })

  it('a bridge is one item: a tooth that is gone is the pontic, unless it is said otherwise', () => {
    expect(lines({ teeth: ['24', '25', '26'], roles: { 26: 'Pontic' } }, bridge, [], ['25'])).toEqual([{ teeth: [{ toothCode: '24', role: 'Abutment' }, { toothCode: '25', role: 'Pontic' }, { toothCode: '26', role: 'Pontic' }] }])
    expect(lines({}, bridge)).toEqual([])
  })

  it('a scaling is one item for every tooth it was chosen for, each in its own part of the mouth', () => {
    const asked = [finding('a', '16'), finding('c', '45')]
    expect(lines({}, scaling, asked)).toEqual([{ teeth: [{ toothCode: '16', addressesConditionIds: ['a'] }, { toothCode: '45', addressesConditionIds: ['c'] }] }])
    expect(lines({ areas: ['Lower', 'Sextant1'] }, partScaling, asked)).toEqual([{ area: 'Lower', teeth: [{ toothCode: '45', addressesConditionIds: ['c'] }] }, { area: 'Sextant1', teeth: [{ toothCode: '16', addressesConditionIds: ['a'] }] }])
    expect(lines({}, partScaling, asked)).toEqual([])
    expect([lines({}, scaling), lines({}, pieces)]).toEqual([[{ teeth: [] }], [{ teeth: [] }]])
  })

  it('knows the sextant of every tooth, milk teeth too', () => {
    const at = (code: string) => ['1', '2', '3', '4', '5', '6'].find((n) => inArea(code, `Sextant${n}`))
    expect(['18', '14', '13', '23', '24', '38', '34', '33', '43', '44', '48'].map(at)).toEqual(['1', '1', '2', '2', '3', '4', '4', '5', '5', '6', '6'])
    expect(['55', '53', '65', '75', '73', '85'].map(at)).toEqual(['1', '2', '3', '4', '5', '6'])
  })
})

describe('what the doctor can say it is for', () => {
  const current = [finding('filled', '11', { layer: 'Fixed' }), finding('worn', '11'), finding('far', '21'), finding('a', '31', { conditionName: 'Tartar' }), finding('b', '16', { conditionName: 'Tartar' }), finding('p', '16', { conditionName: 'Plaque' })]
  const [, worn, , a, b, p] = current
  const choices = (picked: Partial<Picked>, chosen: Service, waiting: ChartFinding[], asked: ChartFinding[] = []) =>
    choicesOf({ ...NOTHING, ...picked }, chosen, current, waiting, asked).map((c) => c.findings.map((f) => f.id).join('+'))

  it('every condition of the chosen teeth, those without a service first', () => {
    expect(choices({ teeth: ['11'] }, crown, [worn as ChartFinding])).toEqual(['worn', 'filled'])
    expect(choices({ teeth: ['11', '21'] }, crown, [])).toEqual(['filled', 'worn', 'far'])
    expect(choices({}, crown, current)).toEqual([])
  })

  it('with no teeth to choose, one box for a condition on all the teeth that wait with it', () => {
    const waiting = [a, b, p] as ChartFinding[]
    expect(choices({}, scaling, waiting)).toEqual(['b+a', 'p'])
    expect(choices({}, scaling, waiting, [worn as ChartFinding])).toEqual(['b+a', 'p', 'worn'])
    expect(choices({ areas: ['Lower'] }, partScaling, waiting)).toEqual(['a'])
  })
})
