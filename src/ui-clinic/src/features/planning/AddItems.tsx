/**
 * Adding to the plan from the tooth chart: choose teeth, or a service that is
 * not for a tooth, and the form opens under it. Each tooth becomes an item of
 * its own, all saved together. A condition can be recorded from here too, and
 * then fills the form in.
 */

import { Alert, App, Button, Checkbox, Input, InputNumber, Select } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode, type Ref } from 'react'
import { Link } from 'react-router-dom'

import { ApiError } from '../../shared/api/client'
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
import { isCurrent } from '../clinical/teeth'
import { useFindingWords } from '../clinical/useFindingWords'
import { planMessages } from './messages'
import { byTooth, NOTHING, price, type Picked, type Service } from './pick'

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

export function AddItems(props: AddItemsProps) {
  const { options, picked, onPick } = props
  const t = useT(planMessages)
  return (
    <>
      <div className="k-loose" role="group" aria-label={t('looseLabel')}>
        <span>{t('loose')}</span>
        <div className="k-row">
          {options.services.filter((s) => !byTooth(s)).map((s) => (
            <ServiceButton key={s.id} service={s} options={options} on={picked.serviceId === s.id} onClick={() => onPick(picked.serviceId === s.id ? NOTHING : { ...NOTHING, serviceId: s.id })} />
          ))}
        </div>
      </div>
      {/* A new form for each fresh start; adding a second tooth keeps what is typed. */}
      {(picked.teeth.length > 0 || picked.serviceId !== undefined) && <AddForm key={picked.teeth.length > 0 ? 'teeth' : picked.serviceId} {...props} />}
    </>
  )
}

function ServiceButton({ service, options, on, onClick }: { service: Service; options: PlanningOptions; on: boolean; onClick: () => void }) {
  const t = useT(planMessages)
  const nameOf = useServiceName()
  const seesMoney = useSeesMoney()
  const prices = options.materials.filter((m) => m.serviceCategoryId === service.id).flatMap((m) => m.unitPriceVnd ?? [])
  const amount = prices.length > 0 ? Math.min(...prices) : service.unitPriceVnd
  const said = amount === null ? t('noPrice') : service.pricingBasis === 'PerSurface' ? t('perSurface', { amount: money(amount) }) : new Set(prices).size > 1 ? t('from', { amount: money(amount) }) : money(amount)
  return (
    <button type="button" className="k-pick" aria-pressed={on} onClick={onClick}>
      <b>{nameOf(service.name, service.nameVi)}</b> <small>{[seesMoney && said, service.isSpecial && t('special').toLowerCase()].filter(Boolean).join(', ')}</small>
    </button>
  )
}

