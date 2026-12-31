/**
 * The clinic's chairs, changed where they are listed: another one typed in under the
 * last, as a card is added in Trello, and a chair's own row opened to rename or remove it.
 */

import { App, Button, Input, type InputRef } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'

import { Icon } from '../../shared/components/Icon'
import { read, remove, send } from '../../shared/desk/api'
import { deskMessages } from '../../shared/desk/messages'
import { reloadThen } from '../../shared/desk/reload'
import { refusalText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import { chairMessages } from './chairMessages'

/** A name in a box, and what to do with it. Esc closes it, as × does. */
function NameLine({ start, placeholder, ok, save, close, children }: {
  start: string
  placeholder?: string
  ok: string
  /** Throws what the API refuses, which is said under the box. */
  save: (name: string) => Promise<void>
  close: () => void
  children?: ReactNode
}) {
  const t = useT(chairMessages)
  const d = useT(deskMessages)
  const input = useRef<InputRef>(null)
  const [name, setName] = useState(start)
  const [wrong, setWrong] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => { input.current?.focus({ cursor: 'all' }) }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    input.current?.focus()
    if (name.trim() === '') { setWrong(d('dialog.required')); return }
    setSaving(true)
    setWrong(null)
    try {
      await save(name)
      // The next one may already be half typed.
      setName((now) => (now === name ? start : now))
    } catch (error) {
      setWrong(refusalText(error))
    } finally {
      setSaving(false)
    }
  }
  return (
    <form className="k-chairform" noValidate onSubmit={(e) => void submit(e)} onKeyDown={(e: KeyboardEvent) => { if (e.key === 'Escape') close() }}>
      <Input
        ref={input} value={name} maxLength={40} autoComplete="off" aria-label={t('name')} placeholder={placeholder} {...(wrong === null ? {} : { status: 'error' as const })}
        onChange={(e) => { setName(e.target.value); setWrong(null) }}
      />
      <Button type="primary" htmlType="submit" loading={saving}>{ok}</Button>
      <Button type="text" className="k-x" aria-label={d('dialog.close')} title={d('dialog.close')} onClick={close}><Icon name="close" /></Button>
      {children}
      {wrong !== null && <p className="k-bad" role="alert">{wrong}</p>}
    </form>
  )
}

/** "+ Thêm ghế". The box stays for the next chair; pressing elsewhere closes it while nothing is typed. */
export function AddChair({ open, show, close, leave, added }: {
  open: boolean
  show: () => void
  close: () => void
  /** Closed by going on to something else, which keeps the keyboard. */
  leave: () => void
  added: (id: string) => void
}) {
  const t = useT(chairMessages)
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const row = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (!open) return
    const elsewhere = (e: MouseEvent) => {
      if (!row.current?.contains(e.target as Node) && row.current?.querySelector('input')?.value.trim() === '') leave()
    }
    // On the way down, so the press that opened the box is already past.
    document.addEventListener('click', elsewhere, true)
    return () => document.removeEventListener('click', elsewhere, true)
  }, [open, leave])

  const save = async (name: string) => {
    const { id } = await send<{ id: string }>('/chairs', { name })
    await reloadThen(queryClient, () => added(id))
    void message.success(t('added', { name: name.trim() }))
  }
  return (
    <li className="k-chairadd" ref={row}>
      {open
        ? <NameLine start="" placeholder={t('type')} ok={t('add')} save={save} close={close} />
        : <button type="button" data-chair="new" onClick={show}><Icon name="plus" />{t('add')}</button>}
    </li>
  )
}

/** One chair's row, opened. `sits` is who is in it now: until they are out it cannot go. */
export function EditChair({ chair, sits, close, renamed, removed }: {
  chair: { id: string; name: string }
  sits: string | undefined
  close: () => void
  renamed: () => void
  /** With the bookings today that have no chair now. */
  removed: (today: number) => void
}) {
  const t = useT(chairMessages)
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const [ahead, setAhead] = useState<{ today: number; later: number } | null>(null)
  const [wrong, setWrong] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setWrong(null)
    try {
      await work()
    } catch (error) {
      setWrong(refusalText(error))
    } finally {
      setBusy(false)
    }
  }
  const rename = async (name: string) => {
    await send(`/chairs/${chair.id}`, { name })
    await reloadThen(queryClient, renamed)
    void message.success(t('renamed', { was: chair.name, name: name.trim() }))
  }
  const gone = (today: number) => run(async () => {
    const { moved } = await remove<{ moved: number }>(`/chairs/${chair.id}`)
    await reloadThen(queryClient, () => removed(today))
    void message.success(`${t('removed', { chair: chair.name })}${moved > 0 ? ` ${t('left', { n: moved })}` : ''}`)
  })
  const refused = wrong !== null && <p className="k-bad" role="alert">{wrong}</p>

  if (ahead !== null) {
    const split = [ahead.today > 0 && t('today', { n: ahead.today }), ahead.later > 0 && t('later', { n: ahead.later })].filter(Boolean).join(', ')
    return (
      <li className="k-chairopen" data-testid="chair-today" onKeyDown={(e) => { if (e.key === 'Escape') setAhead(null) }}>
        <div className="k-chairform" role="group" aria-label={t('ask', { chair: chair.name })}>
          <span><b>{t('ask', { chair: chair.name })}</b> {split === '' ? t('nothingBooked') : t('booked', { n: ahead.today + ahead.later, split })}</span>
          <div className="k-row">
            <Button autoFocus onClick={() => setAhead(null)}>{t('keep')}</Button>
            <Button type="primary" danger loading={busy} onClick={() => void gone(ahead.today)}>{t('remove')}</Button>
          </div>
          {refused}
        </div>
      </li>
    )
  }
  return (
    <li className="k-chairopen" data-testid="chair-today">
      <NameLine start={chair.name} ok={t('save')} save={rename} close={close}>
        <div className="k-row">
          {sits !== undefined && <span className="k-sub">{t('sits', { patient: sits })}</span>}
          <Button danger disabled={sits !== undefined} loading={busy} onClick={() => void run(async () => setAhead(await read(`/chairs/${chair.id}/bookings`)))}>{t('remove')}</Button>
        </div>
        {refused}
      </NameLine>
    </li>
  )
}
