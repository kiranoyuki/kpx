/**
 * The items of the plan: here one is decided on, worked or deleted, and another
 * is added under the last, in the window the clinical record has for it
 * (`decisions.md`, 2026-12-31).
 */

import { Button } from 'antd'
import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { useClinic, type PlanEntry, type PlanItem, type PlanPageData } from '../../shared/desk/api'
import { dayOf, money } from '../../shared/desk/format'
import { Empty, Sheet, Status, Waiting, When } from '../../shared/desk/parts'
import { ON_TEETH } from '../../shared/desk/useItemWords'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import type { ChartRecord, PatientChart } from '../clinical/api'
import { isCurrent } from '../clinical/teeth'
import { useFindingWords } from '../clinical/useFindingWords'
import { useLabOrders, type LabOrder } from '../lab/api'
import { WhereAtLab } from '../lab/WhereAtLab'
import { useAppointmentForms } from '../scheduling/useAppointmentForms'
import { AddHere } from './AddHere'
import { ItemActions } from './ItemActions'
import { ItemCheck } from './ItemCheck'
import { planMessages } from './messages'
import { isLive } from './openPlan'
import { WhereToAdd } from './RecordPlans'
import { usePlanForms } from './usePlanForms'

/** The latest first. A deleted one is only in the history. Cancelling a plan closes its items the same way: there they say what it was. */
const itemsOf = (plan: PlanPageData): PlanItem[] => plan.procedures.filter((i) => i.status !== 'Skipped' || plan.status === 'Cancelled').reverse()

export function PlanItems({ plan, chart: query, live }: { plan: PlanPageData; chart: UseQueryResult<PatientChart>; live: boolean }) {
  const t = useT(planMessages)
  const forms = usePlanForms()
  const seesMoney = useSeesMoney()
  const orders = useLabOrders({ planId: plan.id }).data?.orders ?? []
  const chart = query.data
  if (chart === undefined) return <Sheet title={t('inPlan')} pad><Waiting query={query} /></Sheet>
  const items = itemsOf(plan)
  const proposed = plan.procedures.filter((i) => i.status === 'Proposed')

  return (
    <Sheet
      title={<>{t('inPlan')} <span className="k-dim">{items.length}</span></>}
      extra={live && proposed.length > 1 && <Button onClick={() => forms.accept(plan, proposed)}>{t('acceptAll', { n: proposed.length })}</Button>}
    >
      {items.length === 0 ? <NoItems plan={plan} records={chart.records} /> : (
        <ul className="k-list">{items.map((i) => <Item key={i.id} plan={plan} item={i} chart={chart} forms={forms} orders={orders} />)}</ul>
      )}
      {live && plan.record.inUse && <AddHere plan={plan} chart={chart} />}
      {items.length > 0 && live && !plan.record.inUse && <p className="k-pad k-sub" style={{ borderTop: '1px solid var(--line)' }}><WhereToAdd plan={plan} records={chart.records} /></p>}
      {seesMoney && (
        <div className="k-pad k-row" style={{ borderTop: '1px solid var(--line)', justifyContent: 'space-between' }}>
          <span>{t('value')} <b className="k-num">{money(plan.valueVnd)}</b> <span className="k-dim">{t('withVat')}</span></span>
          <span className="k-row">
            {plan.discount !== null && <span className="k-flag">{t('discounted', { percent: plan.discount.percent, date: dayOf(plan.discount.expiresOn) })}</span>}
            {live && <button type="button" className="k-link k-sub" onClick={() => forms.discount(plan)}>{plan.discount === null ? t('discount') : t('editDiscount')}</button>}
          </span>
        </div>
      )}
    </Sheet>
  )
}

function NoItems({ plan, records }: { plan: PlanEntry; records: readonly ChartRecord[] }) {
  const t = useT(planMessages)
  return <Empty>{t('noItems')} {isLive(plan) && <WhereToAdd plan={plan} records={records} />}</Empty>
}

/** A plan's items to read, under its line on the patient's page. What is done about one is done on the plan. */
export function ItemsToRead({ plan, records }: { plan: PlanEntry; records: readonly ChartRecord[] }) {
  const query = useClinic<PlanPageData>(`/plans/${plan.id}`)
  const orders = useLabOrders({ planId: plan.id }).data?.orders ?? []
  if (query.data === undefined) return <div className="k-pad"><Waiting query={query} /></div>
  const items = itemsOf(query.data)
  if (items.length === 0) return <NoItems plan={plan} records={records} />
  return <ul className="k-list">{items.map((i) => <li key={i.id} data-testid="service"><ItemFacts item={i} orders={orders} /></li>)}</ul>
}

function ItemFacts({ item, orders, children }: { item: PlanItem; orders: readonly LabOrder[]; children?: ReactNode }) {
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
        {seesMoney && <span className="k-num">{item.isFree ? t('free') : item.priceVnd === null ? t('noPrice') : money(item.priceVnd)}{item.vatAddedVnd > 0 && ` ${t('vatAdded', { amount: money(item.vatAddedVnd) })}`}</span>}
        {visit !== null && <button type="button" className="k-link k-sub" onClick={() => void appointments.openOn(visit.date, visit.id)}><When date={visit.date} time={visit.time} /></button>}
        <WhereAtLab procedureId={item.id} orders={orders} />
      </div>
      {item.doctorNote !== null && item.doctorNote !== '' && <div className="k-sub">{item.doctorNote}</div>}
      {item.teeth.length > 0 && !ON_TEETH.includes(item.toothScope) && <div className="k-sub">{t('forTeeth', { codes: item.teeth.map((x) => x.toothCode).join(', ') })}</div>}
      {children}
    </div>
  )
}

function Item({ plan, item, chart, forms, orders }: { plan: PlanPageData; item: PlanItem; chart: PatientChart; forms: ReturnType<typeof usePlanForms>; orders: readonly LabOrder[] }) {
  const t = useT(planMessages)
  const words = useFindingWords()
  return (
    <li data-testid="plan-item">
      <ItemFacts item={item} orders={orders}>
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
