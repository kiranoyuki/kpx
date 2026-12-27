/**
 * Adding items to a plan: what the chosen service, teeth and places come to.
 * What the record says is still open on those teeth is what the items are for.
 */

import { ON_TEETH } from '../../shared/desk/useItemWords'
import type { ChartFinding } from '../clinical/api'
import { byPlace, isUpper } from '../clinical/teeth'
import { fits, hints, sameWork, type Service } from './suggest'

export type Role = 'Abutment' | 'Pontic'

export interface Picked {
  teeth: readonly string[]
  /** The part of the list on screen; null: what is suggested, if anything is. */
  group: string | null
  serviceId: string | null
  areas: readonly string[]
  /** What was said of a tooth in a bridge; the others go by whether the tooth is there. */
  roles: Readonly<Record<string, Role>>
}
export const NOTHING: Picked = { teeth: [], group: null, serviceId: null, areas: [], roles: {} }

const JAW = ['Upper', 'Lower']
const SEXTANTS = ['Sextant1', 'Sextant2', 'Sextant3', 'Sextant4', 'Sextant5', 'Sextant6']
/** The places a service can be done, by its scope. */
export const PLACES: Readonly<Record<string, readonly string[]>> = { Arch: JAW, Sextant: SEXTANTS, Area: [...JAW, ...SEXTANTS] }

export const byTooth = (s: Service): boolean => ON_TEETH.includes(s.toothScope)

/** Choosing a tooth again lets it go. A service that is not for these teeth gives way, and what is suggested for them comes up. */
export function pickTooth(was: Picked, code: string, services: readonly Service[], open: readonly ChartFinding[]): Picked {
  const teeth = (was.teeth.includes(code) ? was.teeth.filter((x) => x !== code) : [...was.teeth, code]).map((toothCode) => ({ toothCode })).sort(byPlace).map((x) => x.toothCode)
  const service = services.find((s) => s.id === was.serviceId)
  if (service !== undefined && byTooth(service) && teeth.every((x) => fits(service, x))) return { ...was, teeth }
  return { ...NOTHING, teeth, group: hints(services, open, teeth).length > 0 ? null : was.group }
}

/** A tooth that is not there is replaced by the bridge; the others carry it. */
export const roleOf = (picked: Picked, toothCode: string, gone: ReadonlySet<string>): Role => picked.roles[toothCode] ?? (gone.has(toothCode) ? 'Pontic' : 'Abutment')

const inSextant = (code: string): string => {
  const back = Number(code.charAt(1)) > 3
  const right = '1458'.includes(code.charAt(0))
  if (isUpper(code)) return !back ? 'Sextant2' : right ? 'Sextant1' : 'Sextant3'
  return !back ? 'Sextant5' : right ? 'Sextant6' : 'Sextant4'
}
export const inArea = (code: string, area: string): boolean => (area === 'Upper' ? isUpper(code) : area === 'Lower' ? !isUpper(code) : inSextant(code) === area)

/** The places of a service that hold any of these teeth: jaws where it can be done on one. */
export const placesOf = (s: Service, teeth: readonly string[]): string[] => (s.toothScope === 'Sextant' ? SEXTANTS : JAW).filter((area) => teeth.some((code) => inArea(code, area)))

export interface Line { area?: string; teeth: Array<{ toothCode: string; role?: Role; addressesConditionId?: string }> }

/** The items to add, one entry each. */
export function linesOf(picked: Picked, service: Service | undefined, open: readonly ChartFinding[], gone: ReadonlySet<string>): Line[] {
  if (service === undefined) return []
  const link = (f: ChartFinding | undefined) => (f === undefined ? {} : { addressesConditionId: f.id })
  if (byTooth(service)) {
    const teeth = picked.teeth.map((toothCode) => {
      const here = open.filter((f) => f.toothCode === toothCode)
      // The condition it is for; or the only one there, if the work changes the tooth. A film treats nothing.
      const treats = here.find((f) => sameWork(service, f)) ?? (service.resultingConditionType !== null && here.length === 1 ? here[0] : undefined)
      return { toothCode, ...link(treats), ...(service.toothScope === 'Bridge' ? { role: roleOf(picked, toothCode, gone) } : {}) }
    })
    return service.toothScope === 'SingleTooth' ? teeth.map((tooth) => ({ teeth: [tooth] })) : teeth.length === 0 ? [] : [{ teeth }]
  }
  // One scaling is for every tooth it takes the tartar from.
  const all = open.filter((f, i) => sameWork(service, f) && open.findIndex((x) => x.toothCode === f.toothCode && sameWork(service, x)) === i)
  const on = (these: readonly ChartFinding[]) => these.map((f) => ({ toothCode: f.toothCode, ...link(f) }))
  if (PLACES[service.toothScope] === undefined) return [{ teeth: on(all) }]
  return picked.areas.map((area) => ({ area, teeth: on(all.filter((f) => inArea(f.toothCode, area))) }))
}

/** What is open on the chosen teeth and stays open once these items are added, as the record will tell it (`itemsFor` in `teeth.ts`): a film treats nothing. */
export function stillOpen(picked: Picked, service: Service, lines: readonly Line[], open: readonly ChartFinding[]): ChartFinding[] {
  const treats = (f: ChartFinding) => lines.some((line) => line.teeth.some((x) => x.toothCode === f.toothCode
    && (x.addressesConditionId === f.id || (f.surfaces === null && f.usualWork !== null && f.usualWork === service.usualWork) || (x.addressesConditionId === undefined && service.resultingConditionType !== null))))
  return lines.length === 0 ? [] : open.filter((f) => picked.teeth.includes(f.toothCode) && !treats(f))
}
