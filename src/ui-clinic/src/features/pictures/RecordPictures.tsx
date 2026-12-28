/** The pictures of the clinical record being looked at, under what was found on its teeth. */

import { Button } from 'antd'
import { useState } from 'react'

import { Empty, Sheet, Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import type { PatientChart } from '../clinical/api'
import { usePictures, type Picture } from './api'
import { pictureMessages } from './messages'
import { PictureGrid, WrongToggle } from './PictureGrid'
import { NoPictures } from './PicturesTab'
import { usePictureWindows } from './usePictureWindows'

export function RecordPictures({ chart }: { chart: PatientChart }) {
  const t = useT(pictureMessages)
  const pictures = usePictures(chart.personId)
  return pictures.data === undefined ? <Sheet title={t('title')} pad><Waiting query={pictures} /></Sheet> : <OfRecord chart={chart} pictures={pictures.data.pictures} />
}

function OfRecord({ chart, pictures }: { chart: PatientChart; pictures: readonly Picture[] }) {
  const t = useT(pictureMessages)
  const canAdd = chart.record?.inUse !== false
  const [wrongShown, setWrongShown] = useState(false)
  const windows = usePictureWindows({ chart, pictures, canAdd })
  const own = pictures.filter((p) => p.recordId === chart.record?.id)
  const right = own.filter((p) => p.mistake === null)
  const shown = wrongShown ? own : right
  return windows.around(
    <Sheet
      title={<>{t('title')} {right.length > 0 && <span className="k-piccount">{right.length}</span>}</>}
      extra={<div className="k-row"><WrongToggle n={own.length - right.length} shown={wrongShown} onChange={setWrongShown} />{canAdd && <Button onClick={windows.add}>{t('add')}</Button>}</div>}
    >
      {shown.length > 0 ? <PictureGrid pictures={shown} fresh={windows.fresh} onSee={(id) => windows.see(id, shown)} /> : canAdd ? <NoPictures /> : <Empty>{t('noneOld')}</Empty>}
    </Sheet>,
  )
}
