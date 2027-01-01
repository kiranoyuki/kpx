import { describe, expect, it } from 'vitest'

import type { ChartFinding } from '../src/features/clinical/api'
import { inArea, linesOf, NOTHING, pickTooth, stillOpen, type Picked } from '../src/features/planning/pick'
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
    expect(pick(['36'], { ...NOTHING, serviceId: 'scaling' })).toMatchObject({ teeth: ['36'], serviceId: 'scaling' })
    expect(pick(['36'], { ...NOTHING, teeth: ['75'], serviceId: 'pullMilk', group: 'Milk' })).toMatchObject({ serviceId: null, group: 'Milk' })
  })
})

describe('the items to add', () => {
  it('one for each tooth, for the condition it was chosen for, whatever the service is', () => {
    const asked = [finding('f', '36', { surfaces: 'O' }), finding('g', '37')]
    const each = [{ teeth: [{ toothCode: '36', addressesConditionId: 'f' }] }, { teeth: [{ toothCode: '37', addressesConditionId: 'g' }] }]
    for (const chosen of [filling, crown, film]) expect(lines({ teeth: ['36', '37'] }, chosen, asked)).toEqual(each)
  })

  it('a tooth chosen with no condition is for none', () => {
    expect(lines({ teeth: ['36'] }, filling)).toEqual([{ teeth: [{ toothCode: '36' }] }])
    expect(lines({ teeth: ['11', '21'] }, crown, [finding('worn', '11')])).toEqual([{ teeth: [{ toothCode: '11', addressesConditionId: 'worn' }] }, { teeth: [{ toothCode: '21' }] }])
  })

  it('a bridge is one item: a tooth that is gone is the pontic, unless it is said otherwise', () => {
    expect(lines({ teeth: ['24', '25', '26'], roles: { 26: 'Pontic' } }, bridge, [], ['25'])).toEqual([{ teeth: [{ toothCode: '24', role: 'Abutment' }, { toothCode: '25', role: 'Pontic' }, { toothCode: '26', role: 'Pontic' }] }])
    expect(lines({}, bridge)).toEqual([])
  })

  it('a scaling is one item for the teeth chosen and no others, each in its own part of the mouth', () => {
    const asked = [finding('a', '16'), finding('c', '45')]
    const teeth = ['16', '45']
    expect(lines({ teeth }, scaling, asked)).toEqual([{ teeth: [{ toothCode: '16', addressesConditionId: 'a' }, { toothCode: '45', addressesConditionId: 'c' }] }])
    expect(lines({ teeth: ['16'] }, scaling, asked)).toEqual([{ teeth: [{ toothCode: '16', addressesConditionId: 'a' }] }])
    expect(lines({ teeth: ['16'] }, scaling)).toEqual([{ teeth: [{ toothCode: '16' }] }])
    expect(lines({ teeth, areas: ['Lower', 'Sextant1'] }, partScaling, asked)).toEqual([{ area: 'Lower', teeth: [{ toothCode: '45', addressesConditionId: 'c' }] }, { area: 'Sextant1', teeth: [{ toothCode: '16', addressesConditionId: 'a' }] }])
    expect(lines({}, partScaling, asked)).toEqual([])
    expect([lines({}, scaling), lines({}, pieces)]).toEqual([[{ teeth: [] }], [{ teeth: [] }]])
  })

  it('knows the sextant of every tooth, milk teeth too', () => {
    const at = (code: string) => ['1', '2', '3', '4', '5', '6'].find((n) => inArea(code, `Sextant${n}`))
    expect(['18', '14', '13', '23', '24', '38', '34', '33', '43', '44', '48'].map(at)).toEqual(['1', '1', '2', '2', '3', '4', '4', '5', '5', '6', '6'])
    expect(['55', '53', '65', '75', '73', '85'].map(at)).toEqual(['1', '2', '3', '4', '5', '6'])
  })
})

describe('what stays open once these are added', () => {
  const [worn, loose, far] = [finding('worn', '11'), finding('loose', '11'), finding('far', '21')]
  const left = (chosen: Service, ...asked: ChartFinding[]) => { const on = { ...NOTHING, teeth: ['11'] }; return stillOpen(on, linesOf(on, chosen, asked, new Set()), [worn, loose, far]).map((f) => f.id) }

  it('every condition of the chosen teeth it was not chosen for', () => {
    expect([left(crown, loose), left(crown, worn), left(crown)]).toEqual([['worn'], ['loose'], ['worn', 'loose']])
  })

  it('nothing is said while no item would be added', () => {
    expect(stillOpen({ ...NOTHING, teeth: ['11'] }, [], [worn])).toEqual([])
  })
})
