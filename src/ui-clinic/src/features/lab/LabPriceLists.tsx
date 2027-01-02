/** "Bảng giá labo": what each labo makes and what it asks for it. A line is changed where it stands. */

import { App, Button, Input } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type KeyboardEvent } from 'react'
import { useSearchParams } from 'react-router-dom'

import { remove, send, useClinic } from '../../shared/desk/api'
import { useAsk } from '../../shared/desk/entry'
import { money, phoneOf, plain } from '../../shared/desk/format'
import { MoneyInput } from '../../shared/desk/MoneyInput'
import { Empty, Waiting } from '../../shared/desk/parts'
import { refusalText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import type { LabPriceList, LabProduct } from './api'
import { listMessages } from './listMessages'
import { labMessages } from './messages'
import { useLabForms } from './useLabForms'

const NEW = 'new'
/** Offered while typing; any other word is as good. */
const UNITS = ['răng', 'khung', 'hàm', 'cái', 'attach', 'khay']
/** A list longer than this has a search box. */
const LONG = 8
/** The line being typed. `id` is `NEW` for one that is not on the list yet. */
type Draft = LabProduct
const blank = (): Draft => ({ id: NEW, name: '', unit: null, priceVnd: null, note: null })

export function LabPriceLists() {
  const query = useClinic<{ labs: LabPriceList[] }>('/labs/products')
  return query.data === undefined ? <Waiting query={query} /> : <Lists labs={query.data.labs} />
}

function Lists({ labs }: { labs: readonly LabPriceList[] }) {
  const t = useT(listMessages)
  const l = useT(labMessages)
  const ask = useAsk()
  const forms = useLabForms()
  const { message, modal } = App.useApp()
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const [typed, setTyped] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  /** The line just added or changed. */
  const [fresh, setFresh] = useState<string | null>(null)
  /** Counts the lines opened, so that each starts with the cursor in its first box. */
  const [turn, setTurn] = useState(0)
  const saving = useRef(false)
  const lab = labs.find((x) => x.id === params.get('lab')) ?? labs[0]

  const show = (labId: string | undefined) => { setDraft(null); setFresh(null); setProblem(null); setTyped(''); setParams(labId === undefined ? {} : { lab: labId }, { replace: true }) }
  const open = (next: Draft | null) => { setDraft(next); setTurn((n) => n + 1); setProblem(null); if (next?.id === NEW) setTyped('') }
  /** What was done, and a way to undo it. */
  const said = (words: string, undo?: () => Promise<unknown>) => void message.success(undo === undefined ? words : {
    duration: 7, content: <>{words} <button type="button" className="k-link" onClick={() => { message.destroy(); void act(undo) }}>{t('undo')}</button></>,
  })
  const act = async (what: () => Promise<unknown>): Promise<boolean> => {
    try {
      await what()
      await queryClient.invalidateQueries()
      return true
    } catch (error) {
      void message.error(refusalText(error))
      return false
    }
  }

  /** Saves the line that is open, if there is one. False: it is refused, and stays open. */
  const save = async ({ next }: { next: boolean }): Promise<boolean> => {
    if (draft === null || lab === undefined) return true
    const { id, ...words } = draft
    const name = words.name.trim()
    if (id === NEW && name === '' && words.unit === null && words.priceVnd === null && words.note === null && !next) return true
    if (name === '') { setProblem(t('noName')); return false }
    if (saving.current) return false
    saving.current = true
    try {
      const made = await send<{ id: string }>(id === NEW ? `/labs/${lab.id}/products` : `/lab-products/${id}`, words)
      await queryClient.invalidateQueries()
      setFresh(made.id)
      open(id === NEW && next ? blank() : null)
      said(t(id === NEW ? 'added' : 'saved', { name }))
      return true
    } catch (error) {
      setProblem(refusalText(error))
      return false
    } finally {
      saving.current = false
    }
  }
  const openAfterSaving = async (next: Draft) => { if (await save({ next: false })) { setFresh(null); open(next) } }
  const drop = async (p: LabProduct) => {
    if (!await act(() => send('/lab-products/remove', { productIds: [p.id] }))) return
    if (draft?.id === p.id) open(null)
    said(t('dropped', { name: p.name }), () => send(`/lab-products/${p.id}/restore`))
  }
  const copy = (into: LabPriceList) => ask({
    title: t('copyInto', { lab: into.name }), ok: t('copyOk'), intro: t('copyIntro', { lab: into.name }),
    fields: [{ kind: 'select', name: 'fromLabId', label: t('copyFrom'), options: sources.map((x) => ({ value: x.id, label: t('labWith', { lab: x.name, n: x.products.length }) })), value: sources.length === 1 ? sources[0]?.id : undefined }],
    submit: (v) => send(`/labs/${into.id}/products/copy`, v),
    then: (made) => {
      const { added } = made as { added: string[] }
      said(t('copied', { n: added.length }), added.length === 0 ? undefined : () => send('/lab-products/remove', { productIds: added }))
    },
  })
  const dropLab = (gone: LabPriceList) => {
    if (gone.open > 0) return modal.info({ title: t('labKept', { lab: gone.name }), content: t('labKeptWhy', { n: gone.open }), okText: t('close') })
    return modal.confirm({
      title: t('dropLabAsk', { lab: gone.name }), content: `${gone.products.length === 0 ? '' : `${t('dropLabList', { n: gone.products.length })} `}${t('dropLabWhy')}`, okText: t('dropLab'), okButtonProps: { danger: true }, cancelText: t('close'),
      onOk: async () => {
        if (!await act(() => remove(`/labs/${gone.id}`))) return
        show(undefined)
        said(t('dropped', { name: gone.name }), () => send(`/labs/${gone.id}/restore`))
      },
    })
  }

  const sources = labs.filter((x) => x.id !== lab?.id && x.products.length > 0)
  const shown = (lab?.products ?? []).filter((p) => plain(`${p.name} ${p.note ?? ''}`).includes(plain(typed.trim())))
  const line = draft !== null && (
    <EditedLine key={turn} draft={draft} problem={problem} onChange={(next) => { setDraft(next); setProblem(null) }} onSave={() => void save({ next: true })} onClose={() => open(null)} onDrop={draft.id === NEW ? undefined : () => { const p = lab?.products.find((x) => x.id === draft.id); if (p !== undefined) void drop(p) }} />
  )
  return (
    <div className="k-pricegrid">
      <div className="k-svcgroups" role="group" aria-label={t('labs')}>
        {labs.map((x) => <button key={x.id} type="button" aria-pressed={x.id === lab?.id} onClick={() => show(x.id)}><span>{x.name}</span> <small>{x.products.length}</small></button>)}
        {labs.length > 0 && <hr />}
        <button type="button" className="k-plus" onClick={() => forms.saveLab(undefined, show)}>+ {l('addLab')}</button>
      </div>
      <section className="k-sheet">
        {lab === undefined ? <Empty>{t('noLabs')}</Empty> : (
          <>
            <header>
              <div><h2>{lab.name}</h2>{lab.phone !== null && <span className="k-sub k-num">{phoneOf(lab.phone)}</span>}</div>
              <div className="k-row" style={{ gap: '4px 16px' }}>
                <button type="button" className="k-link" aria-label={l('editLabOf', { lab: lab.name })} onClick={() => forms.saveLab(lab)}>{l('change')}</button>
                <button type="button" className="k-link k-bad" onClick={() => dropLab(lab)}>{t('dropLab')}</button>
              </div>
            </header>
            {lab.products.length > LONG && <div className="k-labfind"><Input type="search" allowClear value={typed} onChange={(e) => { open(null); setTyped(e.target.value) }} placeholder={t('find')} aria-label={t('find')} /></div>}
            {lab.products.length === 0 && draft === null ? <Empty>{t('none', { lab: lab.name })}</Empty> : (
              <table className="k-labitems">
                <thead><tr><th>{t('name')}</th><th>{t('unit')}</th><th className="k-r">{t('price')}</th><th>{t('note')}</th><th><span className="k-sr">{t('more')}</span></th></tr></thead>
                <tbody>
                  {shown.map((p) => (draft?.id === p.id ? line : (
                    // The name is the button; the rest of the line is a larger place to press.
                    <tr key={p.id} className={`k-line${fresh === p.id ? ' k-fresh' : ''}`} data-testid="lab-product" onClick={() => void openAfterSaving(p)}>
                      <td><button type="button" aria-label={t('editOf', { name: p.name })}>{p.name}</button></td>
                      <td>{p.unit}</td>
                      <td className="k-r">{p.priceVnd === null ? <span className="k-flag">{t('noPrice')}</span> : <span className="k-num">{money(p.priceVnd)}</span>}</td>
                      <td className="k-sub">{p.note}</td>
                      <td><button type="button" className="k-link k-bad" aria-label={t('dropOf', { name: p.name })} onClick={(e) => { e.stopPropagation(); void drop(p) }}>{t('drop')}</button></td>
                    </tr>
                  )))}
                  {draft?.id === NEW && line}
                </tbody>
              </table>
            )}
            {lab.products.length > 0 && shown.length === 0 && draft === null && <Empty>{t('noMatch')}</Empty>}
            <div className="k-labfoot">
              {draft?.id === NEW ? <span className="k-sub">{t('enter')}</span> : (
                <>
                  <Button onClick={() => void openAfterSaving(blank())}>{t('add')}</Button>
                  {sources.length > 0 && <Button onClick={() => copy(lab)}>{t('copy')}</Button>}
                </>
              )}
            </div>
          </>
        )}
      </section>
      <datalist id="k-units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
    </div>
  )
}

function EditedLine({ draft, problem, onChange, onSave, onClose, onDrop }: {
  draft: Draft; problem: string | null; onChange: (next: Draft) => void; onSave: () => void; onClose: () => void; onDrop: (() => void) | undefined
}) {
  const t = useT(listMessages)
  const words = (v: string) => (v === '' ? null : v)
  const keys = (e: KeyboardEvent) => {
    // Enter that only ends a word being composed, as Vietnamese is typed, is not "save".
    if (e.nativeEvent.isComposing || (e.target as Element).closest('button') !== null) return
    if (e.key === 'Enter') { e.preventDefault(); onSave() }
    if (e.key === 'Escape') onClose()
  }
  const added = draft.id === NEW
  return (
    <>
      <tr className="k-editing" data-testid="lab-product-edit" onKeyDown={keys}>
        <td><Input autoFocus={added} maxLength={100} autoComplete="off" status={problem === null ? '' : 'error'} aria-label={t('name')} placeholder={t('name')} value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} /></td>
        <td><Input maxLength={20} autoComplete="off" list="k-units" aria-label={t('unit')} placeholder={t('unit')} value={draft.unit ?? ''} onChange={(e) => onChange({ ...draft, unit: words(e.target.value) })} /></td>
        <td><MoneyInput autoFocus={!added} max={9_999_999_999} controls={false} aria-label={t('price')} placeholder={t('price')} value={draft.priceVnd} onChange={(v) => onChange({ ...draft, priceVnd: v === null || v === '' ? null : Number(v) })} /></td>
        <td><Input maxLength={200} autoComplete="off" aria-label={t('note')} placeholder={t('note')} value={draft.note ?? ''} onChange={(e) => onChange({ ...draft, note: words(e.target.value) })} /></td>
        <td>
          {onDrop !== undefined && <button type="button" className="k-link k-bad" onClick={onDrop}>{t('drop')}</button>}
          <Button type="primary" onClick={onSave}>{t('save')}</Button> <Button aria-label={t('close')} onClick={onClose}>✕</Button>
        </td>
      </tr>
      {problem !== null && <tr className="k-editing"><td colSpan={5} className="k-bad" role="alert">{problem}</td></tr>}
    </>
  )
}
