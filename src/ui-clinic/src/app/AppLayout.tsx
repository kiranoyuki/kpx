import { Layout, Menu, Space, Typography } from 'antd'
import type { MenuProps } from 'antd'
import { Link, Outlet, useLocation } from 'react-router-dom'

import { InboxBadge } from '../features/notifications/InboxBadge'
import { HealthWidget } from '../features/system/HealthWidget'
import { useMe, type RouteGroup } from '../shared/api/access'
import { LanguageSwitcher } from '../shared/components/LanguageSwitcher'
import { MockUserSwitcher } from '../shared/components/MockUserSwitcher'
import { useT } from '../shared/i18n/messages'
import { shellMessages } from './messages'

const { Sider, Content, Header } = Layout
const { Text } = Typography

/**
 * Each page and the route group it calls (slice S14). The nav shows only the
 * pages the signed-in role reaches, from `GET /api/clinic/me`; a page with no
 * group (overview, health, settings) is everyone's.
 */
const NAV: ReadonlyArray<{ path: string; label: keyof typeof shellMessages.en; group?: RouteGroup }> = [
  { path: '/', label: 'nav.overview' },
  { path: '/patients', label: 'nav.patients', group: 'people' },
  { path: '/reception', label: 'nav.reception', group: 'visits' },
  { path: '/chairs', label: 'nav.chairs', group: 'visits' },
  { path: '/follow-ups', label: 'nav.followUps', group: 'followUps' },
  { path: '/end-of-shift', label: 'nav.endOfShift', group: 'followUps' },
  { path: '/appointments', label: 'nav.appointments', group: 'scheduling' },
  { path: '/requests', label: 'nav.requests', group: 'scheduling' },
  { path: '/plans', label: 'nav.plans', group: 'planning' },
  { path: '/chart', label: 'nav.chart', group: 'clinical' },
  { path: '/billing', label: 'nav.billing', group: 'billing' },
  { path: '/inventory', label: 'nav.inventory', group: 'inventory' },
  { path: '/inbox', label: 'nav.inbox', group: 'notifications' },
  { path: '/attendance', label: 'nav.attendance', group: 'attendance' },
  { path: '/commission', label: 'nav.commission', group: 'payroll' },
  { path: '/payroll', label: 'nav.payroll', group: 'payroll' },
  { path: '/health', label: 'nav.health' },
  { path: '/settings', label: 'nav.settings' },
]

export function AppLayout() {
  const { pathname } = useLocation()
  const t = useT(shellMessages)
  const me = useMe()
  // Until the API answers, show only the pages everyone has: nothing flashes in and out.
  const reaches = (group: RouteGroup | undefined) => group === undefined || (me.data?.groups.includes(group) ?? false)
  const navItems: MenuProps['items'] = NAV.filter(({ group }) => reaches(group)).map(({ path, label }) => ({
    key: path,
    label: <Link to={path}>{t(label)}</Link>,
  }))

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider breakpoint="lg">
        <div
          style={{
            color: 'rgba(255, 255, 255, 0.85)',
            fontWeight: 600,
            fontSize: 18,
            padding: '16px',
          }}
        >
          KPX
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[pathname]}
          items={navItems}
        />
      </Sider>
      <Layout>
        <Header
          style={{
            background: '#fff',
            paddingInline: 24,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <Text strong>{t('header.title')}</Text>
          <Space size="large" align="center">
            {reaches('notifications') && <InboxBadge />}
            <HealthWidget />
            <LanguageSwitcher />
            <MockUserSwitcher />
          </Space>
        </Header>
        <Content style={{ margin: 24, padding: 24, background: '#fff', minWidth: 0 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  )
}
