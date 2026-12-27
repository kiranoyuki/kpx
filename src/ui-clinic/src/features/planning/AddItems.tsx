/**
 * Adding to the plan under the tooth chart: choose teeth and a service for
 * them, or a service for a jaw, the whole mouth or so many pieces. A service
 * for one tooth makes an item for each chosen; all are saved together. A
 * condition can be recorded from here too, and then services are suggested.
 */

import { Button } from 'antd'
import { useState, type Ref } from 'react'
import { Link } from 'react-router-dom'

import type { PlanItem, PlanningOptions, PlanPageData } from '../../shared/desk/api'
import { useLanguage } from '../../shared/i18n/language'
import { useT } from '../../shared/i18n/messages'
import type { ClinicalOptions, PatientChart } from '../clinical/api'
import { FindingDialog } from '../clinical/FindingDialog'
import { recordMessages } from '../clinical/recordMessages'
import { isCurrent, unplanned } from '../clinical/teeth'
import { useFindingWords } from '../clinical/useFindingWords'
import { planMessages } from './messages'
import { NOTHING, type Picked } from './pick'
import { ServiceForm } from './ServiceForm'
import { useAddBatch } from './useAddBatch'

interface AddItemsProps {
  plan: PlanPageData
  chart: PatientChart
  options: PlanningOptions
  clinical: ClinicalOptions
  picked: Picked
  onPick: (picked: Picked) => void
  onAdded: (ids: string[]) => void
  itemName: (item: PlanItem) => string
  panel: Ref<HTMLDivElement>
}

export function AddItems({ plan, chart, options, clinical, picked, onPick, onAdded, itemName, panel }: AddItemsProps) {
  const t = useT(planMessages)
  const r = useT(recordMessages)
  const words = useFindingWords()
  const language = useLanguage()
  const { add, saving, problem } = useAddBatch(`/plans/${plan.id}`, onAdded)
  const [recording, setRecording] = useState(false)

  const only = picked.teeth.length === 1 ? clinical.teeth.find((x) => x.code === picked.teeth[0]) : undefined

  const facts = picked.teeth.flatMap((code) => {
    const before = only === undefined ? `${r('tooth', { code })}: ` : ''
    const found = chart.findings.filter((f) => f.toothCode === code && isCurrent(f))
    const planned = plan.procedures.filter((i) => !['Declined', 'Skipped'].includes(i.status) && i.teeth.some((x) => x.toothCode === code))
    return [
      ...(found.length === 0 ? [] : [<div key={code}>{before}<b>{found.map((f) => words.state(f)).join('; ')}</b> <Link to={`/plans/${plan.id}/record/${code}`}>{t('seeRecord')}</Link></div>]),
      ...planned.map((i) => <div key={i.id}>{before}{t('already', { item: itemName(i) })}</div>),
    ]
  })

  return (
    <div className="k-tooth k-add" ref={panel} data-testid="add-items">
      <div className="k-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h3>{only !== undefined ? r('tooth', { code: only.code }) : picked.teeth.length > 0 ? t('teethChosen', { n: picked.teeth.length, codes: picked.teeth.join(', ') }) : t('addItem')}</h3>
          <p className="k-sub">{only !== undefined ? (language === 'vi' ? only.nameVi : only.name) : picked.teeth.length > 0 ? t('letGo') : t('teethOrService')}</p>
        </div>
        {picked.teeth.length > 0 && (
          <div className="k-row">
            <Button onClick={() => setRecording(true)}>{r('record')}</Button>
            {recording && <FindingDialog personId={plan.personId} teeth={picked.teeth} options={clinical} doctorUserId={plan.doctorUserId} onClose={() => setRecording(false)} />}
            <button type="button" className="k-link k-sub" onClick={() => onPick(NOTHING)}>{t('clear')}</button>
          </div>
        )}
      </div>
      {facts.length > 0 && <div className="k-sub">{facts}</div>}
      <ServiceForm plan={plan} chart={chart} open={unplanned(chart)} services={options.services} picked={picked} onPick={onPick} onAdd={(items, doneBy) => void add(items, doneBy)} saving={saving} problem={problem} />
    </div>
  )
}
