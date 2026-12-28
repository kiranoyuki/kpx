/** Adding pictures and looking at them, the same on the tab "Hình ảnh" and under the tooth chart. */

import { useState, type ReactNode } from 'react'

import { useT } from '../../shared/i18n/messages'
import type { PatientChart } from '../clinical/api'
import { recordName } from '../clinical/records'
import { AddPictures } from './AddPictures'
import type { Picture } from './api'
import { DropArea } from './DropArea'
import { pictureMessages } from './messages'
import { PictureViewer } from './PictureViewer'

/** `canAdd`: not beside a record that is only read. Files always go into the one in use. */
export function usePictureWindows({ chart, pictures, canAdd, onAdded }: { chart: PatientChart; pictures: readonly Picture[]; canAdd: boolean; onAdded?: () => void }) {
  const t = useT(pictureMessages)
  const [given, setGiven] = useState<readonly File[] | null>(null)
  const [seeing, setSeeing] = useState<{ id: string; among: readonly string[] } | null>(null)
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set())
  const inUse = chart.records.find((r) => r.inUse)
  const record = inUse === undefined ? undefined : { id: inUse.id, name: recordName(inUse.openedAt, chart.records) }
  const patient = chart.patientName

  return {
    add: () => setGiven([]),
    see: (id: string, among: readonly Picture[]) => setSeeing({ id, among: among.map((p) => p.id) }),
    fresh,
    /** Around everything files can be dropped on. */
    around: (children: ReactNode) => (
      <>
        <DropArea says={record === undefined ? t('dropFirst', { patient }) : t('dropHere', { name: record.name, patient })} onFiles={canAdd && given === null && seeing === null ? setGiven : undefined}>{children}</DropArea>
        {given !== null && <AddPictures into={{ personId: chart.personId, patient, record, away: chart.away?.years }} given={given} onSaved={(ids) => { setFresh(new Set(ids)); onAdded?.() }} onClose={() => setGiven(null)} />}
        {seeing !== null && (
          <PictureViewer
            chart={chart} pictures={pictures} id={seeing.id} among={seeing.among} onClose={() => setSeeing(null)}
            onGo={(id) => setSeeing({ ...seeing, id })} onMoved={(id) => setSeeing({ id, among: seeing.among.map((x) => (x === seeing.id ? id : x)) })}
          />
        )}
      </>
    ),
  }
}
