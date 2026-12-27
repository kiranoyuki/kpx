/**
 * The clinic's conditions to choose one from: in their groups, or while
 * something is typed the ones that match, the closest first. Enter takes that one.
 */

import { Input } from 'antd'
import { useEffect, useRef, useState } from 'react'

import { useT } from '../../shared/i18n/messages'
import type { ConditionType } from './api'
import { choicesOf, searchChoices, type Choice } from './conditions'
import { recordMessages } from './recordMessages'
import { Badge } from './ToothDrawing'

const GROUPS = ['Tooth', 'Surface', 'Other'] as const

export function ConditionList({ types, chosen, onChoose, focus = false }: { types: readonly ConditionType[]; chosen: ReadonlySet<string>; onChoose: (choice: Choice) => void; focus?: boolean }) {
  const t = useT(recordMessages)
  const [typed, setTyped] = useState('')
  const searching = typed.trim() !== ''
  const box = useRef<HTMLDivElement>(null)
  // Opened on an entry that has a condition already: that one is in view.
  useEffect(() => {
    const on = box.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (box.current && on) box.current.scrollTop += on.getBoundingClientRect().top - box.current.getBoundingClientRect().top - box.current.clientHeight / 2
  }, [])
  const found = searchChoices(choicesOf(types), typed.trim())
  const first = found[0]
  const list = (choices: readonly Choice[]) => (
    <div>
      {choices.map((c) => (
        <button key={c.key} type="button" aria-pressed={chosen.has(c.key)} onClick={() => onChoose(c)}><Badge type={c.type}>{c.badge}</Badge><span>{c.name}</span></button>
      ))}
    </div>
  )
  return (
    <div className="k-conds">
      <Input
        type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t('findCondition')} aria-label={t('findCondition')} autoFocus={focus}
        onPressEnter={() => { if (searching && first !== undefined && !chosen.has(first.key)) onChoose(first) }}
      />
      <div className="k-condlist" ref={box} role="group" aria-label={t('state')}>
        {found.length === 0 && <p className="k-dim">{t('noCondition')}</p>}
        {searching ? <section>{list(found)}</section> : GROUPS.map((group) => {
          const choices = found.filter((c) => c.type.group === group)
          return choices.length > 0 && <section key={group}><h4>{t(`group.${group}`)}</h4>{list(choices)}</section>
        })}
      </div>
    </div>
  )
}
