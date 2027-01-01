import { describe, expect, it } from 'vitest'

import type { Service } from '../src/features/planning/services'
import { leaderOf, saysEnough } from '../src/features/treatment/quickAdd'
import type { StaffPerson } from '../src/shared/desk/api'

const service = (toothScope: string, isSpecial = false) => ({ id: 's', toothScope, isSpecial }) as unknown as Service
const person = (userId: string, role: string, working = true) => ({ userId, role, working }) as unknown as StaffPerson

describe('one press says enough', () => {
  it('for one tooth, and for the whole mouth or a visit', () => {
    expect(saysEnough(service('SingleTooth'), ['46'])).toBe(true)
    expect(saysEnough(service('FullMouth'), [])).toBe(true)
    expect(saysEnough(service('None'), [])).toBe(true)
  })
  it('not when a tooth, a bridge, a jaw or a number is still to be given', () => {
    expect(saysEnough(service('SingleTooth'), [])).toBe(false)
    expect(saysEnough(service('Bridge'), ['46'])).toBe(false)
    expect(saysEnough(service('Arch'), [])).toBe(false)
    expect(saysEnough(service('Quantity'), [])).toBe(false)
  })
  it('for a special service as for any other', () => {
    expect(saysEnough(service('SingleTooth', true), ['46'])).toBe(true)
    expect(saysEnough(service('FullMouth', true), ['46'])).toBe(true)
  })
})

describe('who leads the plan that is made', () => {
  const people = [person('nurse', 'Assistant'), person('first', 'Doctor'), person('second', 'Doctor'), person('left', 'Doctor', false)]
  it('the doctor who found it, or the first one working', () => {
    expect(leaderOf(people, { observedById: 'second' })?.userId).toBe('second')
    expect(leaderOf(people, { observedById: 'left' })?.userId).toBe('first')
    expect(leaderOf(people, { observedById: 'nurse' })?.userId).toBe('first')
    expect(leaderOf(people, undefined)?.userId).toBe('first')
  })
})
