import { useT } from '../../shared/i18n/messages'
import type { ChartFinding } from './api'
import { decayAt } from './conditions'
import { clinicalMessages } from './messages'
import { recordMessages } from './recordMessages'

type Said = Pick<ChartFinding, 'toothCode' | 'conditionName' | 'surfaces' | 'decayLevel' | 'grade' | 'severity'>

/** A finding in words: on its own ("Sâu răng S2 MO, phân loại 1"), or with its tooth inside a sentence. */
export function useFindingWords() {
  const t = useT(recordMessages)
  const c = useT(clinicalMessages)
  const state = (f: Said): string => {
    const what = [f.decayLevel === null ? f.conditionName : decayAt(f.decayLevel), f.surfaces].filter(Boolean).join(' ')
    // Entries from before Phân loại keep the words they were given.
    const how = f.grade !== null ? t('gradeIs', { grade: f.grade }) : f.severity !== null ? c.value('severity', f.severity).toLowerCase() : null
    return [what, how].filter(Boolean).join(', ')
  }
  return { state, onTooth: (f: Said): string => t('onTooth', { code: f.toothCode, what: state(f) }) }
}
