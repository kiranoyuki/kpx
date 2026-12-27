/** What can be recorded on a tooth, as a list to choose from. */

import { typedSearch } from '../../shared/desk/format'
import type { ConditionType } from './api'

/** The one condition with a depth, S1 to S4. */
export const DECAY = 'Caries'
/** Decay with its depth goes by its own name on the clinic's list, not "Răng sâu". */
export const decayAt = (level: number): string => `Sâu răng S${String(level)}`

/** One entry in the list to choose from. S1 to S4 are entries of their own. */
export interface Choice { key: string; type: ConditionType; level: number | null; name: string; badge: string | null }

/** An entry's place in the list, also of a line on record or in an exam. */
export const entryKey = (conditionType: string, level: number | null): string => (level === null ? conditionType : `${conditionType}-${String(level)}`)

export function choicesOf(types: readonly ConditionType[]): Choice[] {
  return types.filter((type) => type.offered).flatMap((type) => [
    { key: type.value, type, level: null, name: type.name, badge: type.badge },
    ...(type.value === DECAY ? [1, 2, 3, 4].map((level) => ({ key: entryKey(type.value, level), type, level, name: decayAt(level), badge: `S${String(level)}` })) : []),
  ])
}

/** What an entry on record was chosen as, also when it is no longer offered. */
export function choiceOf(types: readonly ConditionType[], f: { conditionType: string; decayLevel: number | null }): Choice | null {
  const type = types.find((one) => one.value === f.conditionType)
  if (type === undefined) return null
  return choicesOf([{ ...type, offered: true }]).find((c) => c.level === f.decayLevel) ?? null
}

/** The entries that match what is typed, by name, letters or other words, the closest first. */
export function searchChoices(choices: readonly Choice[], typed: string): Choice[] {
  const option = (c: Choice) => ({ label: c.name, search: `${c.badge ?? ''} ${c.type.searchWords ?? ''}` })
  return choices.filter((c) => typedSearch.filterOption(typed, option(c))).sort((a, b) => typedSearch.filterSort(option(a), option(b), { searchValue: typed }))
}
