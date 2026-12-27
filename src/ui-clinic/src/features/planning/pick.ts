/**
 * Adding items from the tooth chart: what the chosen teeth and service come to.
 * Each tooth is an item of its own. What the record already says is filled in
 * until something else is chosen, so a condition recorded a moment ago counts.
 */

import type { PlanningOptions } from '../../shared/desk/api'
import type { ChartFinding, PatientChart } from '../clinical/api'
import { unplanned, USUAL_RESULT } from '../clinical/teeth'

export type Service = PlanningOptions['services'][number]
export type Material = PlanningOptions['materials'][number]

export interface Picked {
  teeth: readonly string[]
  /** Undefined: not chosen, so the usual service for what is on the teeth. */
  serviceId?: string | undefined
  materialId?: string | undefined
  /** By tooth; a tooth not in it takes the surfaces its condition is on. */
  surfaces: Readonly<Record<string, string>>
}
export const NOTHING: Picked = { teeth: [], surfaces: {} }

/** The clinic's own 294 have a number. They come on screen with the picker that can hold them. */
export const onScreen = (s: Service): boolean => s.code === null

export const byTooth = (s: Service): boolean => s.toothScope === 'SingleTooth' || s.toothScope === 'MultiTooth'

export const usualFor = (services: readonly Service[], finding: ChartFinding): Service | undefined => {
  const leaves = USUAL_RESULT[finding.conditionType]
  return leaves === undefined ? undefined : services.find((s) => byTooth(s) && s.resultingConditionType === leaves)
}

/** Choosing a tooth again lets it go; a service for the whole mouth gives way to a tooth. */
export function pickTooth(was: Picked, code: string, services: readonly Service[]): Picked {
  const loose = services.some((s) => s.id === was.serviceId && !byTooth(s))
  const from = loose ? NOTHING : was
  const teeth = from.teeth.includes(code) ? from.teeth.filter((x) => x !== code) : [...from.teeth, code]
  return teeth.length === 0 ? NOTHING : { ...from, teeth }
}

export interface Line { toothCode?: string; surfaces: string; treats?: string | undefined }

export interface Priced {
  service: Service | undefined
  /** The service was filled in from what is recorded, not chosen. */
  usual: boolean
  materials: Material[]
  material: Material | undefined
  /** One per item to add. */
  lines: Line[]
  unitVnd: number | null
  units: number
  missing: 'service' | 'material' | 'surface' | null
}

export function price(picked: Picked, { services, materials }: Pick<PlanningOptions, 'services' | 'materials'>, chart: Pick<PatientChart, 'findings' | 'procedureTeeth' | 'procedures'>): Priced {
  const open = unplanned(chart).filter((f) => picked.teeth.includes(f.toothCode))
  const on = (code: string) => open.filter((f) => f.toothCode === code)
  const suggested = picked.teeth.flatMap(on).map((f) => usualFor(services, f)).find((s) => s !== undefined)
  const service = picked.serviceId === undefined ? suggested : services.find((s) => s.id === picked.serviceId)
  const offered = materials.filter((m) => m.serviceCategoryId === service?.id)
  const material = offered.find((m) => m.id === picked.materialId) ?? (service?.requiresMaterialChoice === true ? offered[0] : undefined)
  const bySurface = service?.pricingBasis === 'PerSurface'

  const lines: Line[] = service === undefined ? [] : picked.teeth.length === 0 ? [{ surfaces: '' }] : picked.teeth.map((toothCode) => {
    const here = on(toothCode)
    // The condition this service is usually for, or the only one there is.
    const treats = here.find((f) => usualFor(services, f)?.id === service.id) ?? (here.length === 1 ? here[0] : undefined)
    return { toothCode, surfaces: bySurface ? (picked.surfaces[toothCode] ?? treats?.surfaces ?? '') : '', treats: treats?.id }
  })
  return {
    service, usual: picked.serviceId === undefined && service !== undefined, materials: offered, material, lines,
    unitVnd: (material ?? service)?.unitPriceVnd ?? null,
    units: bySurface ? lines.reduce((n, l) => n + l.surfaces.length, 0) : lines.length,
    missing: service === undefined ? 'service'
      : service.requiresMaterialChoice && material === undefined ? 'material'
      : bySurface && lines.some((l) => l.surfaces === '') ? 'surface' : null,
  }
}
