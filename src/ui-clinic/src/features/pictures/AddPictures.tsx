/**
 * "Thêm hình ảnh": files dragged in, chosen or pasted, each with its description.
 * The day, before or after the treatment, and who took them are said once for all.
 * They are sent one by one, so one that is refused stays here and the others are
 * saved (`decisions.md`, 2026-12-28).
 */

import { App, Button, DatePicker, Input, Modal, Select } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import dayjs from 'dayjs'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { useClinic, usePeople } from '../../shared/desk/api'
import { todayHere } from '../../shared/desk/format'
import { Many } from '../../shared/desk/Many'
import { deskMessages } from '../../shared/desk/messages'
import { refusalText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import type { ClinicalOptions } from '../clinical/api'
import { recordMessages } from '../clinical/recordMessages'
import { recordPath } from '../clinical/records'
import { Labelled } from '../planning/ServiceForm'
import { PICTURE_STAGES, PICTURE_TYPES, sendPicture, type PictureStage, type PictureType } from './api'
import { DropArea } from './DropArea'
import { ACCEPT, prepare, sizeOf, type Prepared, type Refusal } from './files'
import { pictureMessages } from './messages'
import { BlobImage } from './PictureImage'

/** `ready`: null while it is being opened. `problem`: what the API said to it. */
interface Row { key: number; given: File; name: string; bytes: number; ready: Prepared | Refusal | null; notes: string; type: PictureType; teeth: string[]; sent: boolean; problem: string | null }
type Good = Row & { ready: Prepared }
const isGood = (row: Row): row is Good => row.ready !== null && 'file' in row.ready

/** Who took the last ones: the likeliest to have taken the next. */
let lastTaker: string | undefined
const remember = (userId: string | undefined): void => { lastTaker = userId }

let keys = 0
/** `screenshot`: what to call one that was pasted; a browser calls it `image.png`. */
function rowOf(file: File, screenshot: string): Row {
  keys += 1
  const given = file.name === 'image.png' ? new File([file], `${screenshot}.png`, { type: file.type }) : file
  return { key: keys, given, name: given.name, bytes: given.size, ready: null, notes: '', type: 'Photograph', teeth: [], sent: false, problem: null }
}

/** Where they go: the record in use, or none yet. `away`: the patient is back after this many years, so a new record may be better. */
export interface Into { personId: string; patient: string; record: { id: string; name: string } | undefined; away: number | undefined }

export function AddPictures({ into, given, onSaved, onClose }: { into: Into; given: readonly File[]; onSaved: (ids: string[]) => void; onClose: () => void }) {
  const t = useT(pictureMessages)
  const r = useT(recordMessages)
  const d = useT(deskMessages)
  const { message, modal } = App.useApp()
  const queryClient = useQueryClient()
  const chooser = useRef<HTMLInputElement>(null)
  const staff = usePeople().filter((p) => p.working && ['Assistant', 'Doctor', 'Receptionist', 'Manager'].includes(p.role))
  const teeth = useClinic<ClinicalOptions>('/clinical-options').data?.teeth ?? []
  const [rows, setRows] = useState(() => given.map((file) => rowOf(file, t('screenshot'))))
  const [takenAt, setTakenAt] = useState(todayHere)
  const [stage, setStage] = useState<PictureStage | null>(null)
  const [chosen, setTaker] = useState<string | undefined>()
  const [saving, setSaving] = useState<number | null>(null)
  // The record they were to go into when the window opened: one started meanwhile must not get them unnoticed.
  const [record] = useState(into.record)

  const taker = chosen ?? [lastTaker, staff.find((p) => p.role === 'Assistant')?.userId, staff[0]?.userId].find((id) => staff.some((p) => p.userId === id))
  const change = (key: number, patch: Partial<Row>) => setRows((was) => was.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  const open = (row: Row) => void prepare(row.given).then((ready) => change(row.key, 'file' in ready ? { ready, name: ready.file.name, bytes: ready.file.size, type: ready.looksLikeFilm ? 'Xray' : 'Photograph' } : { ready }))
  const take = (files: readonly File[]) => {
    const more = files.map((file) => rowOf(file, t('screenshot')))
    setRows((was) => [...was, ...more])
    more.forEach(open)
  }
  const openGiven = useEffectEvent(() => rows.forEach(open))
  useEffect(() => openGiven(), [])

  const good = rows.filter(isGood)
  const opening = rows.some((row) => row.ready === null)
  const close = () => {
    if (saving !== null) return
    if (good.length === 0 && !opening) { onClose(); return }
    modal.confirm({ title: t('leave', { n: rows.filter((row) => row.ready === null || isGood(row)).length }), okText: t('leaveOk'), okButtonProps: { danger: true }, cancelText: t('leaveNo'), onOk: onClose })
  }

  const save = async () => {
    const saved: string[] = []
    remember(taker)
    for (const [i, row] of good.entries()) {
      setSaving(i + 1)
      change(row.key, { problem: null })
      try {
        const { id } = await sendPicture(into.personId, { type: row.type, stage, teeth: row.teeth, notes: row.notes, takenAt, recordId: record?.id, doneBy: taker }, row.ready)
        saved.push(id)
        change(row.key, { sent: true })
      } catch (error) {
        change(row.key, { problem: refusalText(error) })
      }
    }
    await queryClient.invalidateQueries()
    if (saved.length > 0) { onSaved(saved); void message.success(t('saved', { n: saved.length })) }
    if (saved.length === good.length) { onClose(); return }
    setRows((was) => was.filter((row) => !row.sent))
    setSaving(null)
  }

  const failed = saving === null ? rows.filter((row) => row.problem !== null).length : 0
  const saves = saving !== null ? t('saving', { n: saving, total: good.length }) : record === undefined ? t('saveFirst') : t('save', { name: record.name })
  return (
    <Modal
      open width={860} className="k-dialog k-addpics" style={{ top: 24 }} onCancel={close} mask={{ closable: rows.length === 0 }} destroyOnHidden
      title={<>{t('addTitle', { patient: into.patient })}<small>{record === undefined ? t('intoFirst') : t('into', { name: record.name })}</small></>}
      footer={[
        <span key="n" className="k-sub">{good.length > 0 && t('count', { n: good.length, size: sizeOf(good.reduce((n, row) => n + row.bytes, 0)) })}</span>,
        <Button key="close" disabled={saving !== null} onClick={close}>{d('dialog.close')}</Button>,
        <Button key="ok" type="primary" loading={saving !== null} disabled={good.length === 0 || opening} onClick={() => void save()}>{saves}</Button>,
      ]}
    >
      <DropArea onFiles={saving === null ? take : undefined}>
        <div className="k-stack">
          {into.away !== undefined && <div className="k-notice"><b>{r('backNotice', { n: into.away })}</b> {r('backAdvice')}{rows.length === 0 && <> <Link to={recordPath(into.personId)} onClick={onClose}>{r('newRecord')}</Link></>}</div>}
          <div className={rows.length === 0 ? 'k-dropzone' : 'k-dropzone k-small'}>
            <p>{rows.length === 0 ? <><b>{t('drag')}</b><br />{t('orPaste')}</> : t('more')}</p>
            <Button autoFocus disabled={saving !== null} onClick={() => chooser.current?.click()}>{rows.length === 0 ? t('choose') : t('chooseMore')}</Button>
            {rows.length === 0 && <p className="k-sub">{t('onlyPictures')}</p>}
            <input ref={chooser} type="file" multiple hidden accept={ACCEPT} data-testid="picture-files" onChange={(e) => { take([...(e.target.files ?? [])]); e.target.value = '' }} />
          </div>
          {good.length > 0 && (
            <div className="k-picall" role="group" aria-label={t('forAll')}>
              <Labelled id="pic-date" label={t('takenAt')}><DatePicker id="pic-date" format="DD/MM/YYYY" allowClear={false} maxDate={dayjs(todayHere())} value={dayjs(takenAt)} onChange={(at) => { if (at !== null) setTakenAt(at.format('YYYY-MM-DD')) }} style={{ width: '100%' }} /></Labelled>
              <div className="k-field">
                <span className="k-label">{t('stage')}</span>
                <div className="k-seg" role="group" aria-label={t('stage')}>{[...PICTURE_STAGES, null].map((x) => <button key={x ?? ''} type="button" aria-pressed={stage === x} onClick={() => setStage(x)}>{x === null ? t('stage.none') : t.value('stage', x)}</button>)}</div>
              </div>
              <Labelled id="pic-by" label={t('takenBy')}><Select id="pic-by" value={taker} onChange={setTaker} options={staff.map((p) => ({ value: p.userId, label: `${d.value('mark', p.role)} ${p.name}` }))} /></Labelled>
            </div>
          )}
          {rows.length > 0 && (
            <ul className="k-picrows">
              {rows.map((row) => {
                const drop = !row.sent && saving === null && <button type="button" className="k-link k-sub" aria-label={t('dropOf', { name: row.name })} onClick={() => setRows(rows.filter((x) => x !== row))}>{t('drop')}</button>
                const head = <div className="k-picrowtop"><span className="k-sub"><b>{row.name}</b>, {sizeOf(row.bytes)}</span>{saving === null ? drop : isGood(row) && <span className="k-sub">{row.sent ? t('sent') : t('waits')}</span>}</div>
                if (!isGood(row)) return (
                  <li key={row.key} className={row.ready === null ? 'k-wait' : 'k-no'} data-testid="picture-row">
                    <div className="k-stack">{head}<div className={row.ready === null ? 'k-dim' : 'k-bad'}>{row.ready === null || !('no' in row.ready) ? t('opening') : t(row.ready.no, row.ready.with)}</div></div>
                  </li>
                )
                const id = `pic-${String(row.key)}`
                return (
                  <li key={row.key} className={row.sent ? 'k-sent' : undefined} data-testid="picture-row">
                    <span className="k-shot"><BlobImage blob={row.ready.small} alt="" /></span>
                    <div className="k-stack">
                      {head}
                      {row.problem !== null && <div className="k-bad" role="alert">{row.problem}</div>}
                      <Labelled id={`${id}-note`} label={t('note')} optional><Input.TextArea id={`${id}-note`} rows={2} maxLength={1000} disabled={saving !== null} value={row.notes} placeholder={t('noteLike')} onChange={(e) => change(row.key, { notes: e.target.value })} /></Labelled>
                      <div className="k-pictwo">
                        <Labelled id={`${id}-type`} label={t('type')}><Select id={`${id}-type`} disabled={saving !== null} value={row.type} onChange={(type) => change(row.key, { type })} options={PICTURE_TYPES.map((x) => ({ value: x, label: t.value('type', x) }))} /></Labelled>
                        <Labelled id={`${id}-teeth`} label={t('tooth')}>
                          <Many id={`${id}-teeth`} disabled={saving !== null} value={row.teeth} placeholder={t('whole')} onChange={(codes) => change(row.key, { teeth: [...codes].sort() })} options={teeth.map((x) => ({ value: x.code, label: x.code }))} />
                        </Labelled>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          {failed > 0 && <div className="k-notice k-red" role="alert">{t('notSaved', { n: failed })}</div>}
        </div>
      </DropArea>
    </Modal>
  )
}
