/** Adding items to a plan: what the chosen service, teeth and places come to. */

import { ON_TEETH } from '../../shared/desk/useItemWords'
import type { ChartFinding } from '../clinical/api'
import { byPlace, isUpper } from '../clinical/teeth'
import { fits, type Service } from './services'

export type Role = 'Abutment' | 'Pontic'

export interface Picked {
  teeth: readonly string[]
  /** The group on screen; null: all of them. */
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

/** Choosing a tooth again lets it go. A service that cannot be done on these teeth gives way; one for the whole mouth, as a scaling, is then for these. */
export function pickTooth(was: Picked, code: string, services: readonly Service[]): Picked {
  const teeth = (was.teeth.includes(code) ? was.teeth.filter((x) => x !== code) : [...was.teeth, code]).map((toothCode) => ({ toothCode })).sort(byPlace).map((x) => x.toothCode)
  const service = services.find((s) => s.id === was.serviceId)
  if (service !== undefined && (!byTooth(service) || teeth.every((x) => fits(service, x)))) return { ...was, teeth }
  return { ...NOTHING, teeth, group: was.group }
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

export interface Line { area?: string; teeth: Array<{ toothCode: string; role?: Role; addressesConditionId?: string }> }

/**
 * The items to add, one entry each, for the teeth the doctor chose and no others.
 * `asked`: the conditions they are for. Each goes with its own tooth; nothing else on a tooth is taken along.
 */
export function linesOf(picked: Picked, service: Service | undefined, asked: readonly ChartFinding[], gone: ReadonlySet<string>): Line[] {
  if (service === undefined) return []
  const link = (toothCode: string) => { const f = asked.find((x) => x.toothCode === toothCode); return f === undefined ? {} : { addressesConditionId: f.id } }
  if (byTooth(service)) {
    const teeth = picked.teeth.map((toothCode) => ({ toothCode, ...link(toothCode), ...(service.toothScope === 'Bridge' ? { role: roleOf(picked, toothCode, gone) } : {}) }))
    return service.toothScope === 'SingleTooth' ? teeth.map((tooth) => ({ teeth: [tooth] })) : teeth.length === 0 ? [] : [{ teeth }]
  }
  // One scaling is for every tooth chosen, or for the mouth when none is.
  const on = (codes: readonly string[]) => codes.map((toothCode) => ({ toothCode, ...link(toothCode) }))
  if (PLACES[service.toothScope] === undefined) return [{ teeth: on(picked.teeth) }]
  return picked.areas.map((area) => ({ area, teeth: on(picked.teeth.filter((code) => inArea(code, area))) }))
}

/** What waits for a service on the chosen teeth and still does once these items are added. */
export function stillOpen(picked: Picked, lines: readonly Line[], open: readonly ChartFinding[]): ChartFinding[] {
  const treats = new Set(lines.flatMap((line) => line.teeth.map((x) => x.addressesConditionId)))
  return lines.length === 0 ? [] : open.filter((f) => picked.teeth.includes(f.toothCode) && !treats.has(f.id))
}
