/** "Nhân sự": the people work is recorded for. A name here is bookkeeping, not a login. */

import { Button, Input, Select } from 'antd'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useState, type ReactNode } from 'react'

import { useClinic, type LedgerEntry, type Role } from '../../shared/desk/api'
import { fullDate, money, phoneOf, weekdayName } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { Empty, PageHead, Sheet, Waiting, Who } from '../../shared/desk/parts'
import { useLanguage } from '../../shared/i18n/language'
import { useT } from '../../shared/i18n/messages'
import { LedgerList } from '../ledger/LedgerList'
import { staffMessages } from './messages'
import { findStaff, hasWage, sameNumber, SHOW, SHOWS, WEEK, type OnePerson, type StaffEntry } from './staff'
import { useStaffForms } from './useStaffForms'

const monthOf = (month: string): string => String(Number(month.slice(5)))
const ROLES: readonly Role[] = ['Manager', 'Doctor', 'Assistant', 'Receptionist', 'Accountant']

function Standing({ status }: { status: string }) {
  const d = useT(deskMessages)
  return <span className={`k-st k-on-${status}`}>{d.value('staff', status)}</span>
}

/** What is agreed with them, and the way to change it. Whoever has left is shown it only. */
function WageCell({ of: s, change }: { of: StaffEntry; change: () => void }) {
  const t = useT(staffMessages)
  const words = (w: { type: 'Monthly' | 'Hourly'; rateVnd: number }) => <>{money(w.rateVnd)} <small>/ {t(`unit.${w.type}`).toLowerCase()}</small></>
  const now = hasWage(s) && s.wage !== null ? words(s.wage) : null
  if (s.employmentStatus === 'Departed') return now
  return (
    <div>
      <button type="button" className={now === null ? 'k-wage k-unset' : 'k-wage'} aria-label={`${t(now === null ? 'setWage' : 'changeWage')} ${s.fullName}`} onClick={change}>{now ?? t('setWage')}</button>
      {s.nextWage !== null && <div className="k-sub">{t('wageNext', { from: fullDate(s.nextWage.from), rate: money(s.nextWage.rateVnd) })}</div>}
    </div>
  )
}

