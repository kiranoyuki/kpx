import { Layout, Menu, Space, Typography } from 'antd'
import type { MenuProps } from 'antd'
import { Link, Outlet, useLocation } from 'react-router-dom'

import { HealthWidget } from '../features/system/HealthWidget'
import { MockUserSwitcher } from '../shared/components/MockUserSwitcher'

const { Sider, Content, Header } = Layout
const { Text } = Typography

const NAV_ITEMS: MenuProps['items'] = [
  { key: '/', label: <Link to="/">Overview</Link> },
  { key: '/patients', label: <Link to="/patients">Patients</Link> },
  { key: '/appointments', label: <Link to="/appointments">Appointments</Link> },
  { key: '/plans', label: <Link to="/plans">Treatment plans</Link> },
  { key: '/chart', label: <Link to="/chart">Clinical record</Link> },
  { key: '/billing', label: <Link to="/billing">Billing</Link> },
  { key: '/health', label: <Link to="/health">Health</Link> },
  { key: '/settings', label: <Link to="/settings">Settings</Link> },
]

export function AppLayout() {
  const { pathname } = useLocation()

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
          items={NAV_ITEMS}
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
          <Text strong>Clinic workspace</Text>
          <Space size="large" align="center">
            <HealthWidget />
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
