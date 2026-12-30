/** "Lịch sử giá": every price a service has had, who set it, and the ones still to come. */

import { App, Button, Modal } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { send, useClinic } from '../../shared/desk/api'
import { fullDate, money } from '../../shared/desk/format'
import { Waiting } from '../../shared/desk/parts'
import { refusalText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import { priceMessages } from './messages'
import type { PricedService } from './prices'

interface Entry { id: string; unitPriceVnd: number; from: string; setBy: string; state: 'Current' | 'Upcoming' | 'Past' | 'Corrected' | 'TakenBack' }

export function PriceHistory({ service: s, onClose }: { service: PricedService; onClose: () => void }) {
  const t = useT(priceMessages)
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const query = useClinic<{ prices: Entry[] }>(`/services/${s.id}/prices`)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const prices = query.data?.prices ?? []

  /** It stays on the list, marked: the price before it goes on. */
  const takeBack = async (from: string) => {
    setBusy(true)
    setProblem(null)
    try {
      await send(`/services/${s.id}/prices/take-back`, { from })
      await queryClient.invalidateQueries()
      void message.success(t('takenBack'))
    } catch (error) {
      setProblem(refusalText(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open className="k k-dialog" title={t('historyTitle')} onCancel={onClose} footer={<Button onClick={onClose}>{t('close')}</Button>}>
      <p className="k-intro">{t('historySub', { name: [s.name, s.code].filter(Boolean).join(', '), per: t.value('per', s.toothScope) })}</p>
      {query.data === undefined ? <Waiting query={query} /> : (
        <ol className="k-list k-pricelog">
          {prices.map((p, i) => {
            const before = prices.slice(i + 1).find((x) => x.state !== 'Corrected' && x.state !== 'TakenBack')
            return (
              <li key={p.id} className={p.state === 'Current' || p.state === 'Upcoming' ? undefined : 'k-dim'}>
                <span className="k-num">{t('fromDay', { day: fullDate(p.from) })}</span>
                <span>
                  {t(`state.${p.state}`)}<small>{p.setBy}</small>
                  {p.state === 'Upcoming' && <button type="button" className="k-link" disabled={busy} title={before === undefined ? t('takeBackNone') : t('takeBackWhy', { price: money(before.unitPriceVnd) })} onClick={() => void takeBack(p.from)}>{t('takeBack')}</button>}
                </span>
                <b className={p.state === 'Corrected' || p.state === 'TakenBack' ? 'k-num k-strike' : 'k-num'}>{money(p.unitPriceVnd)}</b>
              </li>
            )
          })}
        </ol>
      )}
      {problem !== null && <p className="k-notice k-red" role="alert">{problem}</p>}
    </Modal>
  )
}
