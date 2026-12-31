/** "Kho vật tư": what is left, which lot goes first, and what to reorder. */

import { Button } from 'antd'
import { Link } from 'react-router-dom'

import { useClinic } from '../../shared/desk/api'
import { fullDate, shiftDay } from '../../shared/desk/format'
import { Empty, PageHead, Sheet, Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { stockMessages } from './deskMessages'
import { useStockForms } from './useStockForms'

interface Stock {
  today: string
  items: Array<{ id: string; name: string; unit: string; category: string; onHand: number; reorderAt: number; lots: Array<{ id: string; lotNumber: string; expiryDate: string; remaining: number }> }>
}

export function StockPage() {
  const t = useT(stockMessages)
  const query = useClinic<Stock>('/inventory')
  const forms = useStockForms()
  if (query.data === undefined) return <><PageHead title={t('title')} /><Waiting query={query} /></>
  const { today, items } = query.data
  const short = (i: Stock['items'][number]) => i.onHand <= i.reorderAt
  return (
    <>
      <PageHead title={t('title')}><Button type="primary" onClick={forms.add}>{t('add')}</Button></PageHead>
      <Sheet scroll>
        {items.length === 0 ? <Empty>{t('none')}</Empty> : (
          <table className="k-cards">
            <thead><tr><th>{t('item')}</th><th className="k-r">{t('onHand')}</th><th>{t('lots')}</th><th /></tr></thead>
            <tbody>
              {[...items].sort((a, b) => Number(short(b)) - Number(short(a))).map((i) => (
                <tr key={i.id} data-testid="stock-row">
                  <td><b>{i.name}</b><div className="k-sub">{t('min', { n: i.reorderAt, unit: i.unit })}</div></td>
                  <td className="k-r k-num" data-label={t('onHand')}><b>{i.onHand}</b> {i.unit}{short(i) && <div><span className={`k-flag${i.onHand > 0 ? '' : ' k-red'}`}>{t(i.onHand > 0 ? 'low' : 'out')}</span></div>}</td>
                  <td>
                    {i.lots.length === 0 ? <span className="k-dim">{t('noLots')}</span> : i.lots.map((l) => (
                      <div key={l.id} className="k-sub k-num">{t('lot', { lot: l.lotNumber, n: l.remaining, date: fullDate(l.expiryDate) })} {l.expiryDate < today ? <span className="k-flag k-red">{t('expired')}</span> : l.expiryDate < shiftDay(today, 30) && <span className="k-flag">{t('soon')}</span>}</div>
                    ))}
                  </td>
                  <td className="k-r"><div className="k-row" style={{ justifyContent: 'flex-end' }}>{i.onHand > 0 && <Button onClick={() => forms.use(i)}>{t('use')}</Button>}<Button onClick={() => forms.receive(i)}>{t('receive')}</Button><Button onClick={() => forms.edit(i)}>{t('edit')}</Button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Sheet>
      <p className="k-sub" style={{ marginTop: 12 }}><Link to="/inventory">{t('details')}</Link></p>
    </>
  )
}
