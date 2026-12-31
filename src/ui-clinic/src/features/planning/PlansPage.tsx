/** "Dịch vụ điều trị": find a plan by patient, phone or treatment, how far it is, and the one thing to do next. */

import { Pagination } from 'antd'
import { Link, Navigate, useSearchParams } from 'react-router-dom'

import { useClinic, type PlanList } from '../../shared/desk/api'
import { phoneOf } from '../../shared/desk/format'
import { HERE, HereFilter, HereLabel } from '../../shared/desk/Here'
import { deskMessages } from '../../shared/desk/messages'
import { Empty, Face, PageHead, PatientLink, Sheet, Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { planMessages } from './messages'
import { PlanSearch } from './PlanSearch'
import { PlanTable } from './PlanTable'

const TABS = ['open', 'Draft', 'Active', 'Completed', 'Cancelled']
/** The tabs whose plans the open one already shows. */
const INSIDE_OPEN = ['Draft', 'Active']

/** Tab, search, page and who is here live in the address, so Back from a plan returns to the same list. */
const listAt = (params: URLSearchParams) => ({
  tab: TABS.find((key) => key === params.get('status')) ?? 'open',
  search: (params.get('q') ?? '').slice(0, 100),
  page: /^[1-9]\d{0,5}$/.test(params.get('page') ?? '') ? Number(params.get('page')) : 1,
  here: params.has(HERE),
})

export function PlansPage() {
  const t = useT(planMessages)
  const d = useT(deskMessages)
  const [params, setParams] = useSearchParams()
  const { tab, search, page, here } = listAt(params)
  const query = useClinic<PlanList>(`/desk/plans?${new URLSearchParams({ tab, search, page: String(page), here: String(here) }).toString()}`)

  // Links from before plans had pages of their own.
  if (params.has('plan')) return <Navigate replace to={`/plans/${params.get('plan') ?? ''}`} />
  if (params.has('person')) return <Navigate replace to={`/patients/${params.get('person') ?? ''}`} />

  /** Another tab, search or filter starts on its first page. */
  const show = (next: { tab?: string; search?: string; page?: number; here?: boolean }, replace = false) => {
    // From the address as it is now: a search asked a moment ago may not be drawn yet.
    const to = { ...listAt(new URLSearchParams(window.location.search)), page: 1, ...next }
    setParams({ ...(to.tab === 'open' ? {} : { status: to.tab }), ...(to.search === '' ? {} : { q: to.search }), ...(to.here ? { [HERE]: '1' } : {}), ...(to.page === 1 ? {} : { page: String(to.page) }) }, { replace })
  }
  const nameOf = (key: string): string => (key === 'open' ? t('tab.open') : d.value('plan', key))
  const list = query.data
  const first = list === undefined ? 0 : (list.page - 1) * list.perPage + 1
  return (
    <>
      <PageHead title={t('title')} />
      <div className="k-findrow">
        <PlanSearch label={t('search')} value={search} onSearch={(text) => show({ search: text }, true)} />
        <HereFilter on={here} count={list?.inClinic} onChange={(on) => show({ here: on })} />
      </div>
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
            ) : here && list.inClinic === 0 ? <Empty>{d('here.none')}</Empty> : <PlanTable plans={list.plans} withPatient />}
            {list.total > 0 && (
              <nav className="k-pages" aria-label={t('pages')}>
                <span className="k-num" data-testid="plan-range">{t('range', { from: first, to: first + list.plans.length - 1, total: list.total })}</span>
                <Pagination
                  current={list.page} pageSize={list.perPage} total={list.total} showSizeChanger={false} hideOnSinglePage
                  onChange={(to) => { show({ page: to }); window.scrollTo({ top: 0 }) }}
                />
              </nav>
            )}
            {list.hereWithoutPlan.length > 0 && (
              <div className="k-alsohere">
                <p>{t('alsoHere')}</p>
                <ul className="k-list">
                  {list.hereWithoutPlan.map((p) => {
                    const ended = (['Completed', 'Cancelled'] as const).filter((key) => p.ended[key] > 0)
                    return (
                      <li key={p.personId} data-testid="here-without-plan">
                        <div className="k-named"><Face name={p.fullName} /><div><b><PatientLink id={p.personId} name={p.fullName} /></b> <span className="k-sub k-num">{phoneOf(p.phone)}</span> <HereLabel lane={p.lane} /></div></div>
                        {ended.length === 0 ? <span className="k-sub">{t('noPlanYet')} <Link to={`/patients/${p.personId}/record`}>{t('record')}</Link></span>
                          : ended.map((key) => <button key={key} type="button" className="k-link k-sub" onClick={() => show({ tab: key })}>{t('seeIn', { n: p.ended[key], tab: nameOf(key) })}</button>)}
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
          </Sheet>
        </>
      )}
    </>
  )
}
