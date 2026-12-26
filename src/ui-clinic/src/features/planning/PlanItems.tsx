/**
 * The patient's teeth, and the items of the plan under them. While the plan is
 * open the chart is how items are added (`AddItems.tsx`); a closed one only
 * shows it. `?tooth=16` comes with that tooth chosen.
 */

import { Button } from 'antd'
import type { UseQueryResult } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { useClinic, type PlanItem, type PlanningOptions, type PlanPageData } from '../../shared/desk/api'
import { dayMonth, money } from '../../shared/desk/format'
import { Empty, Sheet, Status, Waiting, When } from '../../shared/desk/parts'
import { ON_TEETH } from '../../shared/desk/useItemWords'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import type { ClinicalOptions, PatientChart } from '../clinical/api'
import { Odontogram } from '../clinical/Odontogram'
import { recordMessages } from '../clinical/recordMessages'
import { isCurrent, isMilk, unplanned } from '../clinical/teeth'
import { useFindingWords } from '../clinical/useFindingWords'
import { useAppointmentForms } from '../scheduling/useAppointmentForms'
import { AddItems } from './AddItems'
import { ItemActions } from './ItemActions'
import { ItemCheck } from './ItemCheck'
import { planMessages } from './messages'
import { NOTHING, pickTooth } from './pick'
import { usePlanForms } from './usePlanForms'

export function PlanItems({ plan, chart, live }: { plan: PlanPageData; chart: UseQueryResult<PatientChart>; live: boolean }) {
  const t = useT(planMessages)
  const options = useClinic<PlanningOptions>('/planning-options')
  const clinical = useClinic<ClinicalOptions>('/clinical-options')
  if (chart.data === undefined) return <Sheet title={t('items')} pad><Waiting query={chart} /></Sheet>
  if (options.data === undefined) return <Sheet title={t('items')} pad><Waiting query={options} /></Sheet>
  if (clinical.data === undefined) return <Sheet title={t('items')} pad><Waiting query={clinical} /></Sheet>
  return <Items plan={plan} chart={chart.data} live={live} options={options.data} clinical={clinical.data} />
}

function Items({ plan, chart, live, options, clinical }: { plan: PlanPageData; chart: PatientChart; live: boolean; options: PlanningOptions; clinical: ClinicalOptions }) {
  const t = useT(planMessages)
  const r = useT(recordMessages)
  const words = useFindingWords()
  const forms = usePlanForms()
  const seesMoney = useSeesMoney()
  const panel = useRef<HTMLDivElement>(null)
  const [milkOn, setMilkOn] = useState(false)
  const [added, setAdded] = useState<readonly string[]>([])
  const missing = live ? unplanned(chart) : []
  const [params] = useSearchParams()
  const [asked] = useState(() => (live ? clinical.teeth.find((x) => x.code === params.get('tooth'))?.code : undefined))
  const [picked, setPicked] = useState(() => (asked === undefined ? NOTHING : pickTooth(NOTHING, asked, options.services, missing)))
  useEffect(() => { if (asked !== undefined) panel.current?.scrollIntoView({ block: 'center' }) }, [asked])

  const planned = new Set(plan.procedures.filter((i) => !['Declined', 'Skipped'].includes(i.status)).flatMap((i) => i.teeth.map((x) => x.toothCode)))
  // Never hidden while one of them holds something or is chosen.
  const milkNeeded = [...picked.teeth, ...planned].some(isMilk) || chart.findings.some((f) => isCurrent(f) && isMilk(f.toothCode))
  const first = missing[0]
  const only = missing.length === 1 && first !== undefined ? words.onTooth(first) : ''
  // The latest first: an item just added is right under the form.
  const newest = [...plan.procedures].reverse()
  const proposed = plan.procedures.filter((i) => i.status === 'Proposed')

  const choose = (code: string) => { setPicked(pickTooth(NOTHING, code, options.services, missing)); requestAnimationFrame(() => panel.current?.scrollIntoView({ block: 'center' })) }

  const nudge = first !== undefined && (
    <div className="k-pad k-row k-nudge" data-testid="unplanned">
      <span>{missing.length > 1 ? t('manyUnplanned', { n: missing.length }) : t('oneUnplanned', { what: only.charAt(0).toUpperCase() + only.slice(1) })}</span>
      {!picked.teeth.includes(first.toothCode) && (
        <Button onClick={() => choose(first.toothCode)}>{t('chooseTooth', { code: first.toothCode })}</Button>
      )}
    </div>
  )

  return (
    <>
      <Sheet
        title={live ? t('items') : r('chart')}
        extra={!milkNeeded && <button type="button" className="k-link k-sub" onClick={() => setMilkOn(!milkOn)}>{milkOn ? r('hideMilk') : r('showMilk')}</button>}
      >
        {live && <p className="k-pad" style={{ paddingBottom: 0 }}>{t('pickTeeth')}</p>}
        <Odontogram chart={chart} planned={planned} selected={picked.teeth} milk={milkOn || milkNeeded} onPick={live ? (code) => setPicked(pickTooth(picked, code, options.services, missing)) : undefined} />
        {nudge}
        {live && (
          <AddItems
            key={added[0]} // a new form after each adding; the teeth stay chosen, one often needs more than one service
            plan={plan} chart={chart} options={options} clinical={clinical} picked={picked} onPick={setPicked} itemName={forms.itemName} panel={panel}
            onAdded={(ids) => { setPicked({ ...NOTHING, teeth: picked.teeth, group: picked.group }); setAdded(ids) }}
          />
        )}
      </Sheet>
      <Sheet
        title={<>{t('inPlan')} <span className="k-dim">{plan.procedures.length}</span></>}
        extra={live && proposed.length > 1 && <Button onClick={() => forms.accept(plan, proposed)}>{t('acceptAll', { n: proposed.length })}</Button>}
      >
        {plan.procedures.length === 0 ? <Empty>{t('noItems')}</Empty> : (
          <ul className="k-list">{newest.map((i) => <Item key={i.id} plan={plan} item={i} chart={chart} forms={forms} added={added.includes(i.id)} onSwap={choose} />)}</ul>
        )}
        {seesMoney && (
          <div className="k-pad k-row" style={{ borderTop: '1px solid var(--line)', justifyContent: 'space-between' }}>
            <span>{t('value')} <b className="k-num">{money(plan.valueVnd)}</b> <span className="k-dim">{t('beforeVat')}</span></span>
            <span className="k-row">
              {plan.discount !== null && <span className="k-flag">{t('discounted', { percent: plan.discount.percent, date: dayMonth(plan.discount.expiresOn) })}</span>}
              {live && <button type="button" className="k-link k-sub" onClick={() => forms.discount(plan)}>{plan.discount === null ? t('discount') : t('editDiscount')}</button>}
            </span>
          </div>
        )}
      </Sheet>
    </>
  )
}

