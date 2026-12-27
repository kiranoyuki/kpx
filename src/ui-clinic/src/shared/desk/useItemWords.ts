import { useT } from '../i18n/messages'
import { deskMessages } from './messages'

interface Where { quantity: number; area: string | null; toothScope: string; teeth: ReadonlyArray<{ toothCode: string; role: string | null }> }

/** Services done on teeth that are chosen; the others are done on a jaw, the whole mouth, or in pieces. */
export const ON_TEETH = ['SingleTooth', 'MultiTooth', 'Bridge']

/** Where a plan item is done and how many: "vùng 4 (38–34)", "3 cái", "#24 trụ, 25 nhịp". */
export function useItemWords() {
  const t = useT(deskMessages)
  return ({ quantity, area, toothScope, teeth }: Where): string[] => [
    ...(toothScope === 'Quantity' && quantity > 1 ? [t('pieces', { n: quantity })] : []),
    ...(area === null ? [] : [t.value('area', area)]),
    // A scaling knows which teeth it is for, but it is not done tooth by tooth.
    ...(teeth.length === 0 || !ON_TEETH.includes(toothScope) ? [] : [`#${teeth.map((x) => (x.role === 'Abutment' || x.role === 'Pontic' ? `${x.toothCode} ${t(`part.${x.role}`)}` : x.toothCode)).join(', ')}`]),
  ]
}
