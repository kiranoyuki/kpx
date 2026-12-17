/**
 * What a finding can be, and how the odontogram draws it. Mirrors the
 * `tooth_condition` CHECKs and `v_tooth_chart`'s layer split; nothing here
 * refuses on its own except `isWholeTooth`, which lets the API name the
 * `surfaces` field before `ck_cond_wholetooth_no_surfaces` would refuse.
 */

export const CONDITION_TYPES = [
  // pathology
  'Caries',
  'Fracture',
  'Attrition',
  'Erosion',
  'Abrasion',
  'Abscess',
  'Mobility',
  'Sensitivity',
  'Discolouration',
  // existing restoration
  'Filling',
  'Crown',
  'Veneer',
  'BridgeAbutment',
  'BridgePontic',
  'Implant',
  'RootCanalTreated',
  'Denture',
  // absence and eruption
  'Missing',
  'Unerupted',
  'Impacted',
  'Supernumerary',
] as const

export type ConditionType = (typeof CONDITION_TYPES)[number]

export const SEVERITIES = ['Mild', 'Moderate', 'Severe'] as const
export type Severity = (typeof SEVERITIES)[number]

export const CONDITION_STATUSES = ['Active', 'Monitoring', 'Resolved', 'EnteredInError'] as const
export type ConditionStatus = (typeof CONDITION_STATUSES)[number]

/** The new-finding statuses a chart entry may start in. */
export const CHARTABLE_STATUSES = ['Active', 'Monitoring'] as const satisfies readonly ConditionStatus[]

/** `ck_cond_wholetooth_no_surfaces` — these describe the whole tooth, never a surface. */
const WHOLE_TOOTH: ReadonlySet<ConditionType> = new Set<ConditionType>([
  'Missing',
  'Unerupted',
  'Impacted',
  'Supernumerary',
  'Implant',
  'Crown',
  'Denture',
  'RootCanalTreated',
  'BridgeAbutment',
  'BridgePontic',
  'Mobility',
])

export function isWholeTooth(type: ConditionType): boolean {
  return WHOLE_TOOTH.has(type)
}

/** `v_tooth_chart`'s split: work already in the mouth vs. something to treat. */
const EXISTING: ReadonlySet<ConditionType> = new Set<ConditionType>([
  'Filling',
  'Crown',
  'Veneer',
  'Implant',
  'RootCanalTreated',
  'Denture',
  'BridgeAbutment',
  'BridgePontic',
])

export type ChartLayer = 'existing' | 'finding'

export function layerOf(type: ConditionType): ChartLayer {
  return EXISTING.has(type) ? 'existing' : 'finding'
}
