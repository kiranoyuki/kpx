/** "Labo": every piece of work at an outside labo, what is late, and what came back and waits for its patient. Beside it, what each labo costs. */

import { Button, Pagination, Select } from 'antd'
import { Link, Navigate, useSearchParams } from 'react-router-dom'

import { useClinic } from '../../shared/desk/api'
import { Empty, PageHead, Sheet, Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { PlanSearch } from '../planning/PlanSearch'
import { useLabs, type LabOrderList } from './api'
import { LabCostsView } from './LabCostsView'
import { labMessages } from './messages'
import { OrderTable } from './OrderTable'
import { useLabForms } from './useLabForms'

type Show = 'open' | 'done'
/** What is shown lives in the address, so Back from a patient returns to the same list. */
const listAt = (params: URLSearchParams) => ({
  show: (params.get('show') === 'done' ? 'done' : 'open') as Show,
  search: (params.get('q') ?? '').slice(0, 100),
  labId: params.get('lab') ?? '',
  page: /^[1-9]\d{0,5}$/.test(params.get('page') ?? '') ? Number(params.get('page')) : 1,
})

export function LabPage({ costs = false }: { costs?: boolean }) {
  const t = useT(labMessages)
  const forms = useLabForms()
  const seesMoney = useSeesMoney()
  const now = useClinic<LabOrderList>('/lab-orders').data
  if (costs && !seesMoney) return <Navigate replace to="/labo" />
  return (
    <>
      <PageHead title={t('title')} sub={now && t(now.late > 0 ? 'summaryLate' : 'summary', { n: now.open, late: now.late })}>
        <Button type="primary" onClick={() => void forms.sendFor()}>{t('send')}</Button>
      </PageHead>
      {seesMoney && (
        <nav className="k-tabs" aria-label={t('parts')}>
          <Link to="/labo" aria-current={costs ? undefined : 'page'}>{t('part.orders')}</Link>
          <Link to="/labo/costs" aria-current={costs ? 'page' : undefined}>{t('part.costs')}</Link>
        </nav>
      )}
      {costs ? <LabCostsView /> : <LabOrders />}
    </>
  )
}

function LabOrders() {
  const t = useT(labMessages)
  const [params, setParams] = useSearchParams()
  const { show, search, labId, page } = listAt(params)
  const labs = useLabs().data?.labs ?? []
  const query = useClinic<LabOrderList>(`/lab-orders?${new URLSearchParams({ show, search, labId, page: String(page) }).toString()}`)
  const list = query.data

  /** Another search, labo or list starts on its first page. */
  const go = (next: Partial<ReturnType<typeof listAt>>, replace = false) => {
    // From the address as it is now: a search asked a moment ago may not be drawn yet.
    const to = { ...listAt(new URLSearchParams(window.location.search)), page: 1, ...next }
    setParams({ ...(to.show === 'open' ? {} : { show: to.show }), ...(to.search === '' ? {} : { q: to.search }), ...(to.labId === '' ? {} : { lab: to.labId }), ...(to.page === 1 ? {} : { page: String(to.page) }) }, { replace })
  }
  return (
    <>
      <div className="k-findrow">
        <PlanSearch label={t('search')} value={search} onSearch={(text) => go({ search: text }, true)} />
        <Select aria-label={t('byLab')} value={labId} style={{ width: 190 }} onChange={(id: string) => go({ labId: id })} options={[{ value: '', label: t('everyLab') }, ...labs.map((l) => ({ value: l.id, label: l.name }))]} />
        <div className="k-whoshow" role="group" aria-label={t('which')}>
          {(['open', 'done'] as const).map((key) => <button key={key} type="button" aria-pressed={show === key} onClick={() => go({ show: key })}>{t(key)} <span className="k-num">{list?.counts[key]}</span></button>)}
        </div>
      </div>
      {list === undefined ? <Waiting query={query} /> : (
        <Sheet>
          {list.total === 0 ? <Empty>{t(search === '' && labId === '' ? 'none' : 'noMatch')}</Empty> : <OrderTable orders={list.orders} open={show === 'open'} />}
          {show === 'done' && list.total > list.perPage && (
            <nav className="k-pages" aria-label={t('pages')}>
              <Pagination current={list.page} pageSize={list.perPage} total={list.total} showSizeChanger={false} onChange={(to) => { go({ page: to }); window.scrollTo({ top: 0 }) }} />
            </nav>
          )}
        </Sheet>
      )}
    </>
  )
}