function AddForm({ plan, chart, options, clinical, picked, onPick, onAdded, itemName, panel }: AddItemsProps) {
  const t = useT(planMessages)
  const r = useT(recordMessages)
  const words = useFindingWords()
  const nameOf = useServiceName()
  const language = useLanguage()
  const people = usePeople()
  const seesMoney = useSeesMoney()
  const queryClient = useQueryClient()
  const { message } = App.useApp()
  const [sessions, setSessions] = useState(1)
  const [note, setNote] = useState('')
  const [why, setWhy] = useState('')
  const [doneBy, setDoneBy] = useState<string | undefined>(plan.doctorUserId)
  const [saving, setSaving] = useState(false)
  const [recording, setRecording] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const { service, usual, materials, material, lines, unitVnd, units, missing } = price(picked, options, chart)
  const toothOf = (code: string) => clinical.teeth.find((x) => x.code === code)
  const fullName = (code: string): string => { const x = toothOf(code); return x === undefined ? '' : language === 'vi' ? x.nameVi : x.name }
  const only = picked.teeth.length === 1 ? toothOf(picked.teeth[0] ?? '') : undefined
  const needsWhy = service?.isSpecial === true && plan.justification === null
  const ready = missing === null && (!needsWhy || why.trim() !== '')

  const add = async () => {
    if (service === undefined) return
    setSaving(true)
    setProblem(null)
    try {
      const { procedures } = await send<{ procedures: Array<{ id: string }> }>(`/plans/${plan.id}/procedure-batches`, {
        doneBy,
        procedures: lines.map((l) => ({
          serviceCategoryId: service.id, materialOptionId: material?.id, plannedSessions: sessions, doctorNote: note, ...(needsWhy ? { clinicalJustification: why } : {}),
          teeth: l.toothCode === undefined ? [] : [{ toothCode: l.toothCode, ...(l.surfaces === '' ? {} : { surfaces: l.surfaces }), addressesConditionId: l.treats }],
        })),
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
  const quote = missing === 'surface' ? t('needsSurface') : missing !== null ? t('needsService') : !seesMoney ? '' : unitVnd === null ? t('noPrice')
    : units > 1 ? t('quoteMany', { amount: money(unitVnd * units), n: units, unit: money(unitVnd) }) : t('quote', { amount: money(unitVnd) })

  return (
    <div className="k-tooth k-add" ref={panel} data-testid="add-items">
      <div className="k-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h3>{only !== undefined ? r('tooth', { code: only.code }) : picked.teeth.length > 0 ? t('teethChosen', { n: picked.teeth.length, codes: picked.teeth.join(', ') }) : nameOf(service?.name ?? null, service?.nameVi ?? null)}</h3>
          <p className="k-sub">{only !== undefined ? fullName(only.code) : picked.teeth.length > 0 ? t('letGo') : t('noTooth')}</p>
        </div>
        <div className="k-row">
          {picked.teeth.length > 0 && <Button onClick={() => setRecording(true)}>{r('record')}</Button>}
          {recording && <FindingDialog personId={plan.personId} teeth={picked.teeth} options={clinical} doctorUserId={plan.doctorUserId} onClose={() => setRecording(false)} />}
          <button type="button" className="k-link k-sub" onClick={() => onPick(NOTHING)}>{t('clear')}</button>
        </div>
      </div>
      {facts.length > 0 && <div className="k-sub">{facts}</div>}
      {picked.teeth.length > 0 && (
        <div role="group" aria-label={t('service')}>
          <h4>{t('service')}</h4>
          <div className="k-picks">
            {options.services.filter(byTooth).map((s) => <ServiceButton key={s.id} service={s} options={options} on={service?.id === s.id} onClick={() => onPick({ ...picked, serviceId: s.id, materialId: undefined })} />)}
          </div>
          {usual && <p className="k-sub" style={{ marginTop: 8 }}>{t('usual')}</p>}
        </div>
      )}
      {service !== undefined && (
        <div className="k-grid2">
          {service.pricingBasis === 'PerSurface' && (
            <div className="k-wide">
              <h4>{t('surfaces')}</h4>
              {lines.map(({ toothCode, surfaces }) => toothCode !== undefined && (
                <div key={toothCode} className="k-row k-letters" role="group" aria-label={t('surfacesOf', { code: toothCode })}>
                  {only === undefined && <b className="k-num">#{toothCode}</b>}
                  {[...(toothOf(toothCode)?.validSurfaces ?? '')].map((s, _, all) => (
                    <Checkbox
                      key={s} checked={surfaces.includes(s)}
                      onChange={(e) => onPick({ ...picked, surfaces: { ...picked.surfaces, [toothCode]: all.filter((x) => (x === s ? e.target.checked : surfaces.includes(x))).join('') } })}
                    >
                      {r.value('surface', s)} <span className="k-dim">{s}</span>
                    </Checkbox>
                  ))}
                </div>
              ))}
            </div>
          )}
          {materials.length > 0 && (
            <Labelled id="add-material" label={t('material')}>
              <Select
                id="add-material" value={material?.id} allowClear={!service.requiresMaterialChoice} onChange={(id: string | undefined) => onPick({ ...picked, serviceId: service.id, materialId: id })}
                options={materials.map((m) => ({ value: m.id, label: m.unitPriceVnd === null || !seesMoney ? m.name : `${m.name}, ${money(m.unitPriceVnd)}` }))}
              />
            </Labelled>
          )}
          <Labelled id="add-sessions" label={t('plannedSessions')}><InputNumber id="add-sessions" min={1} max={60} precision={0} value={sessions} onChange={(n) => setSessions(n ?? 1)} style={{ width: '100%' }} /></Labelled>
          <Labelled id="add-doctor" label={t('proposedBy')}><Select id="add-doctor" value={doneBy} onChange={setDoneBy} options={doctors} /></Labelled>
          <Labelled id="add-note" label={t('note')} optional><Input id="add-note" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" /></Labelled>
          {needsWhy && <Labelled id="add-why" label={t('justification')} wide><Input.TextArea id="add-why" rows={2} value={why} onChange={(e) => setWhy(e.target.value)} /></Labelled>}
        </div>
      )}
      {problem !== null && <Alert type="error" showIcon title={problem} />}
      <div className="k-row" style={{ justifyContent: 'space-between' }}>
        <output>{quote}{needsWhy && why.trim() === '' && <span className="k-sub" style={{ display: 'block' }}>{t('needsWhy')}</span>}</output>
        <Button type="primary" disabled={!ready} loading={saving} onClick={() => void add()}>{lines.length > 1 ? t('addMany', { n: lines.length }) : t('addOk')}</Button>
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
