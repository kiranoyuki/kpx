import { describe, expect, it } from 'vitest'

import type { ChartFinding, PatientChart } from '../src/features/clinical/api'
import { NOTHING, pickTooth, price, type Picked, type Service } from '../src/features/planning/pick'

const service = (id: string, over: Partial<Service> = {}): Service => ({
  id, name: id, nameVi: null, requiresMaterialChoice: false, pricingBasis: 'PerTooth', toothScope: 'SingleTooth', isSpecial: false, unitPriceVnd: 100, resultingConditionType: null, code: null, ...over,
})
const services = [
  service('check', { toothScope: 'None', pricingBasis: 'PerProcedure', unitPriceVnd: 200 }), service('clean', { toothScope: 'FullMouth', pricingBasis: 'PerProcedure' }),
  service('fill', { pricingBasis: 'PerSurface', requiresMaterialChoice: true, resultingConditionType: 'Filling' }), service('crown', { resultingConditionType: 'Crown', unitPriceVnd: 5000 }),
]
const materials = [{ id: 'std', serviceCategoryId: 'fill', name: 'Standard', unitPriceVnd: 800 }, { id: 'nano', serviceCategoryId: 'fill', name: 'Nano', unitPriceVnd: 1200 }]
const finding = (id: string, toothCode: string, conditionType = 'Caries', surfaces: string | null = 'MO'): ChartFinding => ({
  id, toothCode, surfaces, conditionType, conditionName: conditionType, layer: 'Care', status: 'Active', decayLevel: null, grade: null, severity: null, note: null, observedByName: '', observedByRole: 'Doctor', observedAt: '', replacesId: null, lastEntry: null,
})
const chart = (...findings: ChartFinding[]): PatientChart => ({ personId: 'u', patientId: 'p', patientName: '', openVisit: null, findings, procedures: [], procedureTeeth: [] })
const pick = (codes: string[], from: Picked = NOTHING) => codes.reduce((was, code) => pickTooth(was, code, services), from)
const of = (picked: Picked, on = chart()) => price(picked, { services, materials }, on)

describe('choosing teeth', () => {
  it('adds teeth up, and lets one go when it is chosen again', () => {
    expect(pick(['36', '37', '36']).teeth).toEqual(['37'])
    expect(pick(['36', '36'], { ...NOTHING, serviceId: 'crown' })).toEqual({ ...NOTHING, serviceId: undefined, surfaces: {} })
  })

  it('a service that is not for a tooth gives way to one, and a tooth service stays', () => {
    expect(pick(['36'], { ...NOTHING, serviceId: 'clean' })).toEqual({ teeth: ['36'], surfaces: {} })
    expect(pick(['37'], { ...NOTHING, teeth: ['36'], serviceId: 'crown' })).toMatchObject({ teeth: ['36', '37'], serviceId: 'crown' })
  })
})

describe('what it comes to', () => {
  it('nothing chosen asks for a service; one for the whole mouth is one item with no tooth', () => {
    expect(of(pick(['36']))).toMatchObject({ missing: 'service', lines: [] })
    expect(of({ ...NOTHING, serviceId: 'check' })).toMatchObject({ missing: null, units: 1, unitVnd: 200, lines: [{ surfaces: '' }] })
  })

  it('one item per tooth', () => {
    const two = of({ ...pick(['36', '37']), serviceId: 'crown' })
    expect(two.lines.map((l) => l.toothCode)).toEqual(['36', '37'])
    expect([two.units, two.unitVnd]).toEqual([2, 5000])
  })

  it('a recorded condition fills in its usual service, its surfaces, and what the item treats', () => {
    expect(of(pick(['36']), chart(finding('f', '36')))).toMatchObject({
      service: { id: 'fill' }, usual: true, material: { id: 'std' }, units: 2, unitVnd: 800, missing: null, lines: [{ toothCode: '36', surfaces: 'MO', treats: 'f' }],
    })
  })

  it('what is chosen wins over what is filled in', () => {
    const on = chart(finding('f', '36'))
    expect(of({ ...pick(['36']), serviceId: 'crown' }, on)).toMatchObject({ service: { id: 'crown' }, usual: false, lines: [{ surfaces: '', treats: 'f' }] })
    expect(of({ ...pick(['36']), materialId: 'nano', surfaces: { 36: 'O' } }, on)).toMatchObject({ unitVnd: 1200, units: 1 })
  })

  it('a filling needs a surface on every tooth', () => {
    const on = chart(finding('f', '36'))
    expect(of(pick(['36', '37']), on).missing).toBe('surface')
    expect(of({ ...pick(['36']), surfaces: { 36: '' } }, on).missing).toBe('surface')
    expect(of({ ...pick(['36', '37']), surfaces: { 37: 'O' } }, on)).toMatchObject({ missing: null, units: 3 })
  })

  it('with two conditions on a tooth, names the one the service is for, or neither', () => {
    const on = chart(finding('caries', '36'), finding('broken', '36', 'Fracture', null))
    expect(of({ ...pick(['36']), serviceId: 'crown' }, on).lines[0]?.treats).toBe('broken')
    expect(of({ ...pick(['36']), serviceId: 'clean' }, on).lines[0]?.treats).toBeUndefined()
  })
})
