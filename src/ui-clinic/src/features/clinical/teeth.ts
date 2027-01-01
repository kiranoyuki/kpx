/** What a patient's chart says about each tooth: what needs work, and which plan items cover it. */

import type { ChartFinding, ChartProcedure, ChartTooth, Layer, PatientChart } from './api'

type Chart = Pick<PatientChart, 'findings' | 'procedureTeeth' | 'procedures'>

const OPEN_ITEM = ['Proposed', 'Accepted', 'Scheduled', 'InProgress']
const OPEN_PLAN = ['Draft', 'PendingApproval', 'Active']

/** Only what belongs to the record shown. The whole chart also has the services of the patient's other records, for the sessions done. */
export const ofRecord = (chart: PatientChart): PatientChart => ({ ...chart, procedures: chart.procedures.filter((p) => p.onRecord) })

/** On the tooth now: not yet treated, and not a mistake. */
export const isCurrent = (f: ChartFinding): boolean => f.status === 'Active' || f.status === 'Monitoring'

/** Not those deleted from a plan: they are only in the history. A cancelled plan's closed items are marked the same way, and stay. */
export const itemsOn = (chart: Chart, toothCode: string): ChartProcedure[] =>
  chart.procedures.filter((p) => (p.status !== 'Skipped' || p.planStatus === 'Cancelled') && chart.procedureTeeth.some((x) => x.procedureId === p.id && x.toothCode === toothCode))

/** A finding as it stands: the entry itself, or the last one that took its place. */
export function nowOf(chart: Chart, id: string): ChartFinding | undefined {
  const next = chart.findings.find((f) => f.replacesId === id)
  return next === undefined ? chart.findings.find((f) => f.id === id) : nowOf(chart, next.id)
}

/** What it said before each time it was corrected or added to, the latest first. */
export function earlier(chart: Chart, f: ChartFinding): ChartFinding[] {
  const was = f.replacesId === null ? undefined : chart.findings.find((x) => x.id === f.replacesId)
  return was === undefined ? [] : [was, ...earlier(chart, was)]
}

/**
 * The items the doctor chose for a finding, also as it was written before. One
 * on the same tooth that was chosen for another finding, or for none, is not for
 * this one. An item the patient declined still counts while its plan is open,
 * because it can be proposed again there.
 */
export function itemsFor(chart: Chart, f: ChartFinding): ChartProcedure[] {
  return chart.procedures.filter((p) => {
    if (p.status === 'Skipped' || p.planStatus === 'Cancelled') return false
    const ahead = OPEN_PLAN.includes(p.planStatus) && (OPEN_ITEM.includes(p.status) || p.status === 'Declined')
    return chart.procedureTeeth.some((x) => x.procedureId === p.id
      && x.addressesConditionIds.some((id) => (id === f.id ? ahead || p.status === 'Completed' : ahead && nowOf(chart, id)?.id === f.id)))
  })
}

/** Whether work planned for one still fits the other without anybody looking. */
export const samePlace = (a: Pick<ChartFinding, 'toothCode' | 'conditionType' | 'surfaces'>, b: Pick<ChartFinding, 'toothCode' | 'conditionType' | 'surfaces'>): boolean =>
  a.toothCode === b.toothCode && a.conditionType === b.conditionType && a.surfaces === b.surfaces

/** An item still to be done, planned for a finding that has since been corrected: what it said then, and says now. */
export function toCheck(chart: Chart, itemId: string): { linkId: string; was: ChartFinding; now: ChartFinding } | undefined {
  const item = chart.procedures.find((p) => p.id === itemId)
  if (item === undefined || !OPEN_ITEM.includes(item.status) || !OPEN_PLAN.includes(item.planStatus)) return undefined
  for (const link of chart.procedureTeeth.filter((x) => x.procedureId === itemId)) {
    for (const was of chart.findings.filter((f) => link.addressesConditionIds.includes(f.id))) {
      const now = nowOf(chart, was.id)
      if (now !== undefined && isCurrent(now) && !samePlace(was, now)) return { linkId: link.id, was, now }
    }
  }
  return undefined
}

/** The doctor said so when the work on it was done. Until then it is open, whatever was done for it. */
export const isTreated = (f: ChartFinding): boolean => f.status === 'Resolved'

const needsWork = (f: ChartFinding): boolean => f.status === 'Active' && f.layer === 'Care'

/** Problems on the record with nothing still to be done for them in any plan. */
export const unplanned = (chart: Chart): ChartFinding[] => chart.findings.filter((f) => needsWork(f) && itemsFor(chart, f).every((p) => p.status === 'Completed'))

/** What an unplanned one says: it never had a service, or those done did not end it. */
export const lacks = (items: readonly unknown[]): 'unplanned' | 'needsMore' => (items.length === 0 ? 'unplanned' : 'needsMore')

/** A condition that finishing a service can end. `over`: ticked until the doctor says otherwise, unless another service is still to be done for it. */
export interface Ending { finding: ChartFinding; over: boolean }

