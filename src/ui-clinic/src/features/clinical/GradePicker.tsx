/** Phân loại, 0 to 4, or not stated. */

import { Segmented } from 'antd'

import { useT } from '../../shared/i18n/messages'
import { recordMessages } from './recordMessages'

export function GradePicker({ value, onChange }: { value: number | null; onChange: (grade: number | null) => void }) {
  const t = useT(recordMessages)
  return (
    <div className="k-row"><span className="k-sub">{t('grade')}</span>
      <Segmented<number>
        aria-label={t('grade')} value={value ?? -1} onChange={(v) => onChange(v === -1 ? null : v)}
        options={[{ label: t('notStated'), value: -1 }, ...[0, 1, 2, 3, 4].map((n) => ({ label: String(n), value: n }))]}
      />
    </div>
  )
}
