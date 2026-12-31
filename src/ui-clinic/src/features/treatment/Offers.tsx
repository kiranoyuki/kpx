/** The list "+ Thêm dịch vụ điều trị" opens on a row: what suits the condition, under its own heading, then every other service. */

import { Button, Input } from 'antd'
import { useState } from 'react'

import { money } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { planMessages } from '../planning/messages'
import { findServices, type Service } from '../planning/suggest'
import { treatMessages } from './messages'

function Offer({ service, busy, onAdd }: { service: Service; busy: boolean; onAdd: (service: Service) => void }) {
  const p = useT(planMessages)
  const nameOf = useServiceName()
  const seesMoney = useSeesMoney()
  return (
    <button type="button" className="k-offer" disabled={busy} onClick={() => onAdd(service)}>
      <i aria-hidden="true">+</i><span>{nameOf(service.name, service.nameVi)}</span>
      <small>{!seesMoney ? service.code : service.unitPriceVnd === null ? p('noPrice') : money(service.unitPriceVnd)}</small>
    </button>
  )
}

/** `suited`: what suits what is wrong (`need`, in words). `onWindow`: the whole form, for what one press cannot say. */
export function Finder({ suited, others, need, what, busy, onAdd, onWindow, onClose }: { suited: readonly Service[]; others: readonly Service[]; need: string; what: string; busy: boolean; onAdd: (service: Service) => void; onWindow: () => void; onClose: () => void }) {
  const t = useT(treatMessages)
  const d = useT(deskMessages)
  const p = useT(planMessages)
  const [typed, setTyped] = useState('')
  const [fit, rest] = [findServices(suited, typed), findServices(others, typed)]
  const first = fit[0] ?? rest[0]
  const offers = (list: readonly Service[]) => list.map((s) => <Offer key={s.id} service={s} busy={busy} onAdd={onAdd} />)
  return (
    <div className="k-finds" data-testid="find-service" onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <Input
        type="search" autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t('find', { n: suited.length + others.length })} aria-label={t('findLabel')}
        onPressEnter={() => { if (typed.trim() !== '' && first !== undefined && !busy) onAdd(first) }}
      />
      {/* From its top again for each word typed. */}
      <div key={typed} role="group" aria-label={t('offers', { what })}>
        {fit.length > 0 && <h3>{t('suits', { need })}</h3>}
        {offers(fit)}
        {fit.length > 0 && rest.length > 0 && <h3>{t('others')}</h3>}
        {offers(rest)}
        {first === undefined && <p className="k-dim">{p('noService')}</p>}
      </div>
      <div className="k-row" style={{ justifyContent: 'space-between' }}><button type="button" className="k-link" onClick={onWindow}>{t('window')}</button><Button onClick={onClose}>{d('dialog.close')}</Button></div>
    </div>
  )
}
