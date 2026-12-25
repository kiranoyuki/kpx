import { describe, expect, it } from 'vitest'

import { matchPlan } from './plan-search.js'

const crown = { name: 'Porcelain Crown', nameVi: 'Bọc răng sứ' }
const plan = { patientName: 'Đỗ Văn Tuấn', patientPhone: '0912000101', title: 'Implant răng 46', services: [{ name: 'Dental Implant', nameVi: null }, crown] }

describe('what the plan list search finds', () => {
  it.each(['', '  ', 'do van', 'TUẤN', 'tuan', ' Đỗ  Văn ', 'implant rang', '46', '0912 000', '+84912000101'])('"%s": the row already shows why', (typed) => {
    expect(matchPlan(typed, plan)).toEqual({ service: null })
  })

  it.each(['boc rang su', 'Bọc răng', 'porcelain'])('"%s": found by a service, and says which', (typed) => {
    expect(matchPlan(typed, plan)).toEqual({ service: crown })
  })

  it.each(['niềng răng', '0912 000 102', 'tuan implant', '%', '_'])('"%s": not this plan', (typed) => {
    expect(matchPlan(typed, plan)).toBeNull()
  })
})
