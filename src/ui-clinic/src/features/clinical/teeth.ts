/** What a patient's chart says about each tooth: what needs work, and which plan items cover it. */

import type { ChartFinding, ChartProcedure, PatientChart } from './api'

type Chart = Pick<PatientChart, 'findings' | 'procedureTeeth' | 'procedures'>

const OPEN_ITEM = ['Proposed', 'Accepted', 'Scheduled', 'InProgress']
const OPEN_PLAN = ['Draft', 'PendingApproval', 'Active']

/** On the tooth now: not yet treated, and not a mistake. */
export const isCurrent = (f: ChartFinding): boolean => f.status === 'Active' || f.status === 'Monitoring'

export const itemsOn = (chart: Chart, toothCode: string): ChartProcedure[] =>
  chart.procedures.filter((p) => chart.procedureTeeth.some((x) => x.procedureId === p.id && x.toothCode === toothCode))

/**
 * The items that treat a finding: those planned against it, and open ones on
 * its tooth that name no finding. An item the patient declined still counts
 * while its plan is open, because it can be proposed again there.
 */
export function itemsFor(chart: Chart, f: ChartFinding): ChartProcedure[] {
  return chart.procedures.filter((p) => {
    const link = chart.procedureTeeth.find((x) => x.procedureId === p.id && x.toothCode === f.toothCode)
    if (link === undefined || p.status === 'Skipped' || p.planStatus === 'Cancelled') return false
    const ahead = OPEN_PLAN.includes(p.planStatus) && (OPEN_ITEM.includes(p.status) || p.status === 'Declined')
    if (link.addressesConditionId === f.id) return ahead || p.status === 'Completed'
    return link.addressesConditionId === null && ahead
  })
}

/** Every item planned against it is done. The API resolves these now; older ones were left open. */
export const isTreated = (chart: Chart, f: ChartFinding): boolean => {
  if (f.status === 'Resolved') return true
  const items = itemsFor(chart, f)
  return items.length > 0 && items.every((p) => p.status === 'Completed')
}

export const needsWork = (chart: Chart, f: ChartFinding): boolean =>
  f.status === 'Active' && f.layer === 'Care' && !isTreated(chart, f)

/** Problems on the record that no plan covers yet. */
export const unplanned = (chart: Chart): ChartFinding[] => chart.findings.filter((f) => needsWork(chart, f) && itemsFor(chart, f).length === 0)

/** How the chart draws a tooth. */
export function toothLook(chart: Chart, toothCode: string): '' | 'k-gone' | 'k-care' | 'k-watch' | 'k-fixed' {
  const here = chart.findings.filter((f) => f.toothCode === toothCode && isCurrent(f))
  const fixed = here.some((f) => f.layer === 'Fixed')
  if (here.some((f) => f.layer === 'Gone') && !fixed) return 'k-gone'
  if (here.some((f) => needsWork(chart, f))) return 'k-care'
  if (here.some((f) => f.status === 'Monitoring' || f.layer === 'Watch')) return 'k-watch'
  // Treated, or restored; a tooth that only leans or is crowded stays plain.
  return fixed || here.some((f) => f.layer === 'Care') ? 'k-fixed' : ''
}

/** What the usual treatment of a finding leaves on the tooth; the form offers the service that leaves it. */
export const USUAL_RESULT: Readonly<Record<string, string>> = {
  Caries: 'Filling', SecondaryCaries: 'Filling', Chipped: 'Filling', FillingBroken: 'Filling', Erosion: 'Filling', Abrasion: 'Filling', Attrition: 'Filling',
  CervicalWear: 'Filling', CervicalAbrasion: 'Filling', CervicalFillingDecayed: 'Filling', ToothWear: 'Filling', Fracture: 'Crown',
  Abscess: 'RootCanalTreated', Infection: 'RootCanalTreated', Pulpitis: 'RootCanalTreated', WornToPulp: 'RootCanalTreated',
  Impacted: 'Missing', Supernumerary: 'Missing', NeedsExtraction: 'Missing', RetainedRoot: 'Missing', RootOnly: 'Missing',
}

const across = (right: number, left: number, count: number): string[] => {
  const n = Array.from({ length: count }, (_, i) => i + 1)
  return [...[...n].reverse().map((i) => `${String(right)}${String(i)}`), ...n.map((i) => `${String(left)}${String(i)}`)]
}
/** FDI rows as the clinician faces the patient. */
export const JAWS = { upper: across(1, 2, 8), upperMilk: across(5, 6, 5), lowerMilk: across(8, 7, 5), lower: across(4, 3, 8) }
export const isMilk = (toothCode: string): boolean => Number(toothCode.charAt(0)) > 4
