/**
 * The condition an item was planned for has been corrected since. Only a person
 * can say whether the work still suits: keep it, do it where the condition
 * really is, or choose another service.
 */

import { App, Button } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { send, type PlanItem, type PlanPageData } from '../../shared/desk/api'
import { errorText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import type { PatientChart } from '../clinical/api'
import { toCheck } from '../clinical/teeth'
import { useFindingWords } from '../clinical/useFindingWords'
import { planMessages } from './messages'
import type { usePlanForms } from './usePlanForms'

export function ItemCheck({ plan, item, chart, forms }: { plan: PlanPageData; item: PlanItem; chart: PatientChart; forms: ReturnType<typeof usePlanForms> }) {
  const t = useT(planMessages)
  const words = useFindingWords()
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const [saving, setSaving] = useState(false)
  const check = toCheck(chart, item.id)
  if (check === undefined) return null
  const { linkId, was, now } = check
  const said = { was: words.onTooth(was), now: words.onTooth(now) }
  const elsewhere = was.toothCode !== now.toothCode
  // Priced by the surface: other surfaces are another price, so the patient is asked again.
  const bySurface = item.teeth.some((x) => x.surfaces !== null)
  const canMove = ['Proposed', 'Accepted', 'Scheduled'].includes(item.status) && item.sessionsDone === 0 && (elsewhere || bySurface) && (!bySurface || now.surfaces !== null)

  const keep = async () => {
    setSaving(true)
    try {
      await send(`/procedures/${item.id}/teeth/${linkId}/confirmation`, { findingId: was.id })
      await queryClient.invalidateQueries()
      void message.success(t('keptDone'))
    } catch (error) {
      void message.error(errorText(error))
    }
    setSaving(false)
  }
  const move = elsewhere ? t('moveTo', { code: now.toothCode }) : t('moveSurfaces', { surfaces: now.surfaces ?? '' })
  return (
    <div className="k-check" role="note" data-testid="item-check">
      <span>{t('checkItem', said)}</span>
      <div className="k-row">
        {!elsewhere && <Button loading={saving} onClick={() => void keep()}>{t('keepItem')}</Button>}
        {canMove && <Button onClick={() => forms.move(plan, item, move, t('checkReason', said))}>{move}</Button>}
        {/* Another service would be a new one, and nothing new goes into the plan of an older record. */}
        {plan.record.inUse && <Button onClick={() => void forms.remove(plan, item, chart, now)}>{t('swapItem')}</Button>}
      </div>
    </div>
  )
}
