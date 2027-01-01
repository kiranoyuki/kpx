/**
 * A service for the chosen teeth: the clinic's list, what the chosen one still
 * needs, and the button that adds it. The teeth are chosen around it, in
 * `AddService.tsx`.
 */

import { Alert, Button, Input, InputNumber, Select } from 'antd'
import { useState, type ReactNode } from 'react'

import { type PlanningOptions, type PlanPageData, usePeople } from '../../shared/desk/api'
import { money } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { useServiceName } from '../../shared/desk/useServiceName'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import type { ChartFinding, PatientChart } from '../clinical/api'
import { ConditionTicks } from '../clinical/ConditionTicks'
import { isCurrent, nowOf } from '../clinical/teeth'
import { planMessages } from './messages'
import { byTooth, choicesOf, linesOf, PLACES, roleOf, type Picked } from './pick'
import { ServicePicker } from './ServicePicker'
import type { Service } from './services'
import type { NewItem } from './useAddBatch'

interface ServiceFormProps {
  /** None yet: its doctor is asked for with it, not here. */
  plan: PlanPageData | undefined
  chart: PatientChart
  /** What the record says still waits for a service. */
  open: readonly ChartFinding[]
  /** The conditions the doctor says it is for, by their ids. */
  asked: readonly string[]
  onAsk: (ids: string[]) => void
  groups: PlanningOptions['groups']
  services: readonly Service[]
  picked: Picked
  onPick: (picked: Picked) => void
  onAdd: (items: NewItem[], doneBy: string | undefined) => void
  saving: boolean
  problem: string | null
  onClose: () => void
  /** The plan chosen is not here yet. */
  loading?: boolean
  /** What else is needed first, if anything. */
  needs?: string | false
  children?: ReactNode
}

export function ServiceForm({ plan, chart, open, asked: askedIds, onAsk, groups, services, picked, onPick, onAdd, saving, problem, onClose, loading = false, needs = false, children }: ServiceFormProps) {
  const t = useT(planMessages)
  const d = useT(deskMessages)
  const nameOf = useServiceName()
  const people = usePeople()
  const seesMoney = useSeesMoney()
  const [quantity, setQuantity] = useState(1)
  const [sessions, setSessions] = useState(1)
  const [note, setNote] = useState('')
  const [why, setWhy] = useState('')
  // The plan's own doctor until another is chosen, also when another plan is.
  const [chosenBy, setDoneBy] = useState<string>()
  const doneBy = chosenBy ?? plan?.doctorUserId

  const gone = new Set(chart.findings.filter((f) => isCurrent(f) && f.layer === 'Gone').map((f) => f.toothCode))
  const service = services.find((s) => s.id === picked.serviceId)
  const current = chart.findings.filter(isCurrent)
  // One corrected while this is open is asked for as it stands now.
  const asked = askedIds.flatMap((id) => nowOf(chart, id) ?? []).filter(isCurrent)
  const choices = service === undefined ? [] : choicesOf(picked, service, current, open, asked)
  const lines = linesOf(picked, service, asked, gone)
  const places = service === undefined ? undefined : PLACES[service.toothScope]
  const pieces = service?.toothScope === 'Quantity' ? quantity : 1
  const needsWhy = service?.isSpecial === true && (plan?.justification ?? null) === null

  const doctors = people.filter((p) => p.role === 'Doctor' && (p.working || p.userId === plan?.doctorUserId)).map((p) => ({ value: p.userId, label: p.name }))
  const units = lines.length * pieces * (service?.pricingBasis === 'PerTooth' && service.toothScope !== 'SingleTooth' ? picked.teeth.length : 1)
  const price = service?.unitPriceVnd ?? null
  const says = [
    service === undefined ? t('needsService') : lines.length > 0 ? null : byTooth(service) ? t('chooseTeeth') : t('needsPlace'),
    service?.toothScope === 'SingleTooth' && lines.length > 1 && t('itemEach'),
    (service?.toothScope === 'MultiTooth' || service?.toothScope === 'Bridge') && picked.teeth.length > 1 && t('itemAll'),
    needsWhy && why.trim() === '' && t('needsWhy'),
    needs,
    seesMoney && price !== null && units > 0 && (units > 1 ? t('quoteMany', { amount: money(price * units), n: units, unit: money(price) }) : t('quote', { amount: money(price) })),
  ].filter(Boolean).join(' ')
  const add = () => {
    if (service !== undefined) onAdd(lines.map((line) => ({ ...line, serviceCategoryId: service.id, quantity: pieces, plannedSessions: sessions, doctorNote: note, ...(needsWhy ? { clinicalJustification: why } : {}) })), doneBy)
  }

  return (
    <>
      <ServicePicker groups={groups} services={services} picked={picked} onPick={onPick} />
      {service !== undefined && (
        <div className="k-chosen" data-testid="chosen-service">
          <b>{nameOf(service.name, service.nameVi)}</b>
          <ConditionTicks
            legend={t('forWhat')} testId="for-what" choices={choices} ticked={asked.map((f) => f.id)} onTick={onAsk} manyTeeth={!byTooth(service) || picked.teeth.length > 1}
            hint={choices.some((c) => c.findings.some((f) => asked.includes(f))) ? undefined : t('forNone')}
          />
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
            {plan !== undefined && <Labelled id="add-doctor" label={t('proposedBy')}><Select id="add-doctor" value={doneBy} onChange={setDoneBy} options={doctors} /></Labelled>}
            <Labelled id="add-note" label={t('note')} optional><Input id="add-note" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" /></Labelled>
            {needsWhy && <Labelled id="add-why" label={t('justification')} wide><Input.TextArea id="add-why" rows={2} value={why} onChange={(e) => setWhy(e.target.value)} /></Labelled>}
          </div>
        </div>
      )}
      {children}
      {problem !== null && <Alert type="error" showIcon title={problem} />}
      <div className="k-row k-addfoot">
        <output className="k-sub">{says}</output>
        <Button disabled={saving} onClick={onClose}>{d('dialog.close')}</Button>
        <Button type="primary" disabled={loading || lines.length === 0 || (needsWhy && why.trim() === '') || needs !== false} loading={saving} onClick={add}>{lines.length > 1 ? t('addMany', { n: lines.length }) : t('addOk')}</Button>
      </div>
    </>
  )
}

export function Labelled({ id, label, optional = false, wide = false, children }: { id: string; label: string; optional?: boolean; wide?: boolean; children: ReactNode }) {
  const t = useT(planMessages)
  return (
    <div className={wide ? 'k-field k-wide' : 'k-field'}>
      <label htmlFor={id}>{label}{optional && <span className="k-opt">{t('optional')}</span>}</label>
      {children}
    </div>
  )
}
