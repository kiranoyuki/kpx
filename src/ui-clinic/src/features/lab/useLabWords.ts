/** What an order is for and where it stands, in the words of the screen. */

import { dayOf, money, todayHere } from '../../shared/desk/format'
import { ON_TEETH, useItemWords } from '../../shared/desk/useItemWords'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useT } from '../../shared/i18n/messages'
import { lastTrip, type LabOrder, type LabOrderItem, type TripPrice } from './api'
import { labMessages } from './messages'
import type { ServiceLine } from './itemLines'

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

  /** A service, to put the labo's items beside. */
  const line = (i: LabOrderItem, units: number): ServiceLine =>
    ({ id: i.id, label: itemsWords([i]), service: serviceWords(i), place: placesOf(i).join(', '), units, per: i.toothScope === 'Quantity' ? 'piece' : 'tooth' })

  /** "Attach đơn, 2 attach × 250.000 đ": one of something says only its name, since its price stands beside it. */
  const product = (p: TripPrice): string => {
    const number = p.units === 1 ? '' : [p.units, p.unit].filter(Boolean).join(' ')
    return [p.item ?? t('noItemName'), number && (p.priceVnd === null ? number : `${number} × ${money(p.priceVnd)}`)].filter(Boolean).join(', ')
  }

  return {
    itemsWords,
    line,
    product,
    where,
    work: (o: LabOrder): string => itemsWords(o.items),
    state: (o: LabOrder): string =>
      t(o.state === 'Out' && lastTrip(o).dueOn === todayHere() ? 'state.OutToday' : `state.${o.state}`, { n: o.daysLate, date: o.fittedOn === null ? '' : dayOf(o.fittedOn) }),
  }
}
