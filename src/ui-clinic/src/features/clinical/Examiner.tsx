/** "Bác sĩ khám": whose finding it is. */

import { Select } from 'antd'

import { Stamp } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { recordMessages } from './recordMessages'
import type { useExaminer } from './useExaminer'

export function Examiner({ doctors, doneBy, choose }: ReturnType<typeof useExaminer>) {
  const t = useT(recordMessages)
  return (
    <label className="k-row"><span className="k-who"><Stamp role="Doctor" />{t('examinedBy')}</span>
      <Select aria-label={t('examinedBy')} value={doneBy} onChange={choose} options={doctors.map((p) => ({ value: p.userId, label: p.name }))} style={{ minWidth: 180 }} />
    </label>
  )
}
