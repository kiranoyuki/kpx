/**
 * Which services suit what is recorded on a tooth. This only puts them first:
 * any service can still be chosen.
 */

import type { PlanningOptions } from '../../shared/desk/api'
import { plain } from '../../shared/desk/format'
import type { ChartFinding } from '../clinical/api'
import { isMilk, isUpper } from '../clinical/teeth'

export type Service = PlanningOptions['services'][number]
type Need = Pick<ChartFinding, 'toothCode' | 'surfaces' | 'usualWork'>

/** Some are for milk teeth only, or for wisdom teeth. */
export function fits({ meantFor }: Service, toothCode: string): boolean {
  if (meantFor === null) return true
  if (meantFor === 'Milk') return isMilk(toothCode)
  return toothCode.endsWith('8') && (meantFor === 'Wisdom' || (meantFor === 'UpperWisdom') === isUpper(toothCode))
}

/** The cavities (xoang I to V) a filling on these surfaces can be for. Milk teeth have fillings of their own. */
function cavities(toothCode: string, surfaces: string | null): string[] {
  const back = Number(toothCode.charAt(1)) > 3
  if (isMilk(toothCode)) return []
  if (surfaces === null) return back ? ['I', 'II'] : ['III', 'IV']
  if (/[MD]/.test(surfaces)) return back ? ['II'] : surfaces.includes('I') ? ['IV'] : ['III']
  if (back) return surfaces.includes('O') ? ['I'] : ['I', 'V']
  return surfaces.includes('I') ? ['IV'] : ['V']
}

/** Done for the kind of work the condition needs. A cavity at the neck of a tooth (xoang V) is both a filling and a neck repair. */
export const sameWork = (s: Service, need: Need): boolean =>
  need.usualWork !== null && (s.usualWork === need.usualWork || (s.cavityClass === 'V' && ['Filling', 'Cervical'].includes(need.usualWork)))

export function suggestions(services: readonly Service[], need: Need): Service[] {
  const at = cavities(need.toothCode, need.surfaces)
  const suit = services.filter((s) => sameWork(s, need) && fits(s, need.toothCode)
    && (need.usualWork !== 'Filling' || (s.cavityClass === null ? at.length === 0 : at.includes(s.cavityClass))))
  // A milk or a wisdom tooth is pulled, or its root treated, by the services meant for it.
  const own = suit.filter((s) => s.meantFor !== null)
  return own.length > 0 && need.usualWork !== 'Filling' ? own : suit
}

/** Those with every word typed in their name or their number, without accents; all of them while nothing is typed. */
export function findServices(services: readonly Service[], typed: string): readonly Service[] {
  const words = plain(typed).split(/\s+/).filter(Boolean)
  return words.length === 0 ? services : services.filter((s) => { const text = plain(`${s.code ?? ''} ${s.name} ${s.nameVi ?? ''}`); return words.every((w) => text.includes(w)) })
}

/** What to offer first for the chosen teeth: what suits all that need something, or else any of them. */
export function hints(services: readonly Service[], open: readonly ChartFinding[], teeth: readonly string[]): Service[] {
  const each = teeth.map((code) => new Set(open.filter((f) => f.toothCode === code).flatMap((f) => suggestions(services, f)))).filter((one) => one.size > 0)
  const all = services.filter((s) => each.length > 0 && each.every((one) => one.has(s)))
  return all.length > 0 ? all : services.filter((s) => each.some((one) => one.has(s)))
}
