import { Checkbox } from 'antd'

import { dayOf, money } from '../../shared/desk/format'
import { MoneyInput } from '../../shared/desk/MoneyInput'
import { useT } from '../../shared/i18n/messages'
import { labMessages } from './messages'
import { priceOf, readChosen, sameWithout, totalOf, writeChosen, type PriceLine } from './prices'

/**
 * A price beside each service, and what they come to. With `pick` the services
 * are chosen here too. Without `priced` nobody is asked for a price: the doctor
 * does not see money. `value` and `onChange` come from the form item.
 */
export function PriceBoxes({ label, lines, pick = false, priced = true, value, onChange }: { label: string; lines: readonly PriceLine[]; pick?: boolean; priced?: boolean; value?: string; onChange?: (value: string) => void }) {
  const t = useT(labMessages)
  const chosen = readChosen(value)
  const set = (change: (next: Map<string, number | null | undefined>) => void) => {
    const next = new Map(chosen)
    change(next)
    onChange?.(writeChosen(next))
  }
  const counted = pick ? lines.filter((l) => chosen.has(l.id)) : lines
  const total = totalOf(counted, chosen)
  const tip = (l: PriceLine, price: number | null) => {
    const same = sameWithout(l, counted, chosen)
    return (
      <div className="k-pricetip">
        {l.units > 1 && <div>{price === null ? t(l.per === 'piece' ? 'onePiece' : 'oneTooth', { n: l.units }) : <>{t(l.per === 'piece' ? 'timesPieces' : 'timesTeeth', { n: l.units })} <b className="k-num">{money(price * l.units)}</b></>}</div>}
        {same.length > 0 ? <button type="button" className="k-link" onClick={() => set((next) => { for (const s of same) next.set(s.id, price) })}>{t('sameFor', { places: same.map((s) => s.place).join(', ') })}</button>
          : l.last !== undefined && chosen.get(l.id) === undefined && <span className="k-dim">{t('lastPrice', { date: dayOf(l.last.sentOn) })}</span>}
      </div>
    )
  }
  if (lines.length === 0) return null
  return (
    <div className="k-pricelines" role="group" aria-label={label}>
      {lines.map((l) => {
        const on = !pick || chosen.has(l.id)
        const price = priceOf(l, chosen)
        return (
          <div key={l.id} className={priced ? 'k-priceline' : 'k-priceline k-noprice'}>
            {pick ? (
              <Checkbox checked={on} disabled={l.note !== undefined} onChange={(e) => set((next) => { if (e.target.checked) next.set(l.id, undefined); else next.delete(l.id) })}>
                {l.label}{l.note !== undefined && <small>{l.note}</small>}
              </Checkbox>
            ) : <span>{l.label}</span>}
            {priced && on && (
              <div>
                <MoneyInput
                  aria-label={t(l.per === 'tooth' && l.units > 1 ? 'priceOfTooth' : 'priceOf', { work: l.label })} placeholder={t('noCostShort')} max={9_999_999_999} controls={false}
                  className={price !== null && chosen.get(l.id) === undefined ? 'k-filled' : ''} suffix={l.units > 1 ? t(l.per === 'piece' ? 'perPiece' : 'perTooth') : 'đ'}
                  value={price} onChange={(v) => set((next) => { next.set(l.id, v === null || v === '' ? null : Number(v)) })}
                />
                {tip(l, price)}
              </div>
            )}
          </div>
        )
      })}
      {priced && (pick || lines.length > 1) && (
        <div className="k-pricesum">
          <span>{counted.length === 0 ? t('pickFirst') : t('sumOf', { n: counted.length })}</span>
          <span>{total.notWritten > 0 && <span className="k-flag">{t('notWritten', { n: total.notWritten })}</span>} <b className="k-num">{money(total.costVnd)}</b></span>
        </div>
      )}
    </div>
  )
}
