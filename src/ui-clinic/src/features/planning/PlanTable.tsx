import { Fragment, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import type { PlanEntry, PlanListEntry } from '../../shared/desk/api'
import { dayOf, money, phoneOf, planStage, todayHere } from '../../shared/desk/format'
import { HereLabel } from '../../shared/desk/Here'
import { deskMessages } from '../../shared/desk/messages'
import { Empty, Face, Meter, PatientLink, Status, Who } from '../../shared/desk/parts'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import type { ChartRecord } from '../clinical/api'
import { planMessages } from './messages'
import { RecordTag } from './RecordPlans'

type Row = PlanEntry & Partial<PlanListEntry>

/** Among everybody's plans the patient leads each row; on one patient's page the plan does, with the clinical record it belongs to, and pressing its row opens what `under` says below it. */
export function PlanTable({ plans, withPatient = false, records, under }: { plans: readonly Row[]; withPatient?: boolean; records?: readonly ChartRecord[] | undefined; under?: (plan: Row) => ReactNode }) {
  const t = useT(planMessages)
  const d = useT(deskMessages)
  const nameOf = useServiceName()
  const seesMoney = useSeesMoney()
  const [opened, setOpened] = useState<readonly string[]>([])
  const toggle = (id: string) => setOpened((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
  if (plans.length === 0) return <Empty>{t('none')}</Empty>
  const next = (p: PlanEntry): string => {
    if (p.next === null) return ''
    const at = p.next.at
    const when = at === null ? '' : `${at.slice(0, 10) === todayHere() ? d('today') : dayOf(at)} ${at.slice(11, 16)}`
    return t(`next.${p.next.kind}` as 'next.Complete', { item: nameOf(p.next.item, p.next.itemVi), when })
  }
  return (
    <div className="k-scroll">
      <table className="k-cards">
        <thead><tr><th>{t(withPatient ? 'col.patient' : 'col.plan')}</th><th>{t('col.status')}</th><th>{t('col.done')}</th><th>{t('col.next')}</th>{seesMoney && <th className="k-r">{t('col.value')}</th>}</tr></thead>
        <tbody>
          {plans.map((p) => (
            <Fragment key={p.id}>
              {/* The arrow is the button; the rest of the row is a larger place to press, except its links. */}
              <tr data-testid="plan-row" className={under && 'k-opens'} onClick={under && ((e) => { if ((e.target as Element).closest('a') === null) toggle(p.id) })}>
                <td>
                  {under !== undefined && <button type="button" className="k-arrow" aria-expanded={opened.includes(p.id)} aria-label={t('itemsOf', { title: p.title })} />}
                  {withPatient ? (
                    <div className="k-named"><Face name={p.patientName} /><div>
                      <div className="k-oneline"><b><PatientLink id={p.personId} name={p.patientName} /></b> {p.patientPhone !== undefined && <span className="k-sub k-num">{phoneOf(p.patientPhone)}</span>} <HereLabel lane={p.lane} /></div>
                      <div><Link to={`/plans/${p.id}`}>{p.title}</Link></div>
                      {p.matchedService != null && <div className="k-sub">{t('hasService', { service: nameOf(p.matchedService.name, p.matchedService.nameVi) })}</div>}
                      <div className="k-sub"><Who role="Doctor" name={p.doctorName} /></div>
                    </div></div>
                  ) : <><div className="k-row" style={{ gap: '4px 10px', marginBottom: 4 }}><Link to={`/plans/${p.id}`}><b>{p.title}</b></Link>{records !== undefined && <RecordTag plan={p} records={records} />}</div><div className="k-sub"><Who role="Doctor" name={p.doctorName} /></div></>}
                </td>
                <td data-label={t('col.status')}><Status of="plan" value={planStage(p)} />{p.isSpecial && <div className="k-sub">{t('hasSpecial')}</div>}</td>
                <td data-label={t('col.done')}><Meter done={p.done} total={p.total} bar={p.bar} /></td>
                <td data-label={t('col.next')}>{next(p) || <span className="k-dim">{t('nothing')}</span>}</td>
                {seesMoney && <td className="k-r k-num" data-label={t('col.value')}>{money(p.valueVnd)}</td>}
              </tr>
              {under !== undefined && opened.includes(p.id) && <tr className="k-under"><td colSpan={seesMoney ? 5 : 4}>{under(p)}</td></tr>}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}
