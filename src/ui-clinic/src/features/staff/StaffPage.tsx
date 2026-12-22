/** "Nhân sự": the people work is recorded for. A name here is bookkeeping, not a login. */

import { Button } from 'antd'
import { Link, useParams } from 'react-router-dom'
import { useState, type ReactNode } from 'react'

import { useClinic, type LedgerEntry } from '../../shared/desk/api'
import { money } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { PageHead, Sheet, Stamp, Waiting, Who } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { LedgerList } from '../ledger/LedgerList'
import { staffMessages } from './messages'
import { useStaffForms, type StaffEntry } from './useStaffForms'

const monthOf = (month: string): string => String(Number(month.slice(5)))

export function StaffPage() {
  const t = useT(staffMessages)
  const d = useT(deskMessages)
  const query = useClinic<{ month: string; staff: StaffEntry[] }>('/desk/staff')
  const forms = useStaffForms()
  const m = monthOf(query.data?.month ?? '')
  return (
    <>
      <PageHead title={t('title')} sub={t('sub')}><Button type="primary" onClick={() => forms.edit()}>{t('add')}</Button></PageHead>
      {query.data === undefined ? <Waiting query={query} /> : (
        <Sheet scroll>
          <table>
            <thead><tr><th>{t('col.name')}</th><th>{t('col.role')}</th><th>{t('col.status')}</th><th className="k-r">{t('col.entries', { m })}</th><th className="k-r">{t('col.commission', { m })}</th><th className="k-r">{t('col.pay')}</th></tr></thead>
            <tbody>
              {query.data.staff.map((s) => (
                <tr key={s.id} className={s.working ? '' : 'k-off'} data-testid="staff-row">
                  <td><Link to={`/staff/${s.id}`}><b>{s.fullName}</b></Link></td><td><Who role={s.role} name={d.value('role', s.role)} /></td><td>{d.value('staff', s.employmentStatus)}</td>
                  <td className="k-r k-num">{s.entries}</td><td className="k-r k-num">{money(s.commissionVnd)}</td><td className="k-r k-num">{money(s.payVnd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Sheet>
      )}
      <p className="k-sub k-row" style={{ marginTop: 12 }}><Link to="/attendance">{t('attendance')}</Link><Link to="/commission">{t('commissions')}</Link><Link to="/payroll">{t('payroll')}</Link></p>
    </>
  )
}

interface OnePerson extends StaffEntry {
  month: string
  commission: Array<{ date: string; patient: string | null; service: string | null; baseVnd: number; amountVnd: number }>
  adjustments: Array<{ reason: string; amountVnd: number }>
}

export function StaffPersonPage() {
  const { staffId = '' } = useParams()
  const t = useT(staffMessages)
  const d = useT(deskMessages)
  const [limit, setLimit] = useState(40)
  const query = useClinic<OnePerson>(`/desk/staff/${staffId}`)
  const s = query.data
  const work = useClinic<{ entries: LedgerEntry[]; total: number }>(s === undefined ? null : `/ledger?byUserId=${s.userId}&limit=${String(limit)}`)
  const forms = useStaffForms()
  if (s === undefined) return <Waiting query={query} />
  const line = (key: string, what: ReactNode, amount: number) => <li key={key}><div>{what}</div><span className="k-num">{money(amount)}</span></li>
  const hours = (s.minutes / 60).toLocaleString('vi-VN', { maximumFractionDigits: 2 })
  return (
    <>
      <PageHead
        title={s.fullName} back={{ to: '/staff', label: t('all') }}
        sub={<span className="k-who"><Stamp role={s.role} />{d.value('role', s.role)}, {d.value('staff', s.employmentStatus).toLowerCase()}</span>}
      >
        {s.wage?.type === 'Hourly' && <Button onClick={() => forms.shift(s)}>{t('shift')}</Button>}
        {s.role !== 'Manager' && <Button onClick={() => forms.edit(s)}>{t('edit')}</Button>}
      </PageHead>
      <div className="k-split">
        <Sheet title={t('work')} extra={<span className="k-sub k-num">{work.data?.total}</span>}>
          {work.data === undefined ? <div className="k-pad"><Waiting query={work} /></div> : <LedgerList entries={work.data.entries} none={t('noWork')} />}
          {work.data !== undefined && work.data.total > work.data.entries.length && <div className="k-pad"><button type="button" className="k-link" onClick={() => setLimit(1000)}>{t('more', { n: work.data.total })}</button></div>}
        </Sheet>
        <aside>
          <Sheet title={t('payOf', { m: monthOf(s.month) })}>
            <ul className="k-list k-pay">
              {line('base', s.wage === null ? t('noWage') : s.wage.type === 'Hourly' ? t('hours', { h: hours, rate: money(s.wage.rateVnd) }) : t('monthly'), s.baseVnd)}
              {s.commission.map((c, i) => line(`c${String(i)}`, <>{t('commission')}<div className="k-sub">{[c.service, c.patient].filter(Boolean).join(', ')}</div></>, c.amountVnd))}
              {s.adjustments.map((a, i) => line(`a${String(i)}`, a.reason, a.amountVnd))}
              <li><div><b>{t('total')}</b></div><b className="k-num">{money(s.payVnd)}</b></li>
            </ul>
          </Sheet>
        </aside>
      </div>
    </>
  )
}
