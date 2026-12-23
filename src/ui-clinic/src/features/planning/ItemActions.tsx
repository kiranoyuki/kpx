/** The one thing to do next with a plan item, and its alternatives. The same on the plan and beside the tooth. */

import { Button } from 'antd'

import type { PlanItem, PlanPageData } from '../../shared/desk/api'
import { useT } from '../../shared/i18n/messages'
import { planMessages } from './messages'
import { usePlanForms } from './usePlanForms'

export function ItemActions({ plan, item }: { plan: PlanPageData; item: PlanItem }) {
  const t = useT(planMessages)
  const forms = usePlanForms()
  if (['Completed', 'Cancelled'].includes(plan.status) || ['Completed', 'Skipped'].includes(item.status)) return null
  const visit = item.nextVisit
  const recordLabel = item.plannedSessions > 1 ? t('session', { n: item.sessionsDone + 1, total: item.plannedSessions }) : t('result')
  const locked = item.isSpecial && plan.status !== 'Active'
  return (
    <div className="k-row">
      {item.status === 'Proposed' && <><Button type="primary" onClick={() => forms.accept(plan, [item])}>{t('accept')}</Button><Button onClick={() => forms.decline(plan, item)}>{t('decline')}</Button></>}
      {item.status === 'Accepted' && (locked ? <span className="k-sub">{t('startFirst')}</span> : <><Button type="primary" onClick={() => forms.book(plan, item)}>{t('book')}</Button><Button onClick={() => forms.startWork(plan, item)}>{t('doNow')}</Button></>)}
      {item.status === 'Scheduled' && (
        <>
          {/* Booked in name only: its time has passed or was cancelled, so it needs a new one. */}
          {visit === null && <Button type="primary" onClick={() => forms.book(plan, item)}>{t('book')}</Button>}
          <Button type={visit === null ? 'default' : 'primary'} onClick={() => (item.openSession === null ? forms.startWork(plan, item) : forms.session(plan, item))}>{item.openSession === null ? t('startWork') : recordLabel}</Button>
          <Button onClick={() => forms.unbook(item)}>{t('unbook')}</Button>
        </>
      )}
      {item.status === 'InProgress' && (
        <>
          <Button type="primary" onClick={() => forms.session(plan, item)}>{recordLabel}</Button>
          {item.plannedSessions > 1 && visit === null && <Button onClick={() => forms.book(plan, item)}>{t('bookNext')}</Button>}
        </>
      )}
      {item.status === 'Declined' ? <Button onClick={() => forms.repropose(plan, item)}>{t('repropose')}</Button> : <button type="button" className="k-link k-sub" onClick={() => void forms.skip(plan, item)}>{t('skip')}</button>}
    </div>
  )
}
