/** "Bệnh nhân": find someone by name or phone, and see what is open for them. */

import { Button, Input } from 'antd'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { useState } from 'react'

import { useClinic, usePatientList, type PlanEntry } from '../../shared/desk/api'
import { money, planStage, plain } from '../../shared/desk/format'
import { HERE, HereFilter, HereLabel } from '../../shared/desk/Here'
import { deskMessages } from '../../shared/desk/messages'
import { Empty, PageHead, PatientLink, Sheet, Status, Waiting, When } from '../../shared/desk/parts'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { patientMessages } from './deskMessages'
import { usePatientForms } from './usePatientForms'

export function PatientsPage() {
  const t = useT(patientMessages)
  const d = useT(deskMessages)
  const nameOf = useServiceName()
  const [params, setParams] = useSearchParams()
  const [typed, setTyped] = useState('')
  const query = usePatientList()
  const plans = useClinic<{ plans: PlanEntry[] }>('/plans').data?.plans ?? []
  const forms = usePatientForms()
  const seesMoney = useSeesMoney()
  if (params.has('person')) return <Navigate replace to={`/patients/${params.get('person') ?? ''}`} />

  const wanted = plain(typed.trim())
  const digits = wanted.replace(/\D/g, '')
  // In the address, so Back from a patient returns to the same list.
  const here = params.has(HERE)
  const inClinic = (query.data?.patients ?? []).filter((p) => p.here !== null).sort((a, b) => (a.here?.place ?? 0) - (b.here?.place ?? 0))
  const shown = (here ? inClinic : (query.data?.patients ?? [])).filter((p) => plain(p.fullName).includes(wanted) || (digits !== '' && p.phone.replace(/\D/g, '').includes(digits)))
  return (
    <>
      <PageHead title={t('title')}><Button type="primary" onClick={() => forms.register()}>{t('register')}</Button></PageHead>
      <div className="k-findrow">
        <Input className="k-search" type="search" aria-label={t('search')} placeholder={t('search')} value={typed} onChange={(e) => setTyped(e.target.value)} />
        <HereFilter on={here} count={query.data === undefined ? undefined : inClinic.length} onChange={(on) => setParams(on ? { [HERE]: '1' } : {})} />
      </div>
      {query.data === undefined ? <Waiting query={query} /> : (
        <Sheet scroll>
          {shown.length === 0 ? <Empty>{here && inClinic.length === 0 ? d('here.none') : t('none')}</Empty> : (
            <table>
              <thead><tr><th>{t('col.patient')}</th><th>{t('col.plans')}</th><th>{t('col.next')}</th>{seesMoney && <th className="k-r">{t('col.owed')}</th>}</tr></thead>
              <tbody>
                {shown.map((p) => {
                  const open = plans.filter((x) => x.personId === p.id && ['Draft', 'PendingApproval', 'Active'].includes(x.status))
                  return (
                    <tr key={p.id} data-testid="patient-row">
                      <td><b><PatientLink id={p.id} name={p.fullName} /></b> <HereLabel lane={p.here?.lane} /><div className="k-sub k-num">{p.phone}</div></td>
                      <td>{open.length === 0 ? <span className="k-dim">{t('nothing')}</span> : open.map((x) => <div key={x.id}><Link to={`/plans/${x.id}`}>{x.title}</Link> <Status of="plan" value={planStage(x)} /></div>)}</td>
                      <td>{p.next === null ? <span className="k-dim">{t('notBooked')}</span> : <><When date={p.next.date} time={p.next.time} /><div className="k-sub">{nameOf(p.next.service, p.next.serviceVi) || p.next.notes || t('consultation')}</div></>}</td>
                      {seesMoney && <td className="k-r k-num">{p.owedVnd > 0 ? money(p.owedVnd) : <span className="k-dim">0 đ</span>}</td>}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </Sheet>
      )}
    </>
  )
}
