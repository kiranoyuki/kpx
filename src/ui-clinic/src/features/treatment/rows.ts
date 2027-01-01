/**
 * "Răng và dịch vụ": every tooth on its own, with a row for each condition and the
 * services for it. Only conditions of the same tooth that share a service share a row.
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
  /** None: for the mouth, or for no tooth in particular. */
  tooth: string | undefined
  /** Those on the tooth now first, then what was treated. */
  findings: ChartFinding[]
  works: Work[]
  /** Services for it that are shown, with their buttons, at another tooth they are for as well. */
  shared: Array<Work & { at: string }>
  /** It needs a service and has none. */
  waits: boolean
  /** Something is left to do, or was done today; `Now`: only on the tooth; `Past`: neither. */
  stands: 'Open' | 'Now' | 'Past'
}

export interface TreatTooth { tooth: string | undefined; rows: TreatRow[] }

export const isOpenWork = ({ plan, item }: Work): boolean => isLive(plan) && !['Completed', 'Declined', 'Skipped'].includes(item.status)

export function treatTeeth(chart: PatientChart, plans: readonly PlanPageData[], withMistakes: boolean, today: string): TreatTooth[] {
  const works = new Map(plans.flatMap((plan) => plan.procedures.filter((i) => i.status !== 'Skipped').map((item): [string, Work] => [item.id, { plan, item }])))
  const waiting = new Set(unplanned(chart).map((f) => f.id))

  let groups: Array<{ tooth: string | undefined; findings: ChartFinding[]; items: Set<string> }> = []
  for (const f of chart.findings) {
    if (f.status === 'Replaced' || (f.status === 'EnteredInError' && !withMistakes)) continue
    // What is already in the mouth was put there by finished work on that tooth.
    const items = f.status === 'EnteredInError' ? [] : [...itemsFor(chart, f), ...(f.layer === 'Fixed' ? itemsOn(chart, f.toothCode).filter((p) => p.status === 'Completed') : [])].map((p) => p.id)
    const met = groups.filter((g) => g.tooth === f.toothCode && items.some((id) => g.items.has(id)))
    groups = [...groups.filter((g) => !met.includes(g)), { tooth: f.toothCode, findings: [...met.flatMap((g) => g.findings), f], items: new Set([...met.flatMap((g) => [...g.items]), ...items]) }]
  }
  // An examination, a film, a scaling for no condition in particular. Of a plan of an older record, only what is left to do.
  const known = new Set(groups.flatMap((g) => [...g.items]))
  for (const w of works.values()) {
    if (!known.has(w.item.id) && isLive(w.plan) && (w.plan.record.inUse || isOpenWork(w))) groups.push({ tooth: [...w.item.teeth].sort(byPlace)[0]?.toothCode, findings: [], items: new Set([w.item.id]) })
  }

  const doneToday = new Set(chart.procedures.filter((p) => p.sessions.some((s) => s.status === 'Completed' && s.completedAt !== null && clinicAt(s.completedAt).date === today)).map((p) => p.id))
  const rank = { Open: 0, Now: 1, Past: 2 }
  const rows = groups.map(({ tooth, findings, items }, added) => {
    const oldest = [...findings].sort((a, b) => a.observedAt.localeCompare(b.observedAt) || a.id.localeCompare(b.id))
    const here = [...works.values()].filter((w) => items.has(w.item.id))
    const waits = findings.some((f) => waiting.has(f.id))
    const open = waits || here.some((w) => isOpenWork(w) || (isLive(w.plan) && w.item.status === 'Declined') || doneToday.has(w.item.id))
    const row: TreatRow = {
      key: oldest[0]?.id ?? here[0]?.item.id ?? '', tooth, works: here, shared: [], waits,
      stands: open ? 'Open' : findings.some(isCurrent) ? 'Now' : 'Past',
      findings: [...oldest].sort((a, b) => Number(isCurrent(b)) - Number(isCurrent(a))),
    }
    // A row that a service brings together stays where the first of its conditions was.
    const n = findings.length > 0 ? Math.min(...findings.map((f) => chart.findings.indexOf(f))) : added
    return { row, n, at: oldest[0]?.observedAt ?? '' }
  })

  // On a tooth: what is left to do first, and a service for no condition after the conditions; of those, the one added last.
  const teeth = [...new Set(rows.map((r) => r.row.tooth))].map((tooth) => {
    const own = rows.filter((r) => r.row.tooth === tooth).sort((a, b) => rank[a.row.stands] - rank[b.row.stands] || Number(a.at === '') - Number(b.at === '') || b.at.localeCompare(a.at) || (a.at === '' ? b.n - a.n : a.n - b.n))
    const stands = Math.min(...own.map((r) => rank[r.row.stands]))
    return { tooth, own, stands, at: own.filter((r) => rank[r.row.stands] === stands).reduce((max, r) => (r.at > max ? r.at : max), ''), n: Math.max(...own.map((r) => r.n)) }
  })
  // The tooth with what was found last comes first; before it, what is for no condition at all.
  teeth.sort((a, b) => a.stands - b.stands || Number(b.at === '') - Number(a.at === '') || b.at.localeCompare(a.at) || (a.at === '' ? b.n - a.n : byPlace({ toothCode: a.tooth ?? '' }, { toothCode: b.tooth ?? '' })))

  // A service for several teeth has its buttons once, at the first of them.
  const shownAt = new Map<string, TreatRow>()
  for (const { row } of teeth.flatMap((x) => x.own)) for (const w of row.works) if (!shownAt.has(w.item.id)) shownAt.set(w.item.id, row)
  const elsewhere = (w: Work, row: TreatRow): string | undefined => (shownAt.get(w.item.id) === row ? undefined : shownAt.get(w.item.id)?.tooth)
  return teeth.map(({ tooth, own }) => ({
    tooth,
    rows: own.map(({ row }) => ({
      ...row, works: row.works.filter((w) => elsewhere(w, row) === undefined),
      shared: row.works.flatMap((w) => { const at = elsewhere(w, row); return at === undefined ? [] : [{ ...w, at }] }),
    })),
  }))
}
