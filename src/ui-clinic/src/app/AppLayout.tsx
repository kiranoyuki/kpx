import { Layout, Menu, Space, Typography } from 'antd'
import type { MenuProps } from 'antd'
import { Link, Outlet, useLocation } from 'react-router-dom'

import { HealthWidget } from '../features/system/HealthWidget'
import { LanguageSwitcher } from '../shared/components/LanguageSwitcher'
import { MockUserSwitcher } from '../shared/components/MockUserSwitcher'
import { useT } from '../shared/i18n/messages'
import { shellMessages } from './messages'

const { Sider, Content, Header } = Layout
const { Text } = Typography

const NAV = [
  { path: '/', label: 'nav.overview' },
  { path: '/patients', label: 'nav.patients' },
  { path: '/reception', label: 'nav.reception' },
  { path: '/chairs', label: 'nav.chairs' },
  { path: '/follow-ups', label: 'nav.followUps' },
  { path: '/end-of-shift', label: 'nav.endOfShift' },
  { path: '/appointments', label: 'nav.appointments' },
  { path: '/plans', label: 'nav.plans' },
  { path: '/chart', label: 'nav.chart' },
  { path: '/billing', label: 'nav.billing' },
  { path: '/health', label: 'nav.health' },
  { path: '/settings', label: 'nav.settings' },
] as const

export function AppLayout() {
  const { pathname } = useLocation()
  const t = useT(shellMessages)
  const navItems: MenuProps['items'] = NAV.map(({ path, label }) => ({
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
