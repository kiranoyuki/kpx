import { describe, expect, it } from 'vitest'

import type { ConditionType } from '../src/features/clinical/api'
import { choiceOf, choicesOf, searchChoices } from '../src/features/clinical/conditions'

const type = (value: string, over: Partial<ConditionType> = {}): ConditionType => ({
  value, name: value, badge: value, group: 'Tooth', layer: 'Care', bySurface: false, drawing: null, usualWork: null, searchWords: null, offered: true, ...over,
})
const TYPES = [type('Mobility'), type('Caries', { name: 'Răng sâu', group: 'Surface', bySurface: true }), type('Filling', { offered: false })]

describe('what can be chosen', () => {
  it('S1 to S4 stand beside Răng sâu under the clinic’s own names, and what is retired is not offered', () => {
    expect(choicesOf(TYPES).map((c) => c.name)).toEqual(['Mobility', 'Răng sâu', 'Sâu răng S1', 'Sâu răng S2', 'Sâu răng S3', 'Sâu răng S4'])
  })
})

describe('finding one by typing', () => {
  const found = (typed: string) => searchChoices(choicesOf([
    type('CervicalRecurrent', { name: 'Miếng trám cổ răng sâu tái phát', badge: 'TCS' }), type('Rotated', { name: 'Xoay gần', badge: null }), type('Caries', { name: 'Răng sâu', badge: 'S', searchWords: 'decay sâu răng' }),
  ]), typed).map((c) => c.name)

  it('the closest name comes first, with or without accents', () => {
    expect(found('rang sau')[0]).toBe('Răng sâu')
    expect(found('răng sâu')).toContain('Miếng trám cổ răng sâu tái phát')
    expect(found('xoay')).toEqual(['Xoay gần'])
  })

  it('the letters on the chart typed in full come before any name', () => {
    expect(found('s2')).toEqual(['Sâu răng S2'])
    expect(found('s')[0]).toBe('Răng sâu')
  })
})

describe('correcting an entry', () => {
  it('starts from what was chosen, also when that is no longer offered', () => {
    expect(choiceOf(TYPES, { conditionType: 'Caries', decayLevel: 3 })?.key).toBe('Caries-3')
    expect(choiceOf(TYPES, { conditionType: 'Filling', decayLevel: null })?.key).toBe('Filling')
    expect(choiceOf(TYPES, { conditionType: 'Unknown', decayLevel: null })).toBeNull()
  })
})
