/** One service of the price list, and the box its price is typed in. */

import { memo, useState, type ChangeEvent, type KeyboardEvent } from 'react'

import { fullDate } from '../../shared/desk/format'
import { useT } from '../../shared/i18n/messages'
import { priceMessages } from './messages'
import { caretIn, changeDrafts, digitsOf, dotted, looksShort, vatInside, without, type PricedService } from './prices'

/** Enter and the arrows walk down the column of prices, as in a spreadsheet. */
function walk(e: KeyboardEvent<HTMLInputElement>): boolean {
  const step = { Enter: e.shiftKey ? -1 : 1, ArrowDown: 1, ArrowUp: -1 }[e.key]
  if (step === undefined) return false
  e.preventDefault()
  const all = [...(e.currentTarget.closest('table')?.querySelectorAll<HTMLInputElement>('input.k-price') ?? [])]
  all[all.indexOf(e.currentTarget) + step]?.focus()
  return true
}

interface PriceRowProps {
  service: PricedService
  /** What is typed and not saved; undefined for nothing. */
  typed: number | undefined
  /** The numbers of other services with this name. */
  sameAs: string | undefined
  onHistory: (service: PricedService) => void
}

export const PriceRow = memo(function PriceRow({ service: s, typed, sameAs, onHistory }: PriceRowProps) {
  const t = useT(priceMessages)
  // A price can be replaced, not taken away: an emptied box shows it again once left.
  const [emptied, setEmptied] = useState(false)
  const draft = typed === s.unitPriceVnd ? undefined : typed
  const price = draft ?? s.unitPriceVnd

  const change = (e: ChangeEvent<HTMLInputElement>) => {
    const box = e.currentTarget
    const digits = digitsOf(box.value)
    const after = box.value.slice(box.selectionStart ?? box.value.length).replace(/\D/g, '').length
    const text = digits === '' ? '' : dotted(Number(digits))
    const at = caretIn(text, after)
    box.value = text
    box.setSelectionRange(at, at)
    setEmptied(digits === '')
    changeDrafts((was) => (digits === '' || Number(digits) === s.unitPriceVnd ? without(was, s.id) : { ...was, [s.id]: Number(digits) }))
  }
  const press = (e: KeyboardEvent<HTMLInputElement>) => {
    if (walk(e) || e.key !== 'Escape') return
    setEmptied(false)
    changeDrafts((was) => without(was, s.id))
  }

  return (
    <tr data-testid="price-row" className={draft === undefined ? undefined : 'k-typed'}>
      <td>
        {s.name}
        <div className="k-sub k-num">{s.code}{sameAs !== undefined && <> <span className="k-flag" title={t('sameAs', { codes: sameAs })}>{t('sameName')}</span></>}</div>
      </td>
      <td className="k-sub">{t.value('per', s.toothScope)}</td>
      <td className="k-r">
        <input
          className="k-price" inputMode="numeric" autoComplete="off" placeholder={t('enter')} aria-label={t('priceOf', { name: [s.code, s.name].filter(Boolean).join(' ') })}
          value={emptied || price === null ? '' : dotted(price)} onChange={change} onKeyDown={press} onFocus={(e) => e.currentTarget.select()} onBlur={() => setEmptied(false)}
        />
        {draft !== undefined && looksShort(draft) && <div className="k-hint k-ask">{t('short')}</div>}
        {draft !== undefined && s.unitPriceVnd !== null && <div className="k-hint">{t('wasPrice', { price: dotted(s.unitPriceVnd) })}</div>}
        {draft === undefined && s.next !== null && <div className="k-hint">{t('next', { price: dotted(s.next.unitPriceVnd), day: fullDate(s.next.from) })}</div>}
      </td>
      <td className="k-r k-num" data-label={price === null ? undefined : t('col.vat')}>{price === null ? <span className="k-dim">{t('noPrice')}</span> : dotted(vatInside(price, s.vatRate))}</td>
      <td className="k-r">{s.hasHistory && <button type="button" className="k-link k-sub" onClick={() => onHistory(s)}>{t('history')}</button>}</td>
    </tr>
  )
})
