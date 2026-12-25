import { describe, expect, it } from 'vitest'

import { normalisePhone, phoneHas } from './phone.js'

describe('phones', () => {
  it.each([['+84 912 000 201', '0912000201'], ['0912.000.201', '0912000201'], ['(091) 2000-201', '0912000201']])('normalisePhone(%s) = %s', (raw, phone) => {
    expect(normalisePhone(raw)).toBe(phone)
  })

  it.each(['0912000201', '0912 000 201', '+84 912 000 201', '+84 912', '84912000201', '000 201', '1200'])('%s is found in the number, however it was stored', (typed) => {
    expect(phoneHas('0912000201', typed)).toBe(true)
    expect(phoneHas('+84 912-000-201', typed)).toBe(true)
  })

  it.each(['0912000202', 'răng 20', '', ' ', '+', '-'])('"%s" is not', (typed) => {
    expect(phoneHas('0912000201', typed)).toBe(false)
  })
})