export function StaffPage() {
  const t = useT(staffMessages)
  const d = useT(deskMessages)
  const query = useClinic<{ month: string; staff: StaffEntry[] }>('/desk/staff')
  const forms = useStaffForms()
  const [typed, setTyped] = useState('')
  // Who is shown is in the address, so Back from a person returns to the same list.
  const [params, setParams] = useSearchParams()
  const show = SHOWS.find((x) => x === params.get('show')) ?? 'working'
  const role = ROLES.find((r) => r === params.get('role')) ?? null
  const choose = (next: { show?: string; role?: string | null }) => {
    const to = { show, role, ...next }
    setParams({ ...(to.show === 'working' ? {} : { show: to.show }), ...(to.role === null ? {} : { role: to.role }) }, { replace: true })
  }
  const m = monthOf(query.data?.month ?? '')
  const staff = query.data?.staff ?? []
  const found = findStaff(staff, typed, role)
  const shown = found.filter(SHOW[show])
  const elsewhere = typed.trim() === '' ? 0 : found.length - shown.length
  return (
    <>
      <PageHead title={t('title')} sub={t('sub')}><Button type="primary" onClick={() => forms.edit()}>{t('add')}</Button></PageHead>
      <div className="k-findrow">
        <Input className="k-search" type="search" aria-label={t('find')} placeholder={t('find')} value={typed} onChange={(e) => setTyped(e.target.value)} />
        <div className="k-whoshow" role="group" aria-label={t('show')}>
          {SHOWS.map((x) => <button key={x} type="button" aria-pressed={x === show} onClick={() => choose({ show: x })}>{t(`show.${x}`)} <span className="k-num">{query.data && staff.filter(SHOW[x]).length}</span></button>)}
        </div>
        <Select aria-label={t('role')} value={role ?? ''} onChange={(r) => choose({ role: r === '' ? null : r })} style={{ minWidth: 140 }} options={[{ value: '', label: t('anyRole') }, ...ROLES.map((r) => ({ value: r, label: d.value('role', r) }))]} />
      </div>
      {query.data === undefined ? <Waiting query={query} /> : (
        <Sheet scroll>
          {shown.length === 0 ? <Empty>{t('nobody')}</Empty> : (
            <table className="k-cards k-stafftable">
              <thead><tr><th>{t('col.name')}</th><th>{t('col.role')}</th><th>{t('col.status')}</th><th className="k-r">{t('col.wage')}</th><th className="k-r">{t('col.entries', { m })}</th><th className="k-r">{t('col.commission', { m })}</th><th className="k-r">{t('col.pay')}</th><th><span className="k-sr">{t('edit')}</span></th></tr></thead>
              <tbody>
                {shown.map((s) => (
                  <tr key={s.id} className={s.working ? '' : 'k-off'} data-testid="staff-row">
                    <td><Link to={`/staff/${s.id}`}><b>{s.fullName}</b></Link> {sameNumber(staff, s.phone, s.id) !== undefined && <span className="k-flag">{t('sameNumber')}</span>}<div className="k-sub k-num">{phoneOf(s.phone)}</div></td>
                    <td><Who role={s.role} name={d.value('role', s.role)} /></td><td><Standing status={s.employmentStatus} /></td>
                    <td className="k-r k-num" data-label={t('col.wage')}><WageCell of={s} change={() => forms.wageById(s.id)} /></td>
                    <td className="k-r k-num" data-label={t('col.entries', { m })}>{s.entries}</td><td className="k-r k-num" data-label={t('col.commission', { m })}>{money(s.commissionVnd)}</td><td className="k-r k-num" data-label={t('col.pay')}>{money(s.payVnd)}</td>
                    <td className="k-r"><button type="button" className="k-link k-sub" aria-label={`${t('edit')} ${s.fullName}`} onClick={() => forms.editById(s.id)}>{t('edit')}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {elsewhere > 0 && <p className="k-pad k-sub">{t('elsewhere', { n: elsewhere, show: t(`show.${show}`) })} <button type="button" className="k-link" onClick={() => choose({ show: 'all' })}>{t('showAll')}</button></p>}
        </Sheet>
      )}
      <p className="k-sub k-row" style={{ marginTop: 12 }}><Link to="/attendance">{t('attendance')}</Link><Link to="/commission">{t('commissions')}</Link><Link to="/payroll">{t('payroll')}</Link></p>
    </>
  )
}

function Facts({ of: s }: { of: OnePerson }) {
  const t = useT(staffMessages)
  const fact = (name: string, value: string | null) => <div key={name}><dt>{name}</dt><dd className={value === null ? 'k-dim' : undefined}>{value ?? t('unknown')}</dd></div>
  return (
    <Sheet title={t('about')}>
      <dl className="k-facts">
        {fact(t('phone'), phoneOf(s.phone))}{fact(t('email'), s.email)}{fact(t('since'), fullDate(s.joinDate))}
        {s.endDate !== null && fact(t('lastDay'), fullDate(s.endDate))}
        {s.role === 'Doctor' && <>{fact(t('specialty'), s.specialty)}{fact(t('licence'), s.licenseNumber)}</>}
      </dl>
    </Sheet>
  )
}

function Wages({ of: s, change }: { of: OnePerson; change: () => void }) {
  const t = useT(staffMessages)
  const left = s.employmentStatus === 'Departed'
  return (
    <Sheet title={t('wages')} extra={!left && <button type="button" className="k-link k-sub" onClick={change}>{t(hasWage(s) ? 'changeWage' : 'setWage')}</button>}>
      {s.wages.length === 0 ? <Empty>{t('noWage')}</Empty> : (
        <ul className="k-list k-pay">
          {s.wages.map((w) => (
            <li key={w.from} className={w.state === 'Past' ? 'k-dim' : undefined} data-testid="wage-row">
              <div>{t('startsOn', { from: fullDate(w.from) })}<div className="k-sub">{[w.state === 'Past' || left ? '' : t(`state.${w.state}`), w.reason ?? ''].filter(Boolean).join(' · ')}</div></div>
              <span className="k-num">{money(w.rateVnd)} / {t(`unit.${w.type}`).toLowerCase()}</span>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}

function Hours({ of: s, change }: { of: OnePerson; change: () => void }) {
  const t = useT(staffMessages)
  const language = useLanguage()
  return (
    <Sheet title={t('week')} extra={<button type="button" className="k-link k-sub" onClick={change}>{t(s.hours.length > 0 ? 'changeWeek' : 'setWeek')}</button>}>
      {s.hours.length === 0 ? <Empty>{t('noWeek')}</Empty> : (
        <ul className="k-list k-pay" data-testid="week">
          {WEEK.map((day) => ({ day, stretches: s.hours.filter((h) => h.weekday === day) })).filter((x) => x.stretches.length > 0).map((x) => (
            <li key={x.day}><div>{weekdayName(x.day, language)}</div><span className="k-num">{x.stretches.map((h) => `${h.from}–${h.until}`).join(', ')}</span></li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}

export function StaffPersonPage() {
  const { staffId = '' } = useParams()
  const t = useT(staffMessages)
  const d = useT(deskMessages)
  const [limit, setLimit] = useState(40)
  const query = useClinic<OnePerson>(`/desk/staff/${staffId}`)
  const s = query.data
  const work = useClinic<{ entries: LedgerEntry[]; total: number }>(s === undefined ? null : `/ledger?byUserId=${s.userId}&limit=${String(limit)}`)
  const everyone = useClinic<{ staff: StaffEntry[] }>('/desk/staff').data?.staff ?? []
  const forms = useStaffForms()
  if (s === undefined) return <Waiting query={query} />
  const twin = sameNumber(everyone, s.phone, s.id)
  const end = forms.ending(s)
  const line = (key: string, what: ReactNode, amount: number) => <li key={key}><div>{what}</div><span className="k-num">{money(amount)}</span></li>
  const hours = (s.minutes / 60).toLocaleString('vi-VN', { maximumFractionDigits: 2 })
  return (
    <>
      <PageHead
        title={s.fullName} back={{ to: '/staff', label: t('all') }}
        sub={<span className="k-row"><Who role={s.role} name={d.value('role', s.role)} /><Standing status={s.employmentStatus} /></span>}
      >
        {s.working && s.wage?.type === 'Hourly' && <Button onClick={() => forms.shift(s)}>{t('shift')}</Button>}
        <Button onClick={() => forms.edit(s)}>{t('edit')}</Button>
        {end !== undefined && <Button danger onClick={end.run}>{end.label}</Button>}
        {s.employmentStatus === 'Departed' && <Button type="primary" onClick={() => forms.comeBack(s)}>{t('return')}</Button>}
      </PageHead>
      {twin !== undefined && <p className="k-notice" style={{ marginBottom: 16 }}>{t('twinOf', { who: `${twin.fullName}, ${d.value('role', twin.role)}` })}{s.canDelete && ` ${t('twinErase')}`}</p>}
      <div className="k-split">
        <div className="k-stack">
        <Facts of={s} />
        <Sheet title={t('work')} extra={<span className="k-sub k-num">{work.data?.total}</span>}>
          {work.data === undefined ? <div className="k-pad"><Waiting query={work} /></div> : <LedgerList entries={work.data.entries} none={t('noWork')} />}
          {work.data !== undefined && work.data.total > work.data.entries.length && <div className="k-pad"><button type="button" className="k-link" onClick={() => setLimit(1000)}>{t('more', { n: work.data.total })}</button></div>}
        </Sheet>
        </div>
        <aside className="k-stack">
          <Sheet title={t('payOf', { m: monthOf(s.month) })}>
            <ul className="k-list k-pay">
              {line('base', s.wage === null ? t('noWage') : s.wage.type === 'Hourly' ? t('hours', { h: hours, rate: money(s.wage.rateVnd) }) : t('monthly'), s.baseVnd)}
              {s.commission.map((c, i) => line(`c${String(i)}`, <>{t('commission')}<div className="k-sub">{[c.service, c.patient].filter(Boolean).join(', ')}</div></>, c.amountVnd))}
              {s.adjustments.map((a, i) => line(`a${String(i)}`, a.reason, a.amountVnd))}
              <li><div><b>{t('total')}</b></div><b className="k-num">{money(s.payVnd)}</b></li>
            </ul>
          </Sheet>
          <Wages of={s} change={() => forms.wage(s)} />
          {s.role === 'Doctor' && s.employmentStatus !== 'Departed' && <Hours of={s} change={() => forms.hours(s)} />}
        </aside>
      </div>
    </>
  )
}
