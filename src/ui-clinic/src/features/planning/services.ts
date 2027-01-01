/** The clinic's services, as a list to choose from. What one is for is the doctor's to say: nothing here looks at the conditions of a tooth. */

import type { PlanningOptions } from '../../shared/desk/api'
import { plain } from '../../shared/desk/format'
import { isMilk, isUpper } from '../clinical/teeth'

export type Service = PlanningOptions['services'][number]

/** Some are for milk teeth only, or for wisdom teeth. */
export function fits({ meantFor }: Service, toothCode: string): boolean {
  if (meantFor === null) return true
  if (meantFor === 'Milk') return isMilk(toothCode)
  return toothCode.endsWith('8') && (meantFor === 'Wisdom' || (meantFor === 'UpperWisdom') === isUpper(toothCode))
}

/** Those with every word typed in their name or their number, without accents; all of them while nothing is typed. */
export function findServices(services: readonly Service[], typed: string): readonly Service[] {
  const words = plain(typed).split(/\s+/).filter(Boolean)
  return words.length === 0 ? services : services.filter((s) => { const text = plain(`${s.code ?? ''} ${s.name} ${s.nameVi ?? ''}`); return words.every((w) => text.includes(w)) })
}
