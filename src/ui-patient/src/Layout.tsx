/**
 * The public layout (slice S17): a top bar and a footer, no sidebar. This is
 * a page for someone who has never seen the clinic, not a workspace — copying
 * the clinic app's shell is the mistake checklist step P5a warns about.
 */

import { Layout, Segmented, Space, Typography } from 'antd'
import { Link, Outlet, useLocation } from 'react-router-dom'

import { CLINIC } from './clinic'
import { useLang, useWords, type Key } from './i18n'

const NAV: ReadonlyArray<[string, Key]> = [
  ['/', 'nav.home'], ['/services', 'nav.services'], ['/book', 'nav.book'], ['/check', 'nav.check'], ['/visit', 'nav.visit'], ['/contact', 'nav.contact'], ['/portal', 'nav.portal'],
]

export function PublicLayout() {
  const { pathname } = useLocation()
  const { lang, setLang } = useLang()
  const t = useWords()
  return (
    <Layout style={{ minHeight: '100vh', background: '#fff' }}>
      <Layout.Header style={{ background: '#fff', borderBottom: '1px solid #f0f0f0', paddingInline: 16, height: 'auto', lineHeight: 'normal' }}>
        <div style={{ maxWidth: 880, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBlock: 12 }}>
          <Link to="/" style={{ fontWeight: 700, fontSize: 18, color: '#0b5cad' }}>{CLINIC.name}</Link>
          <Segmented size="small" value={lang} onChange={(v) => setLang(v as 'vi' | 'en')} options={[{ value: 'vi', label: 'Tiếng Việt' }, { value: 'en', label: 'English' }]} />
        </div>
        {/* Plain links that wrap: on a phone every destination stays visible, none folds into a "more" menu. */}
        <nav aria-label="main" style={{ maxWidth: 880, margin: '0 auto', display: 'flex', flexWrap: 'wrap', gap: '4px 18px', paddingBottom: 10 }}>
          {NAV.map(([path, key]) => (
            <Link key={path} to={path} aria-current={pathname === path ? 'page' : undefined}
              style={{ color: pathname === path ? '#0b5cad' : '#333', fontWeight: pathname === path ? 600 : 400, borderBottom: pathname === path ? '2px solid #0b5cad' : '2px solid transparent', paddingBlock: 4 }}>
              {t(key)}
            </Link>
          ))}
        </nav>
      </Layout.Header>
      <Layout.Content style={{ width: '100%', maxWidth: 880, margin: '0 auto', padding: '24px 16px' }}>
        <Outlet />
      </Layout.Content>
      <Layout.Footer style={{ background: '#f7f9fc', textAlign: 'center' }}>
        <Space wrap size="large">
          <Typography.Text strong>{CLINIC.name}</Typography.Text>
          <a href={CLINIC.phoneHref}>{CLINIC.phone}</a>
          <a href={`mailto:${CLINIC.email}`}>{CLINIC.email}</a>
        </Space>
      </Layout.Footer>
    </Layout>
  )
}
