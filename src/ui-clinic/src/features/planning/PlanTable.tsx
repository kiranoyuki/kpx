import { Link } from 'react-router-dom'

import type { PlanEntry } from '../../shared/desk/api'
import { dayMonth, money, planStage, todayHere } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { Empty, Meter, PatientLink, Status, Who } from '../../shared/desk/parts'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { planMessages } from './messages'

export function PlanTable({ plans, withPatient = false }: { plans: readonly PlanEntry[]; withPatient?: boolean }) {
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
        <thead><tr><th>{t('col.plan')}</th><th>{t('col.status')}</th><th>{t('col.done')}</th><th>{t('col.next')}</th>{seesMoney && <th className="k-r">{t('col.value')}</th>}</tr></thead>
        <tbody>
          {plans.map((p) => (
            <tr key={p.id} data-testid="plan-row">
              <td>
                <Link to={`/plans/${p.id}`}><b>{p.title}</b></Link>
                {withPatient && <div className="k-sub"><PatientLink id={p.personId} name={p.patientName} /></div>}
                <div className="k-sub"><Who role="Doctor" name={p.doctorName} /></div>
              </td>
              <td><Status of="plan" value={planStage(p)} />{p.isSpecial && <div className="k-sub">{t('hasSpecial')}</div>}</td>
              <td><Meter done={p.done} total={p.total} bar={p.bar} /></td>
              <td>{next(p) || <span className="k-dim">{t('nothing')}</span>}</td>
              {seesMoney && <td className="k-r k-num">{money(p.valueVnd)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
