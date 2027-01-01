/**
 * "Răng và dịch vụ": what is wrong with a tooth and the services for it, on one
 * row. A service for several teeth or conditions brings them together, so a
 * scaling is one row however many teeth it takes the tartar from.
 */

import type { PlanItem, PlanPageData } from '../../shared/desk/api'
import { clinicAt } from '../../shared/desk/format'
import type { ChartFinding, PatientChart } from '../clinical/api'
import { byPlace, isCurrent, itemsFor, itemsOn, unplanned } from '../clinical/teeth'
import { isLive } from '../planning/openPlan'

/** A service, and the plan it is in. */
export interface Work { plan: PlanPageData; item: PlanItem }

export interface TreatRow {
  /** The same after the work is done, so a row stays where it is. */
  key: string
  /** Those on the teeth now first, then what was treated. */
  findings: ChartFinding[]
  works: Work[]
  teeth: string[]
  /** It needs a service, and none is still to be done. */
  waits: boolean
  /** Something is left to do, or was done today; `Now`: only on the tooth; `Past`: neither. */
  stands: 'Open' | 'Now' | 'Past'
}

/** They lie on many teeth at once, so the teeth that have them and had nothing done wait on one row, and a service chosen there is for them all. */
const TOGETHER = ['Calculus', 'Plaque', 'NeedsScaling']

export const isOpenWork = ({ plan, item }: Work): boolean => isLive(plan) && !['Completed', 'Declined', 'Skipped'].includes(item.status)

export function treatRows(chart: PatientChart, plans: readonly PlanPageData[], withMistakes: boolean, today: string): TreatRow[] {
  const works = new Map(plans.flatMap((plan) => plan.procedures.filter((i) => i.status !== 'Skipped').map((item): [string, Work] => [item.id, { plan, item }])))
  const waiting = new Set(unplanned(chart).map((f) => f.id))
  const together = (f: ChartFinding) => waiting.has(f.id) && TOGETHER.includes(f.conditionType) && itemsFor(chart, f).length === 0

  let groups: Array<{ findings: ChartFinding[]; items: Set<string> }> = []
  const join = (findings: readonly ChartFinding[], items: readonly string[]) => {
    const met = groups.filter((g) => items.some((id) => g.items.has(id)))
    const one = { findings: [...met.flatMap((g) => g.findings), ...findings], items: new Set([...met.flatMap((g) => [...g.items]), ...items]) }
    groups = [...groups.filter((g) => !met.includes(g)), one]
  }
  for (const f of chart.findings) {
    if (f.status === 'Replaced' || (f.status === 'EnteredInError' && !withMistakes) || together(f)) continue
    // What is already in the mouth was put there by finished work on that tooth.
    const items = f.status === 'EnteredInError' ? [] : [...itemsFor(chart, f), ...(f.layer === 'Fixed' ? itemsOn(chart, f.toothCode).filter((p) => p.status === 'Completed') : [])]
    join([f], items.map((p) => p.id))
  }
  const tartar = chart.findings.filter(together)
  if (tartar.length > 0) join(tartar, [])
  // An examination, a film, a scaling for no tooth in particular. Of a plan of an older record, only what is left to do.
  const known = new Set(groups.flatMap((g) => [...g.items]))
  for (const w of works.values()) if (!known.has(w.item.id) && isLive(w.plan) && (w.plan.record.inUse || isOpenWork(w))) join([], [w.item.id])

  const doneToday = new Set(chart.procedures.filter((p) => p.sessions.some((s) => s.status === 'Completed' && s.completedAt !== null && clinicAt(s.completedAt).date === today)).map((p) => p.id))
  const rows = groups.map(({ findings, items }) => {
    const oldest = [...findings].sort((a, b) => a.observedAt.localeCompare(b.observedAt) || byPlace(a, b) || a.id.localeCompare(b.id))
    const here = [...works.values()].filter((w) => items.has(w.item.id))
    const codes = findings.length > 0 ? findings : here.flatMap((w) => w.item.teeth)
    const waits = findings.some((f) => waiting.has(f.id))
    const open = waits || here.some((w) => isOpenWork(w) || (isLive(w.plan) && w.item.status === 'Declined') || doneToday.has(w.item.id))
    const row: TreatRow = {
      key: oldest[0]?.id ?? here[0]?.item.id ?? '', works: here, waits,
      findings: oldest.sort((a, b) => Number(isCurrent(b)) - Number(isCurrent(a))),
      teeth: [...new Set([...codes].sort(byPlace).map((x) => x.toothCode))],
      stands: open ? 'Open' : findings.some(isCurrent) ? 'Now' : 'Past',
    }
    return { row, at: findings.reduce((min, f) => (min === '' || f.observedAt < min ? f.observedAt : min), '') }
  })
  const rank = { Open: 0, Now: 1, Past: 2 }
  const first = (r: TreatRow) => ({ toothCode: r.teeth[0] ?? '' })
  // What was found last comes first; of services for no condition, the one added last.
  return rows.map((r, n) => ({ ...r, n })).sort((a, b) => rank[a.row.stands] - rank[b.row.stands] || Number(b.at === '') - Number(a.at === '') || b.at.localeCompare(a.at) || (a.at === '' ? b.n - a.n : byPlace(first(a.row), first(b.row)) || a.n - b.n)).map((x) => x.row)
}
