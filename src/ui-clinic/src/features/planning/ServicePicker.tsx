/**
 * The clinic's services to choose one from: in their groups, what suits the
 * chosen teeth first, or by typing part of a name or a number.
 */

import { Checkbox, Input } from 'antd'
import { useState } from 'react'

import { plain } from '../../shared/desk/format'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useT } from '../../shared/i18n/messages'
import { planMessages } from './messages'
import { byTooth, type Picked } from './pick'
import { fits, type Service } from './suggest'

const GROUPS = ['Exam', 'Perio', 'Filling', 'Endodontic', 'Extraction', 'Child', 'Crown', 'Implant', 'Denture', 'Orthodontic', 'Bite', 'Whitening', 'Imaging'] as const

interface ServicePickerProps {
  services: readonly Service[]
  suggested: readonly Service[]
  /** Where the list opens when nothing is suggested. */
  start: (typeof GROUPS)[number]
  picked: Picked
  onPick: (picked: Picked) => void
}

export function ServicePicker({ services, suggested, start, picked, onPick }: ServicePickerProps) {
  const t = useT(planMessages)
  const nameOf = useServiceName()
  const [typed, setTyped] = useState('')
  const [all, setAll] = useState(false)

  const usable = services.filter((s) => picked.teeth.length === 0 || all || (byTooth(s) && picked.teeth.every((code) => fits(s, code))))
  const groups = [{ key: 'Suggested', list: suggested }, ...GROUPS.map((key) => ({ key, list: usable.filter((s) => s.group === key) }))].filter((g) => g.list.length > 0)
  const words = plain(typed).split(/\s+/).filter(Boolean)
  const group = groups.find((g) => g.key === picked.group) ?? (suggested.length > 0 ? groups[0] : groups.find((g) => g.key === start) ?? groups[0])
  const list = words.length === 0 ? group?.list ?? [] : usable.filter((s) => { const text = plain(`${s.code ?? ''} ${s.name} ${s.nameVi ?? ''}`); return words.every((w) => text.includes(w)) })
  const choose = (s: Service) => onPick({ ...picked, serviceId: s.id, areas: [] })

  return (
    <div className="k-svc">
      <div className="k-svcgroups" role="group" aria-label={t('groups')}>
        {groups.map(({ key, list: { length } }) => (
          <button key={key} type="button" aria-pressed={words.length === 0 && key === group?.key} onClick={() => { setTyped(''); onPick({ ...picked, group: key }) }}>{t.value('group', key)} <small>{length}</small></button>
        ))}
      </div>
      <div className="k-svclist">
        <Input
          type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t('findService', { n: usable.length })} aria-label={t('findServiceLabel')}
          onPressEnter={() => { if (words.length > 0 && list[0] !== undefined) choose(list[0]) }}
        />
        {/* A new list for each group, so it starts at its top. */}
        <div key={words.length > 0 ? 'found' : group?.key} className="k-svcrows" role="group" aria-label={t('service')}>
          {list.map((s) => (
            <button key={s.id} type="button" aria-pressed={s.id === picked.serviceId} onClick={() => choose(s)}>
              <span>{nameOf(s.name, s.nameVi)}</span><small>{[s.code, t.value('scope', s.toothScope), s.isSpecial && t('special').toLowerCase()].filter(Boolean).join(', ')}</small>
            </button>
          ))}
          {list.length === 0 && <p className="k-dim">{t('noService')}</p>}
        </div>
        {picked.teeth.length > 0 && <Checkbox checked={all} onChange={(e) => setAll(e.target.checked)}>{t('showAll')}</Checkbox>}
      </div>
    </div>
  )
}
