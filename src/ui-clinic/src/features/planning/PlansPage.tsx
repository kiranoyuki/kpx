/** "Kế hoạch điều trị": every plan in the clinic, how far it is, and the one thing to do next. */

import { Button } from 'antd'
import { Navigate, useSearchParams } from 'react-router-dom'

import { useClinic, type PlanEntry } from '../../shared/desk/api'
import { deskMessages } from '../../shared/desk/messages'
import { PageHead, Sheet, Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { planMessages } from './messages'
import { PlanTable } from './PlanTable'
import { usePlanForms } from './usePlanForms'

const TABS: Record<string, readonly string[]> = {
  open: ['PendingApproval', 'Draft', 'Active'], Draft: ['Draft'], PendingApproval: ['PendingApproval'], Active: ['Active'], Completed: ['Completed'], Cancelled: ['Cancelled'],
}

export function PlansPage() {
  const t = useT(planMessages)
  const d = useT(deskMessages)
  const [params, setParams] = useSearchParams()
  const query = useClinic<{ plans: PlanEntry[] }>('/plans')
  const forms = usePlanForms()

  // Links from before plans had pages of their own.
  if (params.has('plan')) return <Navigate replace to={`/plans/${params.get('plan') ?? ''}`} />
  if (params.has('person')) return <Navigate replace to={`/patients/${params.get('person') ?? ''}`} />

  const tab = TABS[params.get('status') ?? ''] === undefined ? 'open' : (params.get('status') ?? 'open')
  const inTab = (key: string) => (query.data?.plans ?? []).filter((p) => TABS[key]?.includes(p.status))
  const shown = inTab(tab).sort((a, b) => (TABS[tab]?.indexOf(a.status) ?? 0) - (TABS[tab]?.indexOf(b.status) ?? 0))
  return (
    <>
      <PageHead title={t('title')}><Button type="primary" onClick={() => forms.create()}>{t('new')}</Button></PageHead>
      {query.data === undefined ? <Waiting query={query} /> : (
        <>
          <div className="k-tabs">
            {Object.keys(TABS).map((key) => (
              <button key={key} type="button" aria-pressed={tab === key} onClick={() => setParams(key === 'open' ? {} : { status: key })}>
                {key === 'open' ? t('tab.open') : d.value('plan', key)} <span className="k-num">{inTab(key).length}</span>
              </button>
            ))}
          </div>
          <Sheet><PlanTable plans={shown} withPatient /></Sheet>
        </>
      )}
    </>
  )
}
