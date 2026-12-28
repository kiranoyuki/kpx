/**
 * The items of the plan. Nothing is added here: that is done on the clinical
 * record, beside the conditions (`AddService.tsx`), and here an item is decided
 * on, worked or deleted (`decisions.md`, 2026-12-27).
 */

import { Button } from 'antd'
import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { useClinic, type PlanItem, type PlanPageData } from '../../shared/desk/api'
import { dayMonth, money } from '../../shared/desk/format'
import { Empty, Sheet, Status, Waiting, When } from '../../shared/desk/parts'
import { ON_TEETH } from '../../shared/desk/useItemWords'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import type { PatientChart } from '../clinical/api'
import { recordMessages } from '../clinical/recordMessages'
import { isCurrent } from '../clinical/teeth'
import { useFindingWords } from '../clinical/useFindingWords'
import { useAppointmentForms } from '../scheduling/useAppointmentForms'
import { ItemActions } from './ItemActions'
import { ItemCheck } from './ItemCheck'
import { planMessages } from './messages'
import { isLive } from './openPlan'
import { usePlanForms } from './usePlanForms'

/** The latest first. A deleted one is only in the history. Cancelling a plan closes its items the same way: there they say what it was. */
const itemsOf = (plan: PlanPageData): PlanItem[] => plan.procedures.filter((i) => i.status !== 'Skipped' || plan.status === 'Cancelled').reverse()

export function PlanItems({ plan, chart: query, live }: { plan: PlanPageData; chart: UseQueryResult<PatientChart>; live: boolean }) {
  const t = useT(planMessages)
  const forms = usePlanForms()
  const seesMoney = useSeesMoney()
  const chart = query.data
  if (chart === undefined) return <Sheet title={t('inPlan')} pad><Waiting query={query} /></Sheet>
  const items = itemsOf(plan)
  const proposed = plan.procedures.filter((i) => i.status === 'Proposed')

  return (
    <Sheet
      title={<>{t('inPlan')} <span className="k-dim">{items.length}</span></>}
      extra={live && proposed.length > 1 && <Button onClick={() => forms.accept(plan, proposed)}>{t('acceptAll', { n: proposed.length })}</Button>}
    >
      {items.length === 0 ? <NoItems plan={plan} /> : (
        <ul className="k-list">{items.map((i) => <Item key={i.id} plan={plan} item={i} chart={chart} forms={forms} />)}</ul>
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
  )
}

function NoItems({ plan }: { plan: PlanPageData }) {
  const t = useT(planMessages)
  const r = useT(recordMessages)
  return <Empty>{t('noItems')} {isLive(plan) && <>{t('addIn')} <Link to={`/plans/${plan.id}/record`}>{r('title')}</Link>.</>}</Empty>
}

/** A plan's items to read, under its line on the patient's page. What is done about one is done on the plan. */
export function ItemsToRead({ planId }: { planId: string }) {
  const query = useClinic<PlanPageData>(`/plans/${planId}`)
  if (query.data === undefined) return <div className="k-pad"><Waiting query={query} /></div>
  const items = itemsOf(query.data)
  if (items.length === 0) return <NoItems plan={query.data} />
  return <ul className="k-list">{items.map((i) => <li key={i.id} data-testid="service"><ItemFacts item={i} /></li>)}</ul>
}

function ItemFacts({ item, children }: { item: PlanItem; children?: ReactNode }) {
  const t = useT(planMessages)
  const appointments = useAppointmentForms()
  const seesMoney = useSeesMoney()
  const itemName = usePlanForms().itemName
  const visit = item.nextVisit
  return (
    <div>
      <b className={item.status === 'Skipped' ? 'k-strike' : ''}>{itemName(item)}</b> {item.isSpecial && <span className="k-flag">{t('special')}</span>}
      <div className="k-row k-sub" style={{ gap: '2px 14px' }}>
        <Status of="proc" value={item.status} />
        {item.serviceCode !== null && <span className="k-num">{item.serviceCode}</span>}
        {item.plannedSessions > 1 && <span className="k-num">{t('sessions', { done: item.sessionsDone, total: item.plannedSessions })}</span>}
        {seesMoney && <span className="k-num">{item.isFree ? t('free') : item.priceVnd === null ? t('noPrice') : money(item.priceVnd)}</span>}
        {visit !== null && <button type="button" className="k-link k-sub" onClick={() => void appointments.openOn(visit.date, visit.id)}><When date={visit.date} time={visit.time} /></button>}
      </div>
      {item.doctorNote !== null && item.doctorNote !== '' && <div className="k-sub">{item.doctorNote}</div>}
      {item.teeth.length > 0 && !ON_TEETH.includes(item.toothScope) && <div className="k-sub">{t('forTeeth', { codes: item.teeth.map((x) => x.toothCode).join(', ') })}</div>}
      {children}
    </div>
  )
}

function Item({ plan, item, chart, forms }: { plan: PlanPageData; item: PlanItem; chart: PatientChart; forms: ReturnType<typeof usePlanForms> }) {
  const t = useT(planMessages)
  const words = useFindingWords()
  return (
    <li data-testid="plan-item">
      <ItemFacts item={item}>
        {ON_TEETH.includes(item.toothScope) && (
          <div className="k-row k-sub" style={{ gap: '2px 14px' }}>
            {item.teeth.map(({ toothCode }) => {
              const now = item.teeth.length > 1 ? undefined : chart.findings.find((f) => f.toothCode === toothCode && isCurrent(f))
              return <span key={toothCode}><Link to={`/plans/${plan.id}/record/${toothCode}`}>{t('toothRecord', { code: toothCode })}</Link>{now !== undefined && `: ${words.state(now)}`}</span>
            })}
          </div>
        )}
      </ItemFacts>
      <ItemActions plan={plan} item={item} chart={chart} />
      <ItemCheck plan={plan} item={item} chart={chart} forms={forms} />
    </li>
  )
}
