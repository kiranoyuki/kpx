/** The shell: the menu at the side, and along the top the search, the inbox, the language, the role and the way out. */

import { Button } from 'antd'
import { useState } from 'react'
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'

import { InboxBadge } from '../features/notifications/InboxBadge'
import { HealthWidget } from '../features/system/HealthWidget'
import { setSignedOut, useSignedOut } from '../shared/api/actingUser'
import { Icon } from '../shared/components/Icon'
import { LanguageSwitcher } from '../shared/components/LanguageSwitcher'
import { EntryDialogs } from '../shared/desk/EntryDialog'
import { leaving } from '../shared/desk/leaving'
import { useT } from '../shared/i18n/messages'
import { patientSite } from '../shared/patientSite'
import { RolePicker } from '../shared/role/RolePicker'
import { canOpen, homeOf, useViewRole } from '../shared/role/viewRole'
import { FindAnything } from './FindAnything'
import { shellMessages } from './messages'
import { SideMenu } from './SideMenu'

export function AppLayout() {
  const t = useT(shellMessages)
  const role = useViewRole()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const signedOut = useSignedOut()

  if (signedOut) {
    return (
      <div className="k k-gate">
        <div className="k-brand"><i><Icon name="tooth" /></i><div>KPX<span>{t('clinic')}</span></div></div>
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
        <SideMenu />
        <div className="k-page">
          <TopBar />
          <main className="k-main">{canOpen(role, pathname) ? <Outlet /> : <Navigate replace to={homeOf(role)} />}</main>
        </div>
      </div>
    </EntryDialogs>
  )
}

function TopBar() {
  const t = useT(shellMessages)
  const role = useViewRole()
  // On a phone the role, the language and the way out wait behind one button.
  const [open, setOpen] = useState(false)
  return (
    <header className="k-bar">
      <i className="k-logo" aria-hidden="true"><Icon name="tooth" /></i>
      {canOpen(role, '/patients') && <FindAnything />}
      <HealthWidget />
      {role === 'Manager' && <InboxBadge />}
      <button type="button" className="k-iconbtn k-mebtn" aria-expanded={open} aria-label={t('account')} onClick={() => setOpen(!open)}><Icon name="account" /></button>
      <div className={open ? 'k-me k-open' : 'k-me'}>
        <LanguageSwitcher />
        {role === 'Manager' && <a className="k-iconbtn" href={patientSite()} target="_blank" rel="noopener" title={t('patientSite')}><Icon name="site" /><span>{t('patientSite')}</span></a>}
        <RolePicker label={t('viewingAs')} />
        <button type="button" className="k-iconbtn" title={t('signOut')} onClick={() => leaving(() => setSignedOut(true))}><Icon name="leave" /><span>{t('signOut')}</span></button>
      </div>
    </header>
  )
}

/** The detailed pages from before, on a sheet of the same paper. */
export function OlderPage() {
  return <section className="k-sheet k-pad k-older"><Outlet /></section>
}