export function endingsOf(chart: Pick<PatientChart, 'findings' | 'procedureTeeth'>, itemIds: readonly string[]): Ending[] {
  const by = (f: ChartFinding) => chart.procedureTeeth.filter((x) => x.treatsIds.includes(f.id))
  return chart.findings.filter((f) => by(f).some((x) => itemIds.includes(x.procedureId) && !x.takesTooth)).sort(byPlace)
    .map((finding) => ({ finding, over: by(finding).every((x) => itemIds.includes(x.procedureId)) }))
}

/** What is ticked before the doctor looks, as the form keeps it. */
export const overAtFirst = (endings: readonly Ending[]): string => endings.filter((e) => e.over).map((e) => e.finding.id).join()

/** What each of these items ends, finished one after another: a condition goes with the last one that is for it. */
export function endedBy(chart: Pick<PatientChart, 'procedureTeeth'>, itemIds: readonly string[], over: readonly string[]): string[][] {
  const treats = itemIds.map((id) => chart.procedureTeeth.filter((x) => x.procedureId === id).flatMap((x) => x.treatsIds))
  return treats.map((ids, i) => [...new Set(ids)].filter((id) => over.includes(id) && !treats.slice(i + 1).some((later) => later.includes(id))))
}

/** One box to tick: a condition or, when they are many, the same one on all its teeth. */
export interface Choice { key: string; findings: readonly ChartFinding[] }
export const byName = (findings: readonly ChartFinding[]): Choice[] =>
  [...new Set(findings.map((f) => f.conditionName))].map((name) => ({ key: name, findings: findings.filter((f) => f.conditionName === name) }))

/** The teeth with a service in any plan that is open. */
export function teethInPlans(chart: Chart): Set<string> {
  const items = new Set(chart.procedures.filter((p) => OPEN_PLAN.includes(p.planStatus) && !['Declined', 'Skipped'].includes(p.status)).map((p) => p.id))
  return new Set(chart.procedureTeeth.filter((x) => items.has(x.procedureId)).map((x) => x.toothCode))
}

/** The teeth with a condition that waits for a service again once this item is deleted. */
export function waitsAgain(chart: Chart, itemId: string): string[] {
  const was = new Set(unplanned(chart).map((f) => f.id))
  const then = unplanned({ ...chart, procedures: chart.procedures.filter((p) => p.id !== itemId) })
  return [...new Set(then.filter((f) => !was.has(f.id)).sort(byPlace).map((f) => f.toothCode))]
}

/** What a finding on the tooth is drawn as. */
export const drawnAs = (f: ChartFinding): Layer => (f.status === 'Monitoring' ? 'Watch' : f.layer)

/** The colour of a tooth: the most pressing thing on it. */
export function toothLook(chart: Chart, toothCode: string): '' | 'k-gone' | 'k-care' | 'k-watch' | 'k-fixed' | 'k-noted' {
  const on = new Set(chart.findings.filter((f) => f.toothCode === toothCode && isCurrent(f)).map(drawnAs))
  if (on.has('Care')) return 'k-care'
  if (on.has('Gone') && !on.has('Fixed')) return 'k-gone'
  return on.has('Watch') ? 'k-watch' : on.has('Fixed') ? 'k-fixed' : on.has('Note') ? 'k-noted' : ''
}

const across = (right: number, left: number, count: number): string[] => {
  const n = Array.from({ length: count }, (_, i) => i + 1)
  return [...[...n].reverse().map((i) => `${String(right)}${String(i)}`), ...n.map((i) => `${String(left)}${String(i)}`)]
}
/** FDI rows as the clinician faces the patient. */
export const JAWS = { upper: across(1, 2, 8), upperMilk: across(5, 6, 5), lowerMilk: across(8, 7, 5), lower: across(4, 3, 8) }
export const isMilk = (toothCode: string): boolean => Number(toothCode.charAt(0)) > 4

const ORDER = [...JAWS.upper, ...JAWS.upperMilk, ...JAWS.lowerMilk, ...JAWS.lower]
/** In the upper jaw. */
export const isUpper = (toothCode: string): boolean => '1256'.includes(toothCode.charAt(0))

/** As the chart runs: the upper jaw from the patient's right, then the lower. */
export const byPlace = (a: { toothCode: string }, b: { toothCode: string }): number => ORDER.indexOf(a.toothCode) - ORDER.indexOf(b.toothCode)

/** Surfaces in the order they are written, with one put on or taken off. */
export const flip = (surfaces: string, surface: string, tooth: Pick<ChartTooth, 'validSurfaces'>): string =>
  [...tooth.validSurfaces].filter((s) => (s === surface) !== surfaces.includes(s)).join('')

/** Every surface in any of these, once each and in the order they are written. */
export const allSurfaces = (sets: ReadonlyArray<string | null>): string | null => [...'MOIDBL'].filter((s) => sets.some((x) => x?.includes(s))).join('') || null

/** The same surfaces on another tooth: the biting surface is O at the back and I in front. */
export const carried = (surfaces: string, tooth: Pick<ChartTooth, 'validSurfaces'>): string =>
  [...tooth.validSurfaces].filter((s) => surfaces.includes(s) || ('OI'.includes(s) && /[OI]/.test(surfaces))).join('')
