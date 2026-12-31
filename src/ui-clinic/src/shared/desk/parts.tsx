/** The small pieces the manager's screens are built from: stamps, statuses, money, headings. */

import { Button } from 'antd'
import type { UseQueryResult } from '@tanstack/react-query'
import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { ApiError } from '../api/client'
import { errorText } from '../forms/fieldErrors'
import { useT } from '../i18n/messages'
import { canOpen, homeOf, useViewRole } from '../role/viewRole'
import type { Role } from './api'
import { dayOf, todayHere } from './format'
import { deskMessages } from './messages'

/** Who did it, by role. The role never decides who may; it says whose work this is. */
export function Stamp({ role }: { role: Role }) {
  const t = useT(deskMessages)
  return <i className={`k-stamp k-s-${role}`} title={t.value('role', role)}>{t.value('mark', role)}</i>
}

export function Who({ role, name }: { role: Role; name: string }) {
  return <span className="k-who"><Stamp role={role} />{name}</span>
}

export function Whos({ people }: { people: ReadonlyArray<{ role: Role; name: string }> }) {
  const t = useT(deskMessages)
  if (people.length === 0) return <span className="k-dim k-sub">{t('who.nobody')}</span>
  return <span className="k-whos">{people.map((p, i) => <Who key={i} role={p.role} name={p.name} />)}</span>
}

export function Status({ of, value }: { of: 'plan' | 'proc' | 'appt'; value: string }) {
  const t = useT(deskMessages)
  return <span className={`k-st k-${value}`}>{t.value(of, value)}</span>
}

export function Meter({ done, total, bar }: { done: number; total: number; bar: readonly string[] }) {
  if (total === 0) return <span className="k-dim">—</span>
  return (
    <>
      <span className="k-num">{done}/{total}</span>
      <div className="k-meter" aria-hidden="true">
        {bar.map((s, i) => <i key={i} className={s === 'Completed' ? 'k-on' : s === 'InProgress' ? 'k-now' : ''} />)}
      </div>
    </>
  )
}

/** "Hôm nay 09:00" or "05/09 09:00", with the year unless it is this one. */
export function When({ date, time }: { date: string; time: string }) {
  const t = useT(deskMessages)
  return <span className="k-num">{date === todayHere() ? t('today') : dayOf(date)} {time}</span>
}

/** Two letters of a name, "LA" for Nguyễn Thị Lan Anh, to find a row by eye. Only drawn: the name beside it is what is read. */
export function Face({ name }: { name: string }) {
  const letters = name.trim().split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(-2).map((w) => w.charAt(0).toUpperCase()).join('')
  return <i className="k-face" data-letters={letters} aria-hidden="true" />
}

export const PatientLink = ({ id, name }: { id: string; name: string }) => <Link to={`/patients/${id}`}>{name}</Link>

/** Back to where the role starts: Patients for the doctor, Today for the others. */
function HomeLink({ className }: { className?: string }) {
  const t = useT(deskMessages)
  const role = useViewRole()
  return <Link className={className} to={homeOf(role)}>{t(role === 'Doctor' ? 'homePatients' : 'home')}</Link>
}

/** The way back, unless the role does not see where it leads. */
export function BackLink({ to, label }: { to: string; label: string }) {
  const role = useViewRole()
  return canOpen(role, to) ? <Link className="k-back" to={to}>{label}</Link> : <HomeLink className="k-back" />
}

/** `patient`: whose page it is, named over the title and as easy to see. */
export function PageHead({ title, sub, back, patient, children }: { title: string; sub?: ReactNode; back?: { to: string; label: string }; patient?: { id: string; name: string }; children?: ReactNode }) {
  useEffect(() => { document.title = `${title} · KPX` }, [title])
  return (
    <div className="k-head">
      <div className={patient === undefined ? undefined : 'k-named k-whose'}>
        {patient !== undefined && <Face name={patient.name} />}
        <div>
          {back !== undefined && <BackLink {...back} />}
          {patient !== undefined && <b><PatientLink {...patient} /></b>}
          <h1>{title}</h1>
          {sub !== undefined && <div className="k-sub">{sub}</div>}
        </div>
      </div>
      {children !== undefined && <div className="k-row">{children}</div>}
    </div>
  )
}

/** `beside`: next to its title, and `extra` at the other end. */
export function Sheet({ title, beside, extra, children, pad = false, scroll = false }: { title?: ReactNode; beside?: ReactNode; extra?: ReactNode; children: ReactNode; pad?: boolean; scroll?: boolean }) {
  return (
    <section className={`k-sheet${pad ? ' k-pad k-stack' : ''}${scroll ? ' k-scroll' : ''}`}>
      {title !== undefined && <header>{beside ? <div className="k-row"><h2>{title}</h2>{beside}</div> : <h2>{title}</h2>}{extra}</header>}
      {children}
    </section>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="k-empty">{children}</p>

/** A screen before its answer: loading, not found, or what went wrong and a way to try again. */
export function Waiting({ query }: { query: UseQueryResult<unknown> }) {
  const t = useT(deskMessages)
  if (!query.isError) return <p className="k-dim">{t('loading')}</p>
  if (query.error instanceof ApiError && query.error.status === 404) return <><h1>{t('notFound')}</h1><p><HomeLink /></p></>
  return <div className="k-notice k-red k-row" role="alert">{errorText(query.error)}<Button size="small" onClick={() => void query.refetch()}>{t('retry')}</Button></div>
}
