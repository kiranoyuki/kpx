/**
 * Adding to the plan under the tooth chart: choose teeth and a service for
 * them, or a service for a jaw, the whole mouth or so many pieces. A service
 * for one tooth makes an item for each chosen; all are saved together. A
 * condition can be recorded from here too, and then services are suggested.
 */

import { Alert, App, Button, Input, InputNumber, Select } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode, type Ref } from 'react'
import { Link } from 'react-router-dom'

import { ApiError } from '../../shared/api/client'
import { deskMessages } from '../../shared/desk/messages'
import { send, usePeople, type PlanItem, type PlanningOptions, type PlanPageData } from '../../shared/desk/api'
import { money } from '../../shared/desk/format'
import { useServiceName } from '../../shared/desk/useServiceName'
import { errorText } from '../../shared/forms/fieldErrors'
import { useLanguage } from '../../shared/i18n/language'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import type { ClinicalOptions, PatientChart } from '../clinical/api'
import { FindingDialog } from '../clinical/FindingDialog'
import { recordMessages } from '../clinical/recordMessages'
import { isCurrent, unplanned } from '../clinical/teeth'
import { useFindingWords } from '../clinical/useFindingWords'
import { planMessages } from './messages'
import { byTooth, linesOf, NOTHING, PLACES, roleOf, type Picked } from './pick'
import { ServicePicker } from './ServicePicker'
import { hints } from './suggest'

interface AddItemsProps {
  plan: PlanPageData
  chart: PatientChart
  options: PlanningOptions
  clinical: ClinicalOptions
  picked: Picked
  onPick: (picked: Picked) => void
  onAdded: (ids: string[]) => void
  itemName: (item: PlanItem) => string
  panel: Ref<HTMLDivElement>
}

