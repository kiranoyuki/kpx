/**
 * The "entered by" badge (slice S13): shown when the latest entry on a record
 * was typed by someone other than its clinician — a receptionist transcribing
 * the doctor's note, say. The trail drawer has the full history.
 */

import { Tag, Tooltip } from 'antd'

import { useT } from '../../shared/i18n/messages'
import type { LastEntry } from './api'
import { trailMessages } from './trailMessages'

/** `clinician` is the treating doctor's name; omit it for a finding, where any doctor counts. */
export function EnteredBy({ entry, clinician }: { entry: LastEntry | null; clinician?: string }) {
  const t = useT(trailMessages)
  if (entry === null) return null
  const byClinician = clinician === undefined ? entry.role === 'Doctor' : entry.name === clinician
  if (byClinician) return null
  return (
    <Tooltip title={t.value('action', entry.action)}>
      <Tag color="purple" data-testid="entered-by" style={{ whiteSpace: "normal", marginInlineEnd: 0 }}>
        {t('enteredBy', { name: entry.name, role: t.value('role', entry.role) })}
      </Tag>
    </Tooltip>
  )
}
