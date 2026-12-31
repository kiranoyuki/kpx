/** "+ Thêm dịch vụ" under a plan's services: the window of the clinical record, opened without leaving the plan, and for no tooth yet. */

import { Button } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { useClinic, type PlanPageData } from '../../shared/desk/api'
import { useT } from '../../shared/i18n/messages'
import type { ClinicalOptions, PatientChart } from '../clinical/api'
import { asksForNew } from '../clinical/exam'
import { NewRecordDialog } from '../clinical/RecordHead'
import { recordMessages } from '../clinical/recordMessages'
import { namesWithNew, recordPath, startRecord } from '../clinical/records'
import { AddService } from './AddService'

export function AddHere({ plan, chart }: { plan: PlanPageData; chart: PatientChart }) {
  const r = useT(recordMessages)
  const navigate = useNavigate()
  const clinical = useClinic<ClinicalOptions>('/clinical-options').data
  const [open, setOpen] = useState<'asking' | 'adding' | null>(null)
  const close = () => setOpen(null)
  return (
    <div className="k-addhere">
      <Button icon={<span aria-hidden="true">+</span>} disabled={clinical === undefined} onClick={() => setOpen(asksForNew(chart) ? 'asking' : 'adding')}>{r('addItem')}</Button>
      {open === 'asking' && (
        <NewRecordDialog names={namesWithNew(chart)} years={chart.away?.years} onWrite={() => setOpen('adding')} onNew={() => { startRecord(chart); void navigate(recordPath(plan.personId)) }} onClose={close} />
      )}
      {open === 'adding' && clinical !== undefined && <AddService personId={plan.personId} plan={plan} tooth={undefined} finding={undefined} chart={chart} clinical={clinical} onClose={close} />}
    </div>
  )
}
