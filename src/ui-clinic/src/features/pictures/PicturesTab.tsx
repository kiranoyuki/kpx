/** "Hình ảnh" on the patient's page: every picture, under the clinical record it belongs to (`decisions.md`, 2026-12-28). */

import { Button } from 'antd'
import type { UseQueryResult } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { clinicAt, fullDate } from '../../shared/desk/format'
import { Empty, Sheet, Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import type { PatientChart } from '../clinical/api'
import { recordMessages } from '../clinical/recordMessages'
import { recordName, recordPath } from '../clinical/records'
import { PICTURE_TYPES, usePictures, type Picture, type PictureType } from './api'
import { pictureMessages } from './messages'
import { PictureGrid, WrongToggle } from './PictureGrid'
import { usePictureWindows } from './usePictureWindows'

export function PicturesTab({ personId, chart }: { personId: string; chart: UseQueryResult<PatientChart> }) {
  const pictures = usePictures(personId)
  if (chart.data === undefined) return <Waiting query={chart} />
  if (pictures.data === undefined) return <Waiting query={pictures} />
  return <AllPictures chart={chart.data} pictures={pictures.data.pictures} />
}

function AllPictures({ chart, pictures }: { chart: PatientChart; pictures: readonly Picture[] }) {
  const t = useT(pictureMessages)
  const r = useT(recordMessages)
  const [type, setType] = useState<PictureType | null>(null)
  const [wrongShown, setWrongShown] = useState(false)
  const windows = usePictureWindows({ chart, pictures, canAdd: true, onAdded: () => setType(null) })

  const right = pictures.filter((p) => p.mistake === null)
  const types = PICTURE_TYPES.filter((x) => right.some((p) => p.type === x))
  const shown = pictures.filter((p) => (wrongShown || p.mistake === null) && (type === null || p.type === type))
  // The record in use is there without pictures too: it is where new ones go.
  const groups = chart.records.map((record) => ({ record, own: shown.filter((p) => p.recordId === record.id) })).filter(({ record, own }) => own.length > 0 || (record.inUse && type === null))
  const inOrder = groups.flatMap((g) => g.own)
  return windows.around(
    <Sheet
      title={<>{t('title')} {right.length > 0 && <span className="k-piccount">{right.length}</span>}</>}
      extra={<div className="k-row"><WrongToggle n={pictures.length - right.length} shown={wrongShown} onChange={setWrongShown} /><Button type="primary" onClick={windows.add}>{t('add')}</Button></div>}
    >
      {right.length === 0 && !wrongShown ? <NoPictures /> : (
        <>
          {types.length > 1 && <div className="k-tabs k-picfilter" role="group" aria-label={t('show')}>{[null, ...types].map((x) => <button key={x ?? ''} type="button" aria-pressed={type === x} onClick={() => setType(x)}>{x === null ? t('all') : t.value('only', x)}</button>)}</div>}
          {groups.length === 0 ? <Empty>{t('noMatch')}</Empty> : groups.map(({ record, own }) => (
            <section key={record.id} data-testid="picture-group">
              <div className="k-picrecord">
                <h3>{r('recordOf', { name: recordName(record.openedAt, chart.records) })}</h3><em>{record.inUse ? r('inUse') : r('older')}</em>
                <span className="k-num">{r('openedOn', { date: fullDate(clinicAt(record.openedAt).date) })}</span>
                <Link to={recordPath(chart.personId, record.inUse ? undefined : record.id)}>{r('open')}</Link>
              </div>
              {own.length === 0 ? <Empty>{t('noneHere')}</Empty> : <PictureGrid pictures={own} fresh={windows.fresh} onSee={(id) => windows.see(id, inOrder)} />}
            </section>
          ))}
        </>
      )}
    </Sheet>,
  )
}

export function NoPictures() {
  const t = useT(pictureMessages)
  return <div className="k-nopics"><b>{t('none')}</b><span>{t('noneHow')}</span></div>
}
