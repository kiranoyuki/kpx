import { describe, expect, it } from 'vitest'

import { shownName, withName } from './names.js'

const EXAM = { name: 'Consultation', description: 'Khám và tư vấn — examination, diagnosis and treatment planning.' }

describe('the name the clinic sees', () => {
  it('is its own, or the Vietnamese one KPX kept in the description', () => {
    expect(shownName({ name: 'Lấy vôi răng', description: null })).toBe('Lấy vôi răng')
    expect(shownName(EXAM)).toBe('Khám và tư vấn')
  })

  it('is what a rename changes, and shows as typed', () => {
    expect(withName({ name: 'Lấy vôi răng', description: null }, 'Cạo vôi — nhẹ')).toEqual({ name: 'Cạo vôi — nhẹ' })
    const renamed = { ...EXAM, ...withName(EXAM, 'Khám tổng quát') }
    expect([renamed, shownName(renamed)]).toEqual([{ name: 'Consultation', description: 'Khám tổng quát — examination, diagnosis and treatment planning.' }, 'Khám tổng quát'])
    expect(shownName({ ...EXAM, ...withName(EXAM, 'Khám — lần đầu') })).toBe('Khám - lần đầu')
  })
})
