/**
 * What a finding can be. The list itself is data, `condition_type`: the
 * clinic's own names, what each means for the tooth, and whether it is
 * recorded on surfaces. Here are only the words the code decides by.
 */

/**
 * To treat · to watch · already restored · noted, nothing to do · no tooth
 * there. `v_tooth_chart` draws Fixed as existing work and the rest as findings.
 */
export type Layer = 'Care' | 'Watch' | 'Fixed' | 'Note' | 'Gone'

export interface ConditionType {
  code: string
  /** Vietnamese only, by decision (2026-12-26). */
  name: string
  layer: Layer
  bySurface: boolean
}

/** The one condition with a depth: S1 to S4 (`ck_cond_decay_level`). */
export const DECAY = 'Caries'

/** The new-finding statuses a chart entry may start in. */
export const CHARTABLE_STATUSES = ['Active', 'Monitoring'] as const

/** On the tooth now: not treated, not a mistake, and no later line in its place. */
export const isCurrentFinding = (status: string): boolean => (CHARTABLE_STATUSES as readonly string[]).includes(status)
