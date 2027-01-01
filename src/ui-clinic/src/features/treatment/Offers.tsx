/** The list "+ Thêm dịch vụ điều trị" opens on a row: every service of the clinic. Which one is for the condition is the doctor's to say. */

import { Button, Input } from 'antd'
import { useState } from 'react'

import { money } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { planMessages } from '../planning/messages'
import { findServices, type Service } from '../planning/services'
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

/** `onWindow`: the whole form, for what one press cannot say. */
export function Finder({ services, what, busy, onAdd, onWindow, onClose }: { services: readonly Service[]; what: string; busy: boolean; onAdd: (service: Service) => void; onWindow: () => void; onClose: () => void }) {
  const t = useT(treatMessages)
  const d = useT(deskMessages)
  const p = useT(planMessages)
  const [typed, setTyped] = useState('')
  const found = findServices(services, typed)
  const [first] = found
  return (
    <div className="k-finds" data-testid="find-service" onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <Input
        type="search" autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t('find', { n: services.length })} aria-label={t('findLabel')}
        // Kept from the window this may open: the same press would land on its close button.
        onPressEnter={(e) => { e.preventDefault(); if (typed.trim() !== '' && first !== undefined && !busy) onAdd(first) }}
      />
      {/* From its top again for each word typed. */}
      <div key={typed} role="group" aria-label={t('offers', { what })}>
        {found.map((s) => <Offer key={s.id} service={s} busy={busy} onAdd={onAdd} />)}
        {first === undefined && <p className="k-dim">{p('noService')}</p>}
      </div>
      <div className="k-row" style={{ justifyContent: 'space-between' }}><button type="button" className="k-link" onClick={onWindow}>{t('window')}</button><Button onClick={onClose}>{d('dialog.close')}</Button></div>
    </div>
  )
}
