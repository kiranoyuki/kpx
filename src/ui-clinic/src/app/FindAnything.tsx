/**
 * "Tìm bệnh nhân hoặc trang", from any page: by its button in the top bar or Ctrl K.
 * Before anything is typed it offers who is in the clinic now. Only for the roles that
 * see the list of patients (`decisions.md`, 2026-12-25).
 */

import { Input, Modal } from 'antd'
import { useEffect, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'

import { Icon } from '../shared/components/Icon'
import { usePatientList } from '../shared/desk/api'
import { patientFinder, phoneOf, plain } from '../shared/desk/format'
import { HereLabel } from '../shared/desk/Here'
import { leaving } from '../shared/desk/leaving'
import { useT } from '../shared/i18n/messages'
import { canOpen, useViewRole } from '../shared/role/viewRole'
import { shellMessages } from './messages'
import { NAV } from './places'

const MOST = 8
const KEY = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'
const inView = (line: HTMLElement | null): void => line?.scrollIntoView?.({ block: 'nearest' })
/** A window being filled in is not left by a shortcut. */
const windowOpen = (): boolean => [...document.querySelectorAll('[role="dialog"]')].some((x) => x.getClientRects().length > 0)

export function FindAnything() {
  const t = useT(shellMessages)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const pressed = (e: globalThis.KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      if (!windowOpen()) setOpen(true)
    }
    document.addEventListener('keydown', pressed)
    return () => document.removeEventListener('keydown', pressed)
  }, [])
  return (
    <>
      <button type="button" className="k-find" onClick={() => setOpen(true)}><Icon name="search" /><span>{t('find')}</span><kbd aria-hidden="true">{KEY}</kbd></button>
      <Modal className="k-dialog k-finder" open={open} onCancel={() => setOpen(false)} footer={null} closable={false} destroyOnHidden width={560} aria-label={t('find')}>
        <Finder onClose={() => setOpen(false)} />
      </Modal>
    </>
  )
}

function Finder({ onClose }: { onClose: () => void }) {
  const t = useT(shellMessages)
  const role = useViewRole()
  const navigate = useNavigate()
  const patients = usePatientList().data?.patients
  const [typed, setTyped] = useState('')
  const [at, setAt] = useState(0)

  const wanted = plain(typed.trim())
  const found = (patients ?? []).filter(wanted === '' ? (p) => p.here !== null : patientFinder(typed)).slice(0, MOST)
  const pages = NAV.filter(({ to, label }) => canOpen(role, to) && plain(t(label)).includes(wanted))
  const lines = [
    ...found.map((p) => ({ to: `/patients/${p.id}`, icon: 'account' as const, name: p.fullName, more: <><small className="k-num">{phoneOf(p.phone)}</small><HereLabel lane={p.here?.lane} /></> })),
    ...pages.map((p) => ({ to: p.to, icon: p.icon, name: t(p.label), more: null })),
  ]
  const go = (to: string) => {
    onClose()
    leaving(() => void navigate(to))
  }
  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step !== undefined && lines.length > 0) {
      e.preventDefault()
      setAt((at + step + lines.length) % lines.length)
    }
    const line = lines[at]
    if (e.key === 'Enter' && line !== undefined) go(line.to)
  }
  return (
    <>
      <Input
        autoFocus size="large" variant="borderless" prefix={<Icon name="search" />} value={typed} placeholder={t('findHow')}
        role="combobox" aria-label={t('find')} aria-expanded aria-controls="k-found" aria-activedescendant={lines[at] === undefined ? undefined : `k-found-${String(at)}`}
        onChange={(e) => { setTyped(e.target.value); setAt(0) }} onKeyDown={onKey}
      />
      <ul id="k-found" role="listbox" aria-label={t('find')}>
        {lines.map((x, i) => (
          <li key={x.to} ref={i === at ? inView : undefined} id={`k-found-${String(i)}`} role="option" aria-selected={i === at} onMouseMove={() => { if (i !== at) setAt(i) }} onClick={() => go(x.to)}>
            <Icon name={x.icon} /><b>{x.name}</b>{x.more}
          </li>
        ))}
      </ul>
      {lines.length === 0 && <p className="k-empty">{t(patients === undefined ? 'finding' : 'foundNone')}</p>}
    </>
  )
}
