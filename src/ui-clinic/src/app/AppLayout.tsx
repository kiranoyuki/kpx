/** The shell: the places the chosen role sees, how much is waiting in them, the role, and the way out. */

import { Button } from 'antd'
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'

import { InboxBadge } from '../features/notifications/InboxBadge'
import { HealthWidget } from '../features/system/HealthWidget'
import { setSignedOut, useSignedOut } from '../shared/api/actingUser'
import { LanguageSwitcher } from '../shared/components/LanguageSwitcher'
import { useClinic } from '../shared/desk/api'
import { EntryDialogs } from '../shared/desk/EntryDialog'
import { useT } from '../shared/i18n/messages'
import { RolePicker } from '../shared/role/RolePicker'
import { canOpen, homeOf, useViewRole } from '../shared/role/viewRole'
import { shellMessages } from './messages'

interface Badges {
  pendingRequests: number
  lowStock: number
}

const NAV: ReadonlyArray<{ to: string; label: keyof typeof shellMessages.en; badge?: keyof Badges }> = [
  { to: '/', label: 'nav.today' },
  { to: '/plans', label: 'nav.plans' },
  { to: '/patients', label: 'nav.patients' },
  { to: '/calendar', label: 'nav.calendar', badge: 'pendingRequests' },
  { to: '/cashier', label: 'nav.cashier' },
  { to: '/stock', label: 'nav.stock', badge: 'lowStock' },
  { to: '/staff', label: 'nav.staff' },
  { to: '/ledger', label: 'nav.ledger' },
]

/** The patient app: the clinic's own host without `clinic.`, or its port in development. */
function patientSite(): string {
  const { protocol, hostname, host } = window.location
  return host.startsWith('clinic.') ? `${protocol}//${host.slice('clinic.'.length)}` : `${protocol}//${hostname}:5174`
}

export function AppLayout() {
  const t = useT(shellMessages)
  const role = useViewRole()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const signedOut = useSignedOut()
  const badges = useClinic<Badges>(signedOut ? null : '/desk/badges').data

  if (signedOut) {
    return (
      <div className="k k-gate">
        <div className="k-brand" style={{ padding: 0 }}>KPX<span>{t('clinic')}</span></div>
        <h1>{t('gate')}</h1>
        <RolePicker label={t('gate.role')} size="large" />
        <Button type="primary" size="large" onClick={() => { void navigate(homeOf(role), { replace: true }); setSignedOut(false) }}>{t('gate.enter')}</Button>
        <Button size="large" href={patientSite()}>{t('gate.patient')}</Button>
        <p className="k-sub">{t('gate.note')}</p>
      </div>
    )
  }
  return (
    <EntryDialogs>
      <div className="k k-shell">
        <aside className="k-side">
          <div className="k-brand">KPX<span>{t('clinic')}</span></div>
          <nav className="k-nav" aria-label={t('nav.label')}>
            {NAV.filter(({ to }) => canOpen(role, to)).map(({ to, label, badge }) => {
              const waiting = badge === undefined ? 0 : (badges?.[badge] ?? 0)
              return <NavLink key={to} to={to} end={to === '/'}>{t(label)}{waiting > 0 && <b>{waiting}</b>}</NavLink>
            })}
          </nav>
          <div className="k-me">
            <RolePicker label={t('viewingAs')} />
            {role === 'Manager' && <><a href={patientSite()} target="_blank" rel="noopener">{t('patientSite')}</a><InboxBadge /></>}
            <button type="button" className="k-link" onClick={() => setSignedOut(true)}>{t('signOut')}</button>
            <LanguageSwitcher />
            <HealthWidget />
          </div>
        </aside>
        <main className="k-main">{canOpen(role, pathname) ? <Outlet /> : <Navigate replace to={homeOf(role)} />}</main>
      </div>
    </EntryDialogs>
  )
}

/** The detailed pages from before, on a sheet of the same paper. */
export function OlderPage() {
  return <section className="k-sheet k-pad k-older"><Outlet /></section>
}
