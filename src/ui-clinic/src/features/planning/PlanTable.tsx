import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import type { PlanEntry, PlanListEntry } from '../../shared/desk/api'
import { dayMonth, money, phoneOf, planStage, todayHere } from '../../shared/desk/format'
import { HereLabel } from '../../shared/desk/Here'
import { deskMessages } from '../../shared/desk/messages'
import { Empty, Meter, PatientLink, Status, Who } from '../../shared/desk/parts'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { planMessages } from './messages'

type Row = PlanEntry & Partial<PlanListEntry>

/** Among everybody's plans the patient leads each row; on one patient's page the plan does, and `under` can say more below it. */
export function PlanTable({ plans, withPatient = false, under }: { plans: readonly Row[]; withPatient?: boolean; under?: (plan: Row) => ReactNode }) {
  const t = useT(planMessages)
  const d = useT(deskMessages)
  const nameOf = useServiceName()
  const seesMoney = useSeesMoney()
  if (plans.length === 0) return <Empty>{t('none')}</Empty>
  const next = (p: PlanEntry): string => {
    if (p.next === null) return ''
    const at = p.next.at
    const when = at === null ? '' : `${at.slice(0, 10) === todayHere() ? d('today') : dayMonth(at)} ${at.slice(11, 16)}`
    return t(`next.${p.next.kind}` as 'next.Complete', { item: nameOf(p.next.item, p.next.itemVi), when })
  }
  return (
    <div className="k-scroll">
      <table>
        <thead><tr><th>{t(withPatient ? 'col.patient' : 'col.plan')}</th><th>{t('col.status')}</th><th>{t('col.done')}</th><th>{t('col.next')}</th>{seesMoney && <th className="k-r">{t('col.value')}</th>}</tr></thead>
        <tbody>
          {plans.map((p) => (
            <Fragment key={p.id}>
              <tr data-testid="plan-row">
                <td>
                  {withPatient ? (
                    <>
                      <div className="k-oneline"><b><PatientLink id={p.personId} name={p.patientName} /></b> {p.patientPhone !== undefined && <span className="k-sub k-num">{phoneOf(p.patientPhone)}</span>} <HereLabel lane={p.lane} /></div>
                      <div><Link to={`/plans/${p.id}`}>{p.title}</Link></div>
                      {p.matchedService != null && <div className="k-sub">{t('hasService', { service: nameOf(p.matchedService.name, p.matchedService.nameVi) })}</div>}
                    </>
                  ) : <Link to={`/plans/${p.id}`}><b>{p.title}</b></Link>}
                  <div className="k-sub"><Who role="Doctor" name={p.doctorName} /></div>
                </td>
                <td><Status of="plan" value={planStage(p)} />{p.isSpecial && <div className="k-sub">{t('hasSpecial')}</div>}</td>
                <td><Meter done={p.done} total={p.total} bar={p.bar} /></td>
                <td>{next(p) || <span className="k-dim">{t('nothing')}</span>}</td>
                {seesMoney && <td className="k-r k-num">{money(p.valueVnd)}</td>}
              </tr>
              {under !== undefined && <tr className="k-under"><td colSpan={seesMoney ? 5 : 4}>{under(p)}</td></tr>}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}
