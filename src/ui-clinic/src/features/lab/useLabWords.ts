/** What an order is for and where it stands, in the words of the screen. */

import { dayOf, todayHere } from '../../shared/desk/format'
import { ON_TEETH, useItemWords } from '../../shared/desk/useItemWords'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useT } from '../../shared/i18n/messages'
import { lastTrip, type LabOrder, type LabOrderItem } from './api'
import { labMessages } from './messages'

export function useLabWords() {
  const t = useT(labMessages)
  const nameOf = useServiceName()
  const where = useItemWords()

  /** "Mão sứ full Zirconia, #11, 12": a service named once, with every place it is done on. */
  const itemsWords = (items: readonly LabOrderItem[]): string => {
    const byName = new Map<string, LabOrderItem[]>()
    for (const i of items) {
      const name = [nameOf(i.service, i.serviceVi), i.material].filter(Boolean).join(', ')
      byName.set(name, [...(byName.get(name) ?? []), i])
    }
    return [...byName].map(([name, same]) => {
      const [first] = same
      const together = first !== undefined && ON_TEETH.includes(first.toothScope) ? where({ ...first, teeth: same.flatMap((i) => i.teeth) }) : same.flatMap(where)
      return [name, ...new Set(together)].join(', ')
    }).join('; ')
  }

  return {
    itemsWords,
    work: (o: LabOrder): string => itemsWords(o.items),
    state: (o: LabOrder): string =>
      t(o.state === 'Out' && lastTrip(o).dueOn === todayHere() ? 'state.OutToday' : `state.${o.state}`, { n: o.daysLate, date: o.fittedOn === null ? '' : dayOf(o.fittedOn) }),
  }
}
