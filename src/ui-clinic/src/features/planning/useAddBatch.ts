import { App } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { ApiError } from '../../shared/api/client'
import { clinicQuery, send } from '../../shared/desk/api'
import { errorText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import { planMessages } from './messages'
import type { Line } from './pick'

export interface NewItem extends Line { serviceCategoryId: string; quantity?: number; plannedSessions?: number; doctorNote?: string; clinicalJustification?: string }
export interface NewPlan { title: string; doctorId: string; paymentMode: string }

/** Where items are added: a plan, or a patient, whose open plan takes them; with none, `newPlan` is opened in the same save. */
export type AddTo = `/plans/${string}` | `/patients/${string}`

/** Adds items, all of them or none, and says what went wrong. */
export function useAddBatch(to: AddTo, onAdded: (ids: string[]) => void) {
  const t = useT(planMessages)
  const queryClient = useQueryClient()
  const { message } = App.useApp()
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const add = async (procedures: readonly NewItem[], doneBy: string | undefined, newPlan?: NewPlan) => {
    setSaving(true)
    setProblem(null)
    try {
      const { procedures: made, planId, planCreated } = await send<{ procedures: Array<{ id: string }>; planId?: string; planCreated?: boolean }>(`${to}/procedure-batches`, { doneBy, procedures, newPlan })
      // The record is about to move into this plan (`PatientRecordPage.tsx`): at hand, it shows at once.
      if (planId !== undefined) await queryClient.prefetchQuery(clinicQuery(`/plans/${planId}`))
      await queryClient.invalidateQueries()
      void message.success(planCreated === true ? t('addedWithPlan') : made.length > 1 ? t('addedMany', { n: made.length }) : t('addDone'))
      onAdded(made.map((p) => p.id))
    } catch (error) {
      setProblem(error instanceof ApiError && error.code !== 'NETWORK_ERROR' ? error.message : errorText(error))
    }
    setSaving(false)
  }
  return { add, saving, problem }
}
