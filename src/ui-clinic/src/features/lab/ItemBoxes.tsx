import { Checkbox, Input, InputNumber, Select } from 'antd'

import { dayOf, money, typedSearch } from '../../shared/desk/format'
import { MoneyInput } from '../../shared/desk/MoneyInput'
import { useT } from '../../shared/i18n/messages'
import { useSetsLabPrices } from '../../shared/role/viewRole'
import type { LabPriceList } from './api'
import { givenOf, linesOf, priceOf, readChosen, totalOf, unitsOf, writeChosen, type Chosen, type ItemLine, type ServiceLine } from './itemLines'
import { labMessages } from './messages'

const OTHER = '+'
type At = Pick<LabPriceList, 'id' | 'name' | 'products'>

/**
 * The labo's items beside each service, with their number and price, and what
 * they come to. With `pick` the services are chosen here too. `bare`: one amount
 * for each service and no items, as for work made again. `lab` names the list
 * the items are from; `writtenFor`, when the lines do not follow another labo.
 * `value` and `onChange` come from the form item.
 */
export function ItemBoxes({ label, services, lab, writtenFor, pick = false, bare = false, value, onChange }: { label: string; services: readonly ServiceLine[]; lab?: At | undefined; writtenFor?: string; pick?: boolean; bare?: boolean; value?: string; onChange?: (value: string) => void }) {
  const t = useT(labMessages)
  const chosen = readChosen(value)
  const at = writtenFor ?? lab?.id
  const products = lab?.products ?? []
  const has = (s: ServiceLine) => chosen.on.some(([id]) => id === s.id)
  const linesAt = (s: ServiceLine) => linesOf(s, chosen, at, products)
  const givenAt = (s: ServiceLine) => givenOf(s, linesAt(s), products)
  const counted = pick ? services.filter(has) : services
  const total = totalOf(counted.flatMap(givenAt))
  /** What is on the screen is what was written, with this change. Null: not chosen any more. */
  const set = (change: ReadonlyMap<string, Chosen['on'][number] | null>) => {
    const on = services.flatMap((s): Chosen['on'] => {
      const now = change.get(s.id)
      if (now !== undefined) return now === null ? [] : [now]
      return has(s) ? [[s.id, chosen.on.find(([id]) => id === s.id)?.[1] == null ? null : linesAt(s)]] : []
    })
    onChange?.(writeChosen({ lab: at, on }))
  }
  const write = (of: readonly ServiceLine[], lines: ItemLine[]) => set(new Map(of.map((s) => [s.id, [s.id, lines]])))
  /** Those of the same service with nothing written yet. */
  const likeIt = (s: ServiceLine) => {
    const says = (x: ServiceLine) => givenAt(x).some((g) => g.item !== null || g.priceVnd !== null)
    return says(s) ? counted.filter((x) => x.id !== s.id && x.service === s.service && !says(x)) : []
  }
  const sameFor = (s: ServiceLine, lines: ItemLine[]) => {
    const same = likeIt(s)
    return same.length > 0 && <button type="button" className="k-link" onClick={() => write(same, lines)}>{t('sameFor', { places: same.map((x) => x.place).join(', ') })}</button>
  }
  if (services.length === 0) return null
  return (
    <div className="k-pricelines" role="group" aria-label={label}>
      {services.map((s) => {
        const lines = linesAt(s)
        const name = pick ? (
          <Checkbox checked={has(s)} disabled={s.note !== undefined} onChange={(e) => set(new Map([[s.id, e.target.checked ? [s.id, null] : null]]))}>
            {s.label}{s.note !== undefined && <small>{s.note}</small>}
          </Checkbox>
        ) : <span>{s.label}</span>
        if (bare) {
          return (
            <div key={s.id} className="k-priceline k-bare">
              {name}
              <div><Price label={s.label} line={lines[0] ?? { item: null, unit: null }} products={[]} onChange={(price) => write([s], [{ item: null, unit: null, price }])} /><div className="k-pricetip">{sameFor(s, lines)}</div></div>
            </div>
          )
        }
        return (
          <div key={s.id} className="k-priceline">
            {name}
            {(!pick || (has(s) && lab !== undefined)) && (
              <div className={pick ? 'k-itemlines k-in' : 'k-itemlines'}>
                {lines.length > 0 && <div className="k-itemline k-heads" aria-hidden="true"><span>{t('head.item')}</span><span>{t('head.number')}</span><span>{t('head.price')}</span><span>{t('head.sum')}</span></div>}
                {lines.map((l, k) => (
                  <Line key={k} service={s} line={l} lab={lab} onChange={(next) => write([s], lines.flatMap((x, n) => (n !== k ? [x] : next === null ? [] : [next])))} />
                ))}
                <div className="k-itemunder">
                  <button type="button" className="k-link" onClick={() => write([s], [...lines, { item: null, unit: null, units: 1 }])}>{t('addItem')}</button>
                  {sameFor(s, lines) || (s.last !== undefined && chosen.on.every(([id, own]) => id !== s.id || own === null) && <span className="k-dim">{t('asLast', { date: dayOf(s.last.sentOn) })}</span>)}
                </div>
              </div>
            )}
          </div>
        )
      })}
      {(pick || !bare || services.length > 1) && (
        <div className="k-pricesum">
          <span>{counted.length === 0 ? t('pickFirst') : pick && lab === undefined ? t('labFirst') : t('sumOf', { n: counted.length })}</span>
          {(!pick || lab !== undefined) && <span>{total.notWritten > 0 && <span className="k-flag">{t('notWritten', { n: total.notWritten })}</span>} <b className="k-num">{money(total.costVnd)}</b></span>}
        </div>
      )}
    </div>
  )
}

