/** Adding a service with one press: whether one press says enough, and who leads the plan that is made when there is none. */

import type { StaffPerson } from '../../shared/desk/api'
import type { ChartFinding } from '../clinical/api'
import { byTooth, NOTHING, PLACES, type Picked } from '../planning/pick'
import type { Service } from '../planning/services'

export const pickedFor = (teeth: readonly string[], service: Service): Picked => ({ ...NOTHING, teeth, serviceId: service.id })

/** Not when it still needs a tooth, a place, a number, or which teeth carry a bridge. */
export function saysEnough(service: Service, teeth: readonly string[]): boolean {
  if (byTooth(service)) return teeth.length > 0 && service.toothScope !== 'Bridge'
  return service.toothScope !== 'Quantity' && PLACES[service.toothScope] === undefined
}

/** The doctor who found it, if they still work here; else the first one working. */
export function leaderOf(people: readonly StaffPerson[], finding: Pick<ChartFinding, 'observedById'> | undefined): StaffPerson | undefined {
  const doctors = people.filter((p) => p.role === 'Doctor' && p.working)
  return doctors.find((p) => p.userId === finding?.observedById) ?? doctors[0]
}
