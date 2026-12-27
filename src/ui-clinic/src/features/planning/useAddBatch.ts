import { App } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { ApiError } from '../../shared/api/client'
import { send } from '../../shared/desk/api'
import { errorText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import { planMessages } from './messages'
import type { Line } from './pick'

export interface NewItem extends Line { serviceCategoryId: string; quantity?: number; plannedSessions?: number; doctorNote?: string; clinicalJustification?: string }

/** Adds items to a plan, all of them or none, and says what went wrong. */
export function useAddBatch(planId: string, onAdded: (ids: string[]) => void) {
  const t = useT(planMessages)
  const queryClient = useQueryClient()
  const { message } = App.useApp()
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const add = async (procedures: readonly NewItem[], doneBy: string | undefined) => {
    setSaving(true)
    setProblem(null)
    try {
      const { procedures: made } = await send<{ procedures: Array<{ id: string }> }>(`/plans/${planId}/procedure-batches`, { doneBy, procedures })
      await queryClient.invalidateQueries()
      void message.success(made.length > 1 ? t('addedMany', { n: made.length }) : t('addDone'))
      onAdded(made.map((p) => p.id))
    } catch (error) {
      setProblem(error instanceof ApiError && error.code !== 'NETWORK_ERROR' ? error.message : errorText(error))
    }
    setSaving(false)
  }
  return { add, saving, problem }
}
