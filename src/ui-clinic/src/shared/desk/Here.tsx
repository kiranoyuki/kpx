/** Who is in the clinic now, on the lists of plans and of patients: the filter, and the label beside a name. */

import type { Lane } from './api'
import { deskMessages } from './messages'
import { useT } from '../i18n/messages'

/** The filter's word in the address, so Back returns to the list as it was: plans open on everyone, patients on who is here. */
export const HERE = 'here'
export const EVERYONE = 'all'

/** `count` is of patients, as on "Hôm nay"; it is left out until it is known. */
export function HereFilter({ on, count, onChange }: { on: boolean; count: number | undefined; onChange: (on: boolean) => void }) {
  const t = useT(deskMessages)
  return (
    <div className="k-whoshow" role="group" aria-label={t('here.filter')}>
      <button type="button" aria-pressed={!on} onClick={() => onChange(false)}>{t('here.all')}</button>
      <button type="button" aria-pressed={on} onClick={() => onChange(true)}>{t('here.only')} <span className="k-num">{count}</span></button>
    </div>
  )
}

export function HereLabel({ lane }: { lane: Lane | null | undefined }) {
  const t = useT(deskMessages)
  return lane == null ? null : <span className={`k-wherenow k-at-${lane}`}>{t.value('lane', lane)}</span>
}
