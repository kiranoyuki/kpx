/** Adding a service with one press: whether one press says enough, and who leads the plan that is made when there is none. */

import type { PlanPageData, StaffPerson } from '../../shared/desk/api'
import type { ChartFinding } from '../clinical/api'
import { byTooth, NOTHING, PLACES, type Picked } from '../planning/pick'
import type { Service } from '../planning/services'

export const pickedFor = (teeth: readonly string[], service: Service): Picked => ({ ...NOTHING, teeth, serviceId: service.id })

/** Not when it still needs a tooth, a place, a number, which teeth carry a bridge, or the doctor's reason for a special service. */
export function saysEnough(service: Service, teeth: readonly string[], plan: Pick<PlanPageData, 'justification'> | undefined): boolean {
  if (service.isSpecial && (plan?.justification ?? null) === null) return false
  if (byTooth(service)) return teeth.length > 0 && service.toothScope !== 'Bridge'
  return service.toothScope !== 'Quantity' && PLACES[service.toothScope] === undefined
}

/** The doctor who found it, if they still work here; else the first one working. */
export function leaderOf(people: readonly StaffPerson[], finding: Pick<ChartFinding, 'observedById'> | undefined): StaffPerson | undefined {
  const doctors = people.filter((p) => p.role === 'Doctor' && p.working)
  return doctors.find((p) => p.userId === finding?.observedById) ?? doctors[0]
}
