import type { IconName } from '../shared/components/Icon'
import type { shellMessages } from './messages'

export interface Badges {
  pendingRequests: number
  lowStock: number
  lateLabOrders: number
}

export interface Place {
  to: string
  label: keyof typeof shellMessages.en
  icon: IconName
  badge?: keyof Badges
  /** The first of the places for running the clinic, under a line. */
  starts?: true
}

/** The places of the app, in the order of the menu. */
export const NAV: readonly Place[] = [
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
  { to: '/questions', label: 'nav.questions', icon: 'asks' },
]
