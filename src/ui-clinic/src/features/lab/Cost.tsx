import { money } from '../../shared/desk/format'
import { useT } from '../../shared/i18n/messages'
import type { LabOrderItem, TripPrice } from './api'
import { labMessages } from './messages'
import { useLabWords } from './useLabWords'

/** What is written down so far, and that something is not: with `count`, how many prices. */
export function Cost({ of: { costVnd, notWritten }, count = false }: { of: { costVnd: number; notWritten: number }; count?: boolean }) {
  const t = useT(labMessages)
  if (notWritten === 0) return <span className="k-num">{money(costVnd)}</span>
  return (
    <span className="k-cost">
      {costVnd > 0 && <span className="k-num">{money(costVnd)}</span>}
      {(costVnd === 0 || count) && <span className="k-flag">{count && costVnd > 0 ? t('notWritten', { n: notWritten }) : t('noCostShort')}</span>}
    </span>
  )
}

/** One service of a trip and what it costs; the only one is named above, and says just how its price is multiplied. */
export function PriceLine({ price, items }: { price: TripPrice; items: readonly LabOrderItem[] }) {
  const t = useT(labMessages)
  const words = useLabWords()
  const item = items.find((i) => i.id === price.procedureId)
  if (item === undefined) return null
  const times = price.units > 1 && price.priceVnd !== null && <span className="k-num">{t(item.toothScope === 'Quantity' ? 'timesPiece' : 'times', { n: price.units, price: money(price.priceVnd) })}</span>
  if (items.length === 1) return times
  return (
    <div className="k-eachprice">
      <span>{words.itemsWords([item])}{times && <small>{times}</small>}</span>
      <Cost of={{ costVnd: (price.priceVnd ?? 0) * price.units, notWritten: price.priceVnd === null ? 1 : 0 }} />
    </div>
  )
}