function Price({ label, line, products, onChange }: { label: string; line: ItemLine; products: At['products']; onChange: (price: number | null) => void }) {
  const t = useT(labMessages)
  const price = priceOf(line, products)
  return (
    <MoneyInput
      aria-label={t('priceOf', { work: label })} placeholder={t('noCostShort')} max={9_999_999_999} controls={false} className={price !== null && line.price === undefined ? 'k-filled' : ''}
      value={price} onChange={(v) => onChange(v === null || v === '' ? null : Number(v))}
    />
  )
}

/** One item: which, how many, and for how much each. Null from `onChange`: taken off. */
function Line({ service, line, lab, onChange }: { service: ServiceLine; line: ItemLine; lab: At | undefined; onChange: (next: ItemLine | null) => void }) {
  const t = useT(labMessages)
  const setsPrices = useSetsLabPrices()
  const products = lab?.products ?? []
  const work = [service.label, line.item].filter(Boolean).join(', ')
  const units = unitsOf(service, line)
  const price = priceOf(line, products)
  const typing = products.length === 0
  const name = <Input autoComplete="off" maxLength={100} value={line.item ?? ''} placeholder={t('itemName')} aria-label={t('itemNameFor', { work: service.label })} onChange={(e) => onChange({ ...line, item: e.target.value === '' ? null : e.target.value, other: true })} />
  const choose = (value: string | undefined) => {
    const product = products.find((p) => p.id === value)
    onChange(product === undefined ? { item: null, unit: null, units, ...(value === OTHER ? { other: true } : {}) } : { item: product.name, unit: product.unit })
  }
  return (
    <div className="k-itemline" data-testid="lab-item">
      <div>{typing ? name : (
        <Select
          aria-label={t('itemFor', { work: service.label })} placeholder={t('chooseItem')} popupMatchSelectWidth={false} allowClear={line.item !== null}
          value={line.other === true ? OTHER : products.find((p) => p.name === line.item)?.id ?? line.item}
          options={[...products.map((p) => ({ value: p.id, label: p.name, price: p.priceVnd === null ? '' : `${money(p.priceVnd)}${p.unit === null ? '' : `/${p.unit}`}` })), { value: OTHER, label: t('otherItem'), price: '' }]}
          optionRender={(o) => <span className="k-itemchoice"><span>{o.label}</span><span className="k-num k-dim">{o.data.price}</span></span>}
          showSearch={{ ...typedSearch, filterOption: (typed, o) => o?.value === OTHER || typedSearch.filterOption(typed, o) }} onChange={choose}
        />
      )}</div>
      <InputNumber min={1} max={999} precision={0} aria-label={t('numberOf', { work })} value={units} suffix={line.unit} onChange={(v) => onChange({ ...line, units: v ?? 1 })} />
      <Price label={work} line={line} products={products} onChange={(v) => onChange({ ...line, price: v })} />
      <span className="k-sum k-num">{price !== null && money(price * units)}</span>
      <button type="button" className="k-x" aria-label={t('dropItem', { work })} onClick={() => onChange(null)}>×</button>
      {line.other === true && (!typing || line.item !== null) && (
        <div className="k-itemother">
          {!typing && name}
          {setsPrices && lab !== undefined && <Checkbox checked={line.keep === true} onChange={(e) => onChange({ ...line, keep: e.target.checked })}>{t('keepOnList', { lab: lab.name })}</Checkbox>}
        </div>
      )}
    </div>
  )
}
