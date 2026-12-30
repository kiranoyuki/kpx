/** What an order is for and where it stands, in the words of the screen. */

import { dayOf, todayHere } from '../../shared/desk/format'
import { ON_TEETH, useItemWords } from '../../shared/desk/useItemWords'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useT } from '../../shared/i18n/messages'
import { lastTrip, type LabOrder, type LabOrderItem } from './api'
import { labMessages } from './messages'
import type { PriceLine } from './prices'

export function useLabWords() {
  const t = useT(labMessages)
  const nameOf = useServiceName()
  const placesOf = useItemWords()

  const serviceWords = (i: LabOrderItem): string => [nameOf(i.service, i.serviceVi), i.material].filter(Boolean).join(', ')

  /** "Mão sứ full Zirconia, #11, 12": a service named once, with every place it is done on. */
  const itemsWords = (items: readonly LabOrderItem[]): string => {
    const byName = new Map<string, LabOrderItem[]>()
    for (const i of items) {
      const name = serviceWords(i)
      byName.set(name, [...(byName.get(name) ?? []), i])
    }
    return [...byName].map(([name, same]) => {
      const [first] = same
      const together = first !== undefined && ON_TEETH.includes(first.toothScope) ? placesOf({ ...first, teeth: same.flatMap((i) => i.teeth) }) : same.flatMap(placesOf)
      return [name, ...new Set(together)].join(', ')
    }).join('; ')
  }

  /** "Đang ở Labo An Phú, hẹn giao 26/12, trễ 4 ngày". For an order that is still open. */
  const where = (o: LabOrder): string =>
    t(o.state === 'Back' ? 'backFrom' : o.state === 'Late' ? 'atLabLate' : 'atLab', { lab: o.lab.name, date: dayOf(lastTrip(o).dueOn), n: o.daysLate })

  /** A service as a line to put a price on. */
  const line = (i: LabOrderItem, units: number): Pick<PriceLine, 'id' | 'label' | 'service' | 'place' | 'units' | 'per'> =>
    ({ id: i.id, label: itemsWords([i]), service: serviceWords(i), place: placesOf(i).join(', '), units, per: i.toothScope === 'Quantity' ? 'piece' : 'tooth' })

  return {
    itemsWords,
    line,
    where,
    work: (o: LabOrder): string => itemsWords(o.items),
    state: (o: LabOrder): string =>
      t(o.state === 'Out' && lastTrip(o).dueOn === todayHere() ? 'state.OutToday' : `state.${o.state}`, { n: o.daysLate, date: o.fittedOn === null ? '' : dayOf(o.fittedOn) }),
  }
}
