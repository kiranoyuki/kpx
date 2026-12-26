import { describe, expect, it } from 'vitest'

import { alike, itemsFrom, rowsOf } from '../src/features/planning/fromRecord'
import { finding, service, services } from './planning.fixtures'

const open = [
  finding('tartar', '31', 'Scaling'), finding('hole', '16', 'Filling', 'O'), finding('second', '16', 'Filling', 'B'), finding('hole26', '26', 'Filling', 'O'),
  finding('fistula', '11', null), finding('stuck', '48', 'Extraction'), finding('root', '48', 'Extraction'), finding('plaque', '17', 'Scaling'),
]
const rows = rowsOf(services, open)
const seen = rows.map((r) => [r.key, r.teeth.join(' '), r.findings.map((f) => f.id).join(' ')])

describe('what is waiting', () => {
  it('one line for each piece of work: a cavity of its own, one extraction, one scaling for the mouth; nothing to suggest goes last', () => {
    expect(seen).toEqual([
      ['Scaling', '17 31', 'plaque tartar'], ['hole', '16', 'hole'], ['second', '16', 'second'], ['hole26', '26', 'hole26'], ['48 Extraction', '48', 'stuck root'], ['fistula', '11', 'fistula'],
    ])
    expect(rows.at(-1)?.services).toEqual([])
  })
})

describe('what is chosen', () => {
  it('is offered for the lines it suits just as well, and that are still empty', () => {
    const hole = rows[1] as (typeof rows)[number]
    expect(alike(rows, hole, {})).toEqual([])
    expect(alike(rows, hole, { hole: 'I' }).map((r) => r.key)).toEqual(['hole26'])
    expect(alike(rows, hole, { hole: 'I', hole26: 'I' })).toEqual([])
  })

  it('becomes an item for each tooth, naming the condition, and one scaling for all its teeth', () => {
    expect(itemsFrom(rows, { hole: 'I', second: 'V', '48 Extraction': 'lower8', Scaling: 'scaling' })).toEqual([
      { serviceCategoryId: 'scaling', teeth: [{ toothCode: '17', addressesConditionId: 'plaque' }, { toothCode: '31', addressesConditionId: 'tartar' }] },
      { serviceCategoryId: 'I', teeth: [{ toothCode: '16', addressesConditionId: 'hole' }] },
      { serviceCategoryId: 'V', teeth: [{ toothCode: '16', addressesConditionId: 'second' }] },
      { serviceCategoryId: 'lower8', teeth: [{ toothCode: '48', addressesConditionId: 'stuck' }] },
    ])
    expect(itemsFrom(rows, {})).toEqual([])
  })

  it('a service done by the jaw or the sextant: one item for each that has something', () => {
    expect(itemsFrom(rows, { Scaling: 'part' }).map((i) => [i.area, i.teeth.map((x) => x.toothCode)])).toEqual([['Upper', ['17']], ['Lower', ['31']]])
    const pockets = [finding('a', '16', 'Curettage'), finding('b', '14', 'Curettage'), finding('c', '45', 'Curettage')]
    const some = rowsOf([service('sextant', { usualWork: 'Curettage', toothScope: 'Sextant' })], pockets)
    expect(some).toHaveLength(3)
    expect(itemsFrom(some, Object.fromEntries(some.map((r) => [r.key, 'sextant']))).map((i) => [i.area, i.teeth.map((x) => x.toothCode)])).toEqual([['Sextant1', ['16', '14']], ['Sextant6', ['45']]])
  })
})