export function AddItems({ plan, chart, options, clinical, picked, onPick, onAdded, itemName, panel }: AddItemsProps) {
  const t = useT(planMessages)
  const r = useT(recordMessages)
  const d = useT(deskMessages)
  const words = useFindingWords()
  const nameOf = useServiceName()
  const language = useLanguage()
  const people = usePeople()
  const seesMoney = useSeesMoney()
  const queryClient = useQueryClient()
  const { message } = App.useApp()
  const [quantity, setQuantity] = useState(1)
  const [sessions, setSessions] = useState(1)
  const [note, setNote] = useState('')
  const [why, setWhy] = useState('')
  const [doneBy, setDoneBy] = useState<string | undefined>(plan.doctorUserId)
  const [saving, setSaving] = useState(false)
  const [recording, setRecording] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const open = unplanned(chart)
  const gone = new Set(chart.findings.filter((f) => isCurrent(f) && f.layer === 'Gone').map((f) => f.toothCode))
  const service = options.services.find((s) => s.id === picked.serviceId)
  const lines = linesOf(picked, service, open, gone)
  const places = service === undefined ? undefined : PLACES[service.toothScope]
  const pieces = service?.toothScope === 'Quantity' ? quantity : 1
  const toothOf = (code: string) => clinical.teeth.find((x) => x.code === code)
  const only = picked.teeth.length === 1 ? toothOf(picked.teeth[0] ?? '') : undefined
  const needsWhy = service?.isSpecial === true && plan.justification === null

  const add = async () => {
    if (service === undefined) return
    setSaving(true)
    setProblem(null)
    try {
      const { procedures } = await send<{ procedures: Array<{ id: string }> }>(`/plans/${plan.id}/procedure-batches`, {
        doneBy,
        procedures: lines.map((line) => ({ ...line, serviceCategoryId: service.id, quantity: pieces, plannedSessions: sessions, doctorNote: note, ...(needsWhy ? { clinicalJustification: why } : {}) })),
      })
      await queryClient.invalidateQueries()
      void message.success(procedures.length > 1 ? t('addedMany', { n: procedures.length }) : t('addDone'))
      onAdded(procedures.map((p) => p.id))
    } catch (error) {
      setProblem(error instanceof ApiError && error.code !== 'NETWORK_ERROR' ? error.message : errorText(error))
      setSaving(false)
    }
  }

  const facts = picked.teeth.flatMap((code) => {
    const before = only === undefined ? `${r('tooth', { code })}: ` : ''
    const found = chart.findings.filter((f) => f.toothCode === code && isCurrent(f))
    const planned = plan.procedures.filter((i) => !['Declined', 'Skipped'].includes(i.status) && i.teeth.some((x) => x.toothCode === code))
    return [
      ...(found.length === 0 ? [] : [<div key={code}>{before}<b>{found.map((f) => words.state(f)).join('; ')}</b> <Link to={`/plans/${plan.id}/record/${code}`}>{t('seeRecord')}</Link></div>]),
      ...planned.map((i) => <div key={i.id}>{before}{t('already', { item: itemName(i) })}</div>),
    ]
  })
  const doctors = people.filter((p) => p.role === 'Doctor' && (p.working || p.userId === plan.doctorUserId)).map((p) => ({ value: p.userId, label: p.name }))
  const units = lines.length * pieces * (service?.pricingBasis === 'PerTooth' && service.toothScope !== 'SingleTooth' ? picked.teeth.length : 1)
  const price = service?.unitPriceVnd ?? null
  const says = [
    service === undefined ? t('needsService') : lines.length > 0 ? null : byTooth(service) ? t('needsTooth') : t('needsPlace'),
    service?.toothScope === 'SingleTooth' && lines.length > 1 && t('itemEach'),
    (service?.toothScope === 'MultiTooth' || service?.toothScope === 'Bridge') && picked.teeth.length > 1 && t('itemAll'),
    needsWhy && why.trim() === '' && t('needsWhy'),
    seesMoney && price !== null && units > 0 && (units > 1 ? t('quoteMany', { amount: money(price * units), n: units, unit: money(price) }) : t('quote', { amount: money(price) })),
  ].filter(Boolean).join(' ')

  return (
    <div className="k-tooth k-add" ref={panel} data-testid="add-items">
      <div className="k-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h3>{only !== undefined ? r('tooth', { code: only.code }) : picked.teeth.length > 0 ? t('teethChosen', { n: picked.teeth.length, codes: picked.teeth.join(', ') }) : t('addItem')}</h3>
          <p className="k-sub">{only !== undefined ? (language === 'vi' ? only.nameVi : only.name) : picked.teeth.length > 0 ? t('letGo') : t('teethOrService')}</p>
        </div>
        {picked.teeth.length > 0 && (
          <div className="k-row">
            <Button onClick={() => setRecording(true)}>{r('record')}</Button>
            {recording && <FindingDialog personId={plan.personId} teeth={picked.teeth} options={clinical} doctorUserId={plan.doctorUserId} onClose={() => setRecording(false)} />}
            <button type="button" className="k-link k-sub" onClick={() => onPick(NOTHING)}>{t('clear')}</button>
          </div>
        )}
      </div>
      {facts.length > 0 && <div className="k-sub">{facts}</div>}
      <ServicePicker services={options.services} suggested={hints(options.services, open, picked.teeth)} picked={picked} onPick={onPick} />
      {service !== undefined && (
        <div className="k-chosen" data-testid="chosen-service">
          <b>{nameOf(service.name, service.nameVi)}</b>
          {service.toothScope === 'Bridge' && picked.teeth.length > 0 && (
            <div className="k-seg" role="group" aria-label={t('roles')}>
              <span>{t('roles')}</span>
              {picked.teeth.map((code) => {
                const role = roleOf(picked, code, gone)
                return <button key={code} type="button" onClick={() => onPick({ ...picked, roles: { ...picked.roles, [code]: role === 'Pontic' ? 'Abutment' : 'Pontic' } })}>{code} <b>{d(`part.${role}`)}</b></button>
              })}
            </div>
          )}
          {places !== undefined && (
            <div className="k-seg" role="group" aria-label={t('place')}>
              <span>{t('place')}</span>
              {places.map((area) => <button key={area} type="button" aria-pressed={picked.areas.includes(area)} onClick={() => onPick({ ...picked, areas: places.filter((x) => (x === area) !== picked.areas.includes(x)) })}>{d.value('area', area)}</button>)}
            </div>
          )}
          <div className="k-grid2">
            {service.toothScope === 'Quantity' && <Labelled id="add-quantity" label={t('quantity')}><InputNumber id="add-quantity" min={1} max={99} precision={0} value={quantity} onChange={(n) => setQuantity(n ?? 1)} style={{ width: '100%' }} /></Labelled>}
            <Labelled id="add-sessions" label={t('plannedSessions')}><InputNumber id="add-sessions" min={1} max={60} precision={0} value={sessions} onChange={(n) => setSessions(n ?? 1)} style={{ width: '100%' }} /></Labelled>
            <Labelled id="add-doctor" label={t('proposedBy')}><Select id="add-doctor" value={doneBy} onChange={setDoneBy} options={doctors} /></Labelled>
            <Labelled id="add-note" label={t('note')} optional><Input id="add-note" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" /></Labelled>
            {needsWhy && <Labelled id="add-why" label={t('justification')} wide><Input.TextArea id="add-why" rows={2} value={why} onChange={(e) => setWhy(e.target.value)} /></Labelled>}
          </div>
        </div>
      )}
      {problem !== null && <Alert type="error" showIcon title={problem} />}
      <div className="k-row" style={{ justifyContent: 'space-between' }}>
        <output className="k-sub">{says}</output>
        <Button type="primary" disabled={lines.length === 0 || (needsWhy && why.trim() === '')} loading={saving} onClick={() => void add()}>{lines.length > 1 ? t('addMany', { n: lines.length }) : t('addOk')}</Button>
      </div>
    </div>
  )
}

function Labelled({ id, label, optional = false, wide = false, children }: { id: string; label: string; optional?: boolean; wide?: boolean; children: ReactNode }) {
  const t = useT(planMessages)
  return (
    <div className={wide ? 'k-field k-wide' : 'k-field'}>
      <label htmlFor={id}>{label}{optional && <span className="k-opt">{t('optional')}</span>}</label>
      {children}
    </div>
  )
}
