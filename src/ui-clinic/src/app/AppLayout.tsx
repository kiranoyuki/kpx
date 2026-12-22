/** The manager's shell: eight places, how much is waiting in three of them, and the way out. */

import { Button } from 'antd'
import { NavLink, Outlet } from 'react-router-dom'

import { InboxBadge } from '../features/notifications/InboxBadge'
import { HealthWidget } from '../features/system/HealthWidget'
import { setSignedOut, useActingUser, useSignedOut } from '../shared/api/actingUser'
import { LanguageSwitcher } from '../shared/components/LanguageSwitcher'
import { useClinic } from '../shared/desk/api'
import { EntryDialogs } from '../shared/desk/EntryDialog'
import { Who } from '../shared/desk/parts'
import { useT } from '../shared/i18n/messages'
import { shellMessages } from './messages'

interface Badges {
  pendingPlans: number
  pendingRequests: number
  lowStock: number
}

const NAV: ReadonlyArray<{ to: string; label: keyof typeof shellMessages.en; badge?: keyof Badges }> = [
  { to: '/', label: 'nav.today' },
  { to: '/plans', label: 'nav.plans', badge: 'pendingPlans' },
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
  const manager = useActingUser()
  const signedOut = useSignedOut()
  const badges = useClinic<Badges>(signedOut ? null : '/desk/badges').data

  if (signedOut) {
    return (
      <div className="k k-gate">
        <div className="k-brand" style={{ padding: 0 }}>KPX<span>{t('clinic')}</span></div>
        <h1>{t('gate')}</h1>
        <Button type="primary" size="large" onClick={() => setSignedOut(false)}>{t('gate.manager')}</Button>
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
            {NAV.map(({ to, label, badge }) => {
              const waiting = badge === undefined ? 0 : (badges?.[badge] ?? 0)
              return <NavLink key={to} to={to} end={to === '/'}>{t(label)}{waiting > 0 && <b>{waiting}</b>}</NavLink>
            })}
          </nav>
          <div className="k-me">
            <Who role="Manager" name={manager.name} />
            <a href={patientSite()} target="_blank" rel="noopener">{t('patientSite')}</a>
            <InboxBadge />
            <button type="button" className="k-link" onClick={() => setSignedOut(true)}>{t('signOut')}</button>
            <LanguageSwitcher />
            <HealthWidget />
          </div>
        </aside>
        <main className="k-main"><Outlet /></main>
      </div>
    </EntryDialogs>
  )
}

/** The detailed pages from before, on a sheet of the same paper. */
export function OlderPage() {
  return <section className="k-sheet k-pad k-older"><Outlet /></section>
}
