/** What is recorded and not in any plan, ready to become items: one line for each piece of work, with the services that suit it. */

import type { ChartFinding } from '../clinical/api'
import { byPlace } from '../clinical/teeth'
import { byTooth, linesOf, NOTHING, placesOf } from './pick'
import { suggestions, type Service } from './suggest'
import type { NewItem } from './useAddBatch'

export interface Row { key: string; findings: ChartFinding[]; teeth: string[]; services: Service[] }

/**
 * Conditions on one tooth that need the same kind of work are one line, and a
 * cavity on surfaces of its own is another. Work done on the whole mouth, as a
 * scaling is, is one line for all its teeth.
 */
export function rowsOf(services: readonly Service[], open: readonly ChartFinding[]): Row[] {
  const rows = new Map<string, Row>()
  for (const f of [...open].sort(byPlace)) {
    const suit = suggestions(services, f)
    const whole = suit.some((s) => s.toothScope === 'FullMouth')
    const key = whole ? String(f.usualWork) : f.surfaces !== null || f.usualWork === null ? f.id : `${f.toothCode} ${f.usualWork}`
    const row = rows.get(key) ?? { key, findings: [], teeth: [], services: suit }
    row.findings.push(f)
    if (!row.teeth.includes(f.toothCode)) row.teeth.push(f.toothCode)
    rows.set(key, row)
  }
  // Those nothing is suggested for go last: a service has to be looked for.
  return [...rows.values()].sort((a, b) => Number(a.services.length === 0) - Number(b.services.length === 0))
}

export type Chosen = Readonly<Record<string, string | undefined>>
const serviceFor = (row: Row, chosen: Chosen): Service | undefined => row.services.find((s) => s.id === chosen[row.key])

/** The lines still waiting that the service chosen for this one suits just as well. */
export const alike = (rows: readonly Row[], row: Row, chosen: Chosen): Row[] =>
  serviceFor(row, chosen) === undefined ? [] : rows.filter((x) => x !== row && serviceFor(x, chosen) === undefined && x.services.map((s) => s.id).join() === row.services.map((s) => s.id).join())

/** The items to add for what is chosen: one for each tooth, and one for each place where a service is not done tooth by tooth. */
export function itemsFrom(rows: readonly Row[], chosen: Chosen): NewItem[] {
  const picked = rows.flatMap((row) => { const service = serviceFor(row, chosen); return service === undefined ? [] : [{ service, row }] })
  return picked.flatMap(({ service, row }, i) => {
    const as = (teeth: readonly string[], open: readonly ChartFinding[]) =>
      linesOf({ ...NOTHING, teeth, areas: placesOf(service, open.map((f) => f.toothCode)) }, service, open, new Set()).map((line) => ({ ...line, serviceCategoryId: service.id }))
    if (byTooth(service)) return as(row.teeth, row.findings)
    // The same service chosen on several lines is done once.
    return picked.findIndex((x) => x.service === service) === i ? as([], picked.filter((x) => x.service === service).flatMap((x) => x.row.findings)) : []
  })
}
