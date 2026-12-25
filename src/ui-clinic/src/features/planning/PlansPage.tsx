/** "Kế hoạch điều trị": find a plan by patient, phone or treatment, how far it is, and the one thing to do next. */

import { Button, Pagination } from 'antd'
import { Navigate, useSearchParams } from 'react-router-dom'

import { useClinic, type PlanList } from '../../shared/desk/api'
import { deskMessages } from '../../shared/desk/messages'
import { Empty, PageHead, Sheet, Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { planMessages } from './messages'
import { PlanSearch } from './PlanSearch'
import { PlanTable } from './PlanTable'
import { usePlanForms } from './usePlanForms'

const TABS = ['open', 'Draft', 'Active', 'Completed', 'Cancelled']
/** The tabs whose plans the open one already shows. */
const INSIDE_OPEN = ['Draft', 'Active']

export function PlansPage() {
  const t = useT(planMessages)
  const d = useT(deskMessages)
  const [params, setParams] = useSearchParams()
  const forms = usePlanForms()
  // Tab, search and page live in the address, so Back from a plan returns to the same list.
  const tab = TABS.find((key) => key === params.get('status')) ?? 'open'
  const search = (params.get('q') ?? '').slice(0, 100)
  const page = /^[1-9]\d{0,5}$/.test(params.get('page') ?? '') ? Number(params.get('page')) : 1
  const query = useClinic<PlanList>(`/desk/plans?${new URLSearchParams({ tab, search, page: String(page) }).toString()}`)

  // Links from before plans had pages of their own.
  if (params.has('plan')) return <Navigate replace to={`/plans/${params.get('plan') ?? ''}`} />
  if (params.has('person')) return <Navigate replace to={`/patients/${params.get('person') ?? ''}`} />

  /** Another tab or search starts on its first page. */
  const show = (next: { tab?: string; search?: string; page?: number }, replace = false) => {
    const to = { tab, search, page: 1, ...next }
    setParams({ ...(to.tab === 'open' ? {} : { status: to.tab }), ...(to.search === '' ? {} : { q: to.search }), ...(to.page === 1 ? {} : { page: String(to.page) }) }, { replace })
  }
  const nameOf = (key: string): string => (key === 'open' ? t('tab.open') : d.value('plan', key))
  const list = query.data
  const first = list === undefined ? 0 : (list.page - 1) * list.perPage + 1
  return (
    <>
      <PageHead title={t('title')}><Button type="primary" onClick={() => forms.create()}>{t('new')}</Button></PageHead>
      <div style={{ marginBottom: 14 }}><PlanSearch label={t('search')} value={search} onSearch={(text) => show({ search: text }, true)} /></div>
      {list === undefined ? <Waiting query={query} /> : (
        <>
          <div className="k-tabs">
            {TABS.map((key) => (
              <button key={key} type="button" aria-pressed={tab === key} onClick={() => show({ tab: key })}>
                {nameOf(key)} <span className="k-num">{list.counts[key]}</span>
              </button>
            ))}
          </div>
          <Sheet>
            {list.total === 0 && search !== '' ? (
              <Empty>
                {t('noMatch', { search })}
                {TABS.filter((key) => key !== 'open' && key !== tab && !(tab === 'open' && INSIDE_OPEN.includes(key)) && (list.counts[key] ?? 0) > 0).map((key) => (
                  <span key={key}> <button type="button" className="k-link" onClick={() => show({ tab: key })}>{t('seeIn', { n: list.counts[key] ?? 0, tab: nameOf(key) })}</button></span>
                ))}
              </Empty>
            ) : <PlanTable plans={list.plans} withPatient />}
            {list.total > 0 && (
              <nav className="k-pages" aria-label={t('pages')}>
                <span className="k-num" data-testid="plan-range">{t('range', { from: first, to: first + list.plans.length - 1, total: list.total })}</span>
                <Pagination
                  current={list.page} pageSize={list.perPage} total={list.total} showSizeChanger={false} hideOnSinglePage
                  onChange={(to) => { show({ page: to }); window.scrollTo({ top: 0 }) }}
                />
              </nav>
            )}
          </Sheet>
        </>
      )}
    </>
  )
}
