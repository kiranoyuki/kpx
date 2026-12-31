/**
 * The slim menu: an icon for every place the chosen role sees, with its name when the
 * pointer or the keyboard is on the menu. On a phone it is a bar at the bottom: the
 * places used most, and the others behind "Thêm".
 */

import { useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'

import { Icon, type IconName } from '../shared/components/Icon'
import { useClinic } from '../shared/desk/api'
import { useT } from '../shared/i18n/messages'
import { canOpen, useViewRole } from '../shared/role/viewRole'
import { shellMessages } from './messages'

interface Badges {
  pendingRequests: number
  lowStock: number
  lateLabOrders: number
}

/** `starts`: the first of the places for running the clinic, under a line. */
const NAV: ReadonlyArray<{ to: string; label: keyof typeof shellMessages.en; icon: IconName; badge?: keyof Badges; starts?: true }> = [
  { to: '/', label: 'nav.today', icon: 'home' },
  { to: '/plans', label: 'nav.plans', icon: 'plans' },
  { to: '/patients', label: 'nav.patients', icon: 'people' },
  { to: '/calendar', label: 'nav.calendar', icon: 'calendar', badge: 'pendingRequests' },
  { to: '/labo', label: 'nav.labo', icon: 'flask', badge: 'lateLabOrders' },
  { to: '/cashier', label: 'nav.cashier', icon: 'wallet', starts: true },
  { to: '/stock', label: 'nav.stock', icon: 'box', badge: 'lowStock' },
  { to: '/prices', label: 'nav.prices', icon: 'tag' },
  { to: '/staff', label: 'nav.staff', icon: 'staff' },
  { to: '/ledger', label: 'nav.ledger', icon: 'book' },
]
/** What fits along the bottom of a phone; a role with no more places than that has them all there. */
const ON_PHONE = 5
const PHONE_FIRST = ['/', '/patients', '/calendar', '/labo']

export function SideMenu() {
  const t = useT(shellMessages)
  const role = useViewRole()
  const { pathname } = useLocation()
  const badges = useClinic<Badges>('/desk/badges').data
  // Once a place is chosen the menu is out of the way, though the pointer is still on it.
  const [chosen, setChosen] = useState(false)
  const [more, setMore] = useState(false)

  const places = NAV.filter(({ to }) => canOpen(role, to))
  const behind = places.length <= ON_PHONE ? [] : places.filter(({ to }) => !PHONE_FIRST.includes(to))
  const countOf = (badge: keyof Badges | undefined): number => (badge === undefined ? 0 : (badges?.[badge] ?? 0))
  return (
    <aside
      className={['k-side', chosen && 'k-chose', more && 'k-more'].filter(Boolean).join(' ')}
      onMouseLeave={() => setChosen(false)} onKeyDown={() => setChosen(false)}
      onClick={(e) => { if (e.target === e.currentTarget) setMore(false) }}
    >
      <div className="k-brand"><i><Icon name="tooth" /></i><div>KPX<span>{t('clinic')}</span></div></div>
      <nav className="k-nav" aria-label={t('nav.label')}>
        {places.map(({ to, label, icon, badge, starts }) => (
          <NavLink key={to} to={to} end={to === '/'} className={[starts && 'k-starts', behind.some((x) => x.to === to) && 'k-behind'].filter(Boolean).join(' ')} onClick={() => { setChosen(true); setMore(false) }}>
            <Icon name={icon} /><span>{t(label)}</span>{countOf(badge) > 0 && <b>{countOf(badge)}</b>}
          </NavLink>
        ))}
        {behind.length > 0 && (
          <button type="button" className={behind.some((x) => pathname.startsWith(x.to)) ? 'k-morebtn k-here' : 'k-morebtn'} aria-expanded={more} onClick={() => setMore(!more)}>
            <Icon name="more" /><span>{t('nav.more')}</span>{!more && behind.some((x) => countOf(x.badge) > 0) && <b aria-hidden="true" />}
          </button>
        )}
      </nav>
    </aside>
  )
}
