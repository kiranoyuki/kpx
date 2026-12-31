/** One picture, large: zoom, light and contrast for a film, another beside it, and what is said of it. */

import { Modal } from 'antd'
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'

import { fullDate } from '../../shared/desk/format'
import { Who } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import type { PatientChart } from '../clinical/api'
import { recordName } from '../clinical/records'
import { usePictureFile, type Picture } from './api'
import { inOrder, mateOf } from './compare'
import { sizeOf } from './files'
import { pictureMessages } from './messages'
import { PictureImage } from './PictureImage'
import { usePictureForms } from './usePictureForms'

/** `among`: the ones it was opened from, in their order. `onMoved`: it was corrected, and has another id now. */
export function PictureViewer({ chart, pictures, id, among, onGo, onMoved, onClose }: {
  chart: PatientChart
  pictures: readonly Picture[]
  id: string
  among: readonly string[]
  onGo: (id: string) => void
  onMoved: (id: string) => void
  onClose: () => void
}) {
  const t = useT(pictureMessages)
  const forms = usePictureForms()
  const [withId, setWithId] = useState<string | null>(null)
  // Between a correction and its new id the old one is no longer listed.
  const found = pictures.find((x) => x.id === id)
  const [kept, keep] = useState(found)
  if (found !== undefined && found !== kept) keep(found)
  const p = found ?? kept
  const whole = usePictureFile(id, 'full').data

  const at = among.indexOf(id)
  const go = (step: number) => {
    const next = among[(at + step + among.length) % among.length]
    if (at === -1 || among.length < 2 || next === undefined) return
    setWithId(null)
    onGo(next)
  }
  const body = useRef<HTMLDivElement>(null)
  const press = useEffectEvent((e: KeyboardEvent) => {
    const on = e.target instanceof Element ? e.target : null
    const into = on?.closest('[role=dialog]') ?? null
    if (withId !== null || on?.matches('input, textarea') === true || (into !== null && into !== body.current?.closest('[role=dialog]'))) return
    if (e.key === 'ArrowLeft') go(-1)
    if (e.key === 'ArrowRight') go(1)
  })
  useEffect(() => {
    const listen = (e: KeyboardEvent) => press(e)
    document.addEventListener('keydown', listen)
    return () => document.removeEventListener('keydown', listen)
  }, [])

  if (p === undefined) return null
  const nameOf = (x: Picture): string => { const r = chart.records.find((q) => q.id === x.recordId); return r === undefined ? '' : recordName(r.openedAt, chart.records) }
  const inUse = chart.records.find((r) => r.id === p.recordId)?.inUse === true
  const mate = mateOf(p, pictures)
  const other = pictures.find((x) => x.id === withId)
  const save = () => {
    if (whole === undefined) return
    const url = URL.createObjectURL(whole)
    Object.assign(document.createElement('a'), { href: url, download: p.fileName }).click()
    // Not at once: the browser has yet to read it.
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  return (
    // Open at once, without AntD's opening step: when that ended it took the cursor out of a form already open over the picture.
    <Modal open transitionName="" width={1240} className="k-dialog k-viewer" style={{ top: 16 }} footer={null} onCancel={onClose} destroyOnHidden title={t.value('type', p.type)}>
      <div ref={body} className="k-view" data-testid="picture-viewer">
        {other === undefined ? (
          <Look key={p.id} picture={p} onCompare={mate === undefined ? undefined : () => setWithId(mate.id)}>
            {at !== -1 && among.length > 1 && (
              <>
                <button type="button" className="k-go k-left" aria-label={t('before')} onClick={() => go(-1)}>‹</button>
                <button type="button" className="k-go k-right" aria-label={t('after')} onClick={() => go(1)}>›</button>
              </>
            )}
          </Look>
        ) : (
          <div className="k-look">
            <div className="k-pair">
              {inOrder(p, other).map((x) => (
                <figure key={x.id}>
                  <div><PictureImage picture={x} full alt={x.notes ?? ''} /></div>
                  <figcaption><b>{t('ofRecord', { what: x.stage === null ? t.value('type', x.type) : t.value('stage', x.stage), date: fullDate(x.takenAt), name: nameOf(x) })}</b>{x.notes ?? t('noNote')}</figcaption>
                </figure>
              ))}
            </div>
            <div className="k-looktools">
              <span>{t('compareWith')}</span>
              <div className="k-strip" role="group" aria-label={t('compareWith')}>
                {pictures.filter((x) => x.id !== p.id && x.mistake === null).map((x) => <button key={x.id} type="button" aria-pressed={x.id === withId} aria-label={`${x.notes ?? t('noNote')}, ${fullDate(x.takenAt)}`} onClick={() => setWithId(x.id)}><PictureImage picture={x} /></button>)}
              </div>
              <button type="button" onClick={() => setWithId(null)}>{t('endCompare')}</button>
            </div>
          </div>
        )}
        <div className="k-about">
          <div>
            {p.mistake !== null && <div><span className="k-flag">{t('wrong')}</span> <span className="k-sub">{p.mistake.reason}</span></div>}
            <p className="k-saysbig">{p.notes ?? <span className="k-dim">{t('noNote')}</span>}</p>
            <dl>
              <dt>{t('patient')}</dt><dd>{chart.patientName}</dd>
              <dt>{t('record')}</dt><dd>{inUse ? nameOf(p) : t('onlyRead', { name: nameOf(p) })}</dd>
              <dt>{t('tooth')}</dt><dd>{p.teeth.length === 0 ? t('whole') : p.teeth.join(', ')}</dd>
              <dt>{t('stage')}</dt><dd>{p.stage === null ? t('stage.none') : t.value('stage', p.stage)}</dd>
              <dt>{t('takenAt')}</dt><dd className="k-num">{fullDate(p.takenAt)}</dd>
              <dt>{t('takenBy')}</dt><dd><Who role={p.takenBy.role} name={p.takenBy.name} /></dd>
              <dt>{t('file')}</dt><dd>{p.fileName}, {sizeOf(p.bytes)}</dd>
            </dl>
          </div>
          <footer>
            {inUse && p.mistake === null && <><button type="button" className="k-link k-sub" onClick={() => forms.correct(p, onMoved)}>{t('edit')}</button><button type="button" className="k-link k-sub" onClick={() => forms.mistake(p, onClose)}>{t('mistake')}</button></>}
            <button type="button" className="k-link k-sub" disabled={whole === undefined} onClick={save}>{t('download')}</button>
          </footer>
        </div>
      </div>
    </Modal>
  )
}

const START = { zoom: 1, x: 0, y: 0 }

function Look({ picture, onCompare, children }: { picture: Picture; onCompare: (() => void) | undefined; children: ReactNode }) {
  const t = useT(pictureMessages)
  const [view, setView] = useState(START)
  const [light, setLight] = useState(100)
  const [contrast, setContrast] = useState(100)
  const [inverted, setInverted] = useState(false)
  const zoomBy = (by: number) => setView((was) => { const zoom = Math.min(8, Math.max(1, was.zoom * by)); return zoom === 1 ? START : { ...was, zoom } })

  // React's own wheel listener cannot stop the page from scrolling.
  const frame = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const at = frame.current
    const turn = (e: WheelEvent) => { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15) }
    at?.addEventListener('wheel', turn, { passive: false })
    return () => at?.removeEventListener('wheel', turn)
  }, [])

  return (
    <div className="k-look">
      <div ref={frame} className="k-frame">
        <PictureImage
          picture={picture} full alt={picture.notes ?? t.value('type', picture.type)}
          style={{ transform: `translate(${String(view.x)}px, ${String(view.y)}px) scale(${String(view.zoom)})`, filter: `brightness(${String(light)}%) contrast(${String(contrast)}%)${inverted ? ' invert(1)' : ''}`, cursor: view.zoom === 1 ? undefined : 'grab' }}
          onPointerDown={(e) => { if (view.zoom > 1) e.currentTarget.setPointerCapture(e.pointerId) }}
          onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) setView((was) => ({ ...was, x: was.x + e.movementX, y: was.y + e.movementY })) }}
        />
        {children}
      </div>
      <div className="k-looktools">
        <div className="k-zoom"><button type="button" aria-label={t('smaller')} onClick={() => zoomBy(0.8)}>−</button><output>{Math.round(view.zoom * 100)}%</output><button type="button" aria-label={t('larger')} onClick={() => zoomBy(1.25)}>+</button></div>
        {picture.type === 'Xray' && (
          <>
            <label>{t('light')} <input type="range" min={40} max={220} value={light} onChange={(e) => setLight(Number(e.target.value))} /></label>
            <label>{t('contrast')} <input type="range" min={50} max={260} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} /></label>
            <button type="button" aria-pressed={inverted} onClick={() => setInverted(!inverted)}>{t('invert')}</button>
          </>
        )}
        {onCompare === undefined ? <span /> : <button type="button" onClick={onCompare}>{t('compare')}</button>}
      </div>
    </div>
  )
}
