import { describe, expect, it } from 'vitest'

import { shownName } from './names.js'

const EXAM = { name: 'Consultation', description: 'Khám và tư vấn — examination, diagnosis and treatment planning.' }

describe('the name the clinic sees', () => {
  it('is its own, or the Vietnamese one KPX kept in the description', () => {
    expect(shownName({ name: 'Lấy vôi răng', description: null })).toBe('Lấy vôi răng')
    expect(shownName(EXAM)).toBe('Khám và tư vấn')
  })
})
