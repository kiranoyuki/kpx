import { Fragment } from 'react'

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

/** Each service of a trip, with the labo's items and what they cost. The only one is named above already. */
export function EachPrice({ prices, items }: { prices: readonly TripPrice[]; items: readonly LabOrderItem[] }) {
  const t = useT(labMessages)
  const words = useLabWords()
  const cost = (p: TripPrice) => <Cost of={{ costVnd: (p.priceVnd ?? 0) * p.units, notWritten: p.priceVnd === null ? 1 : 0 }} />
  return (
    <div className="k-eachprices">
      {items.map((item) => {
        const own = prices.filter((p) => p.procedureId === item.id)
        const name = items.length > 1 && words.itemsWords([item])
        const [only] = own
        if (only !== undefined && own.length === 1 && only.item === null) {
          const times = only.units > 1 && only.priceVnd !== null && <span className="k-num">{t(item.toothScope === 'Quantity' ? 'timesPiece' : 'times', { n: only.units, price: money(only.priceVnd) })}</span>
          return name === false ? <Fragment key={item.id}>{times}</Fragment> : <div key={item.id} className="k-eachprice"><span>{name}{times && <small>{times}</small>}</span>{cost(only)}</div>
        }
        if (only !== undefined && own.length === 1 && name === false) return <div key={item.id}>{words.product(only)}</div>
        return (
          <div key={item.id}>
            {name !== false && <div className="k-eachname">{name}</div>}
            {own.map((p, n) => <div key={n} className="k-eachprice"><span>{words.product(p)}</span>{cost(p)}</div>)}
          </div>
        )
      })}
    </div>
  )
}
