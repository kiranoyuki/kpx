import { useT } from '../i18n/messages'
import { deskMessages } from './messages'

interface Where { quantity: number; area: string | null; teeth: ReadonlyArray<{ toothCode: string; role: string | null }> }

/** Where a plan item is done and how many: "vùng 4 (38–34)", "3 cái", "#24 trụ, 25 nhịp". */
export function useItemWords() {
  const t = useT(deskMessages)
  return ({ quantity, area, teeth }: Where): string[] => [
    // With teeth, the number is how many teeth or surfaces, and those are named.
    ...(teeth.length === 0 && quantity > 1 ? [t('pieces', { n: quantity })] : []),
    ...(area === null ? [] : [t.value('area', area)]),
    ...(teeth.length === 0 ? [] : [`#${teeth.map((x) => (x.role === 'Abutment' || x.role === 'Pontic' ? `${x.toothCode} ${t(`part.${x.role}`)}` : x.toothCode)).join(', ')}`]),
  ]
}
