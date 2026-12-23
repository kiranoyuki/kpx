import { useT } from '../../shared/i18n/messages'
import { clinicalMessages } from './messages'
import { recordMessages } from './recordMessages'

type Said = { toothCode: string; conditionType: string; surfaces: string | null; severity: string | null }

/** A finding in words: on its own ("Sâu răng O, trung bình"), or with its tooth inside a sentence. */
export function useFindingWords() {
  const t = useT(recordMessages)
  const c = useT(clinicalMessages)
  const state = (f: Said): string => {
    const what = [c.value('condition', f.conditionType), f.surfaces].filter(Boolean).join(' ')
    return f.severity === null ? what : `${what}, ${c.value('severity', f.severity).toLowerCase()}`
  }
  return { state, onTooth: (f: Said): string => { const s = state(f); return t('onTooth', { code: f.toothCode, what: s.charAt(0).toLowerCase() + s.slice(1) }) } }
}