function Item({ plan, item, chart, forms, added, onSwap }: { plan: PlanPageData; item: PlanItem; chart: PatientChart; forms: ReturnType<typeof usePlanForms>; added: boolean; onSwap: (toothCode: string) => void }) {
  const t = useT(planMessages)
  const words = useFindingWords()
  const appointments = useAppointmentForms()
  const seesMoney = useSeesMoney()
  const visit = item.nextVisit
  return (
    <li data-testid="plan-item" className={added ? 'k-new' : undefined}>
      <div>
        <b className={item.status === 'Skipped' ? 'k-strike' : ''}>{forms.itemName(item)}</b> {item.isSpecial && <span className="k-flag">{t('special')}</span>}
        <div className="k-row k-sub" style={{ gap: '2px 14px' }}>
          <Status of="proc" value={item.status} />
          {item.serviceCode !== null && <span className="k-num">{item.serviceCode}</span>}
          {item.plannedSessions > 1 && <span className="k-num">{t('sessions', { done: item.sessionsDone, total: item.plannedSessions })}</span>}
          {seesMoney && <span className="k-num">{item.isFree ? t('free') : item.priceVnd === null ? t('noPrice') : money(item.priceVnd)}</span>}
          {visit !== null && <button type="button" className="k-link k-sub" onClick={() => void appointments.openOn(visit.date, visit.id)}><When date={visit.date} time={visit.time} /></button>}
        </div>
        {item.doctorNote !== null && item.doctorNote !== '' && <div className="k-sub">{item.doctorNote}</div>}
        {item.teeth.length > 0 && !ON_TEETH.includes(item.toothScope) && <div className="k-sub">{t('forTeeth', { codes: item.teeth.map((x) => x.toothCode).join(', ') })}</div>}
        {ON_TEETH.includes(item.toothScope) && (
          <div className="k-row k-sub" style={{ gap: '2px 14px' }}>
            {item.teeth.map(({ toothCode }) => {
              const now = item.teeth.length > 1 ? undefined : chart.findings.find((f) => f.toothCode === toothCode && isCurrent(f))
              return <span key={toothCode}><Link to={`/plans/${plan.id}/record/${toothCode}`}>{t('toothRecord', { code: toothCode })}</Link>{now !== undefined && `: ${words.state(now)}`}</span>
            })}
          </div>
        )}
      </div>
      <ItemActions plan={plan} item={item} />
      <ItemCheck plan={plan} item={item} chart={chart} forms={forms} onSwap={onSwap} />
    </li>
  )
}
