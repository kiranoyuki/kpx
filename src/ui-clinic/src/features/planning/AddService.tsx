/**
 * "Thêm dịch vụ" on the clinical record, for a condition, for a tooth, or for
 * neither, as an examination is; and under a plan's services. It goes into the
 * plan that is open, another one of this clinical record, or a new one saved
 * together with the service, as a record without a plan gets (`decisions.md`,
 * 2026-12-27, 2026-12-28 and 2026-12-31).
 */

import { Input, Modal, Select } from 'antd'
import { useState } from 'react'

import { useClinic, usePeople, type PlanEntry, type PlanningOptions, type PlanPageData } from '../../shared/desk/api'
import { fullDate, todayHere } from '../../shared/desk/format'
import { Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import type { ChartFinding, ClinicalOptions, PatientChart } from '../clinical/api'
import { recordMessages } from '../clinical/recordMessages'
import { recordName } from '../clinical/records'
import { isCurrent, unplanned } from '../clinical/teeth'
import { useExaminer } from '../clinical/useExaminer'
import { useFindingWords } from '../clinical/useFindingWords'
import { planMessages } from './messages'
import { isLive } from './openPlan'
import { NOTHING, pickTooth } from './pick'
import { Labelled, ServiceForm } from './ServiceForm'
import { useAddBatch } from './useAddBatch'
import { usePlanForms } from './usePlanForms'

const NEW = 'new'

interface AddServiceProps {
  personId: string
  /** The one it goes into unless another is chosen. */
  plan: PlanPageData | undefined
  /** None: the service is chosen first, and teeth only if it is done on them. */
  tooth: string | undefined
  /** The condition it was asked for; none when only the tooth was. */
  finding: ChartFinding | undefined
  /** Chosen already, and it needs more than one press can say. */
  service?: string | undefined
  chart: PatientChart
  clinical: ClinicalOptions
  onClose: () => void
}

export function AddService(props: AddServiceProps) {
  const t = useT(planMessages)
  const options = useClinic<PlanningOptions>('/planning-options')
  if (options.data === undefined) return <Modal open className="k-dialog" title={t('addItem')} footer={null} onCancel={props.onClose}><Waiting query={options} /></Modal>
  return <AddServiceForm {...props} groups={options.data.groups} services={options.data.services} />
}

function AddServiceForm({ personId, plan: usual, tooth, finding, service, chart, clinical, groups, services, onClose }: AddServiceProps & Pick<PlanningOptions, 'groups' | 'services'>) {
  const t = useT(planMessages)
  const r = useT(recordMessages)
  const words = useFindingWords()
  const people = usePeople()
  // A tooth can have two that wait: the one asked for goes first.
  const open = [...unplanned(chart)].sort((a, b) => Number(b.id === finding?.id) - Number(a.id === finding?.id))
  const found = chart.findings.filter(isCurrent)
  const [into, setInto] = useState(usual?.id ?? NEW)
  const offered = useClinic<{ plans: PlanEntry[] }>(usual === undefined ? null : `/patients/${personId}/plans`).data?.plans.filter((p) => isLive(p) && p.record.id === usual?.record.id) ?? []
  const other = useClinic<PlanPageData>(into === NEW || into === usual?.id ? null : `/plans/${into}`).data
  const plan = into === NEW ? undefined : into === usual?.id ? usual : other?.id === into ? other : undefined
  const loading = into !== NEW && plan === undefined
  const [picked, setPicked] = useState(() => ({ ...(tooth === undefined ? NOTHING : pickTooth(NOTHING, tooth, services, open)), serviceId: service ?? null }))
  const [title, setTitle] = useState(() => t('planOn', { date: fullDate(todayHere()) }))
  const [paymentMode, setPaymentMode] = useState('PerSession')
  const [editing, setEditing] = useState(false)
  const [listing, setListing] = useState(false)
  // The new plan is led by the doctor who found what is wrong with the tooth, if they still work here.
  const finder = (finding ?? found.find((f) => f.toothCode === tooth))?.observedById
  const lead = useExaminer(people.find((p) => p.userId === finder && p.working)?.userId)
  const doctor = people.find((p) => p.userId === lead.doneBy)
  const { add, saving, problem } = useAddBatch(into === NEW ? `/patients/${personId}` : `/plans/${into}`, onClose)
  const toggle = (code: string) => { setPicked(pickTooth(picked, code, services, open)); setListing(false) }
  const pays = (['PerSession', 'Upfront'] as const).map((m) => ({ value: m, label: t(`pay.${m}`) }))
  const itemName = usePlanForms().itemName
  const said = picked.teeth.flatMap((code) => found.filter((f) => f.toothCode === code).map((f) => (picked.teeth.length > 1 ? words.onTooth(f) : words.state(f))))
  const already = plan?.procedures.filter((i) => !['Declined', 'Skipped'].includes(i.status) && i.teeth.some((x) => picked.teeth.includes(x.toothCode))) ?? []

  return (
    <Modal
      open width={780} className="k-dialog" style={{ top: 24 }} footer={null} onCancel={() => { if (!saving) onClose() }} destroyOnHidden
      title={picked.teeth.length === 1 ? t('addFor', { code: picked.teeth[0] ?? '' }) : picked.teeth.length > 1 ? t('addForMany', { n: picked.teeth.length }) : t('addItem')}
    >
      <div className="k-stack k-add" data-testid="add-service">
        {said.length > 0 && <b className="k-sub">{said.join('; ')}</b>}
        {already.map((i) => <div key={i.id} className="k-sub">{t('already', { item: itemName(i) })}</div>)}
        <label className="k-row"><span className="k-sub">{r('col.tooth')}</span>
          {/* The list closes after each tooth, put on or taken off: left open, the Tab key would choose another. */}
          <Select
            mode="multiple" aria-label={r('col.tooth')} value={[...picked.teeth]} open={listing} onOpenChange={setListing} placeholder={t('addTooth')} style={{ minWidth: 220 }}
            onSelect={toggle} onDeselect={toggle}
            options={clinical.teeth.map((x) => ({ value: x.code, label: x.code }))}
          />
        </label>
        {usual !== undefined && (
          <Labelled id="add-into" label={t('into', { name: recordName(usual.record.openedAt, chart.records) })}>
            <Select
              id="add-into" value={into} onChange={setInto} disabled={saving}
              options={[...(offered.length === 0 ? [usual] : offered).map((p) => ({ value: p.id, label: p.title })), { value: NEW, label: t('newOne', { title }) }]}
            />
          </Labelled>
        )}
        <ServiceForm
          plan={plan} chart={chart} open={open} groups={groups} services={services} picked={picked} onPick={setPicked} saving={saving} problem={problem} onClose={onClose}
          needs={into === NEW && title.trim() === '' && t('needsPlan')} loading={loading}
          onAdd={(items, doneBy) => void (into === NEW ? add(items, lead.doneBy, { title, doctorId: doctor?.staffId ?? '', paymentMode }, usual !== undefined) : add(items, doneBy))}
        >
          {into === NEW && (
            <section className="k-newplan" data-testid="new-plan">
              <div className="k-row" style={{ justifyContent: 'space-between' }}>
                <div>
                  <h3>{t('planWithIt')}</h3>
                  {!editing && <p className="k-sub">{t('planIs', { title, doctor: doctor?.name ?? '', pay: t.value('pay', paymentMode).toLowerCase() })}</p>}
                </div>
                {!editing && <button type="button" className="k-link k-sub" onClick={() => setEditing(true)}>{t('change')}</button>}
              </div>
              {editing && (
                <div className="k-grid2">
                  <Labelled id="plan-title" label={t('f.title')} wide><Input id="plan-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} autoFocus autoComplete="off" /></Labelled>
                  <Labelled id="plan-doctor" label={t('f.leadDoctor')}><Select id="plan-doctor" value={lead.doneBy} onChange={lead.choose} options={lead.doctors.map((p) => ({ value: p.userId, label: p.name }))} /></Labelled>
                  <Labelled id="plan-pay" label={t('f.payment')}><Select id="plan-pay" value={paymentMode} onChange={setPaymentMode} options={pays} /></Labelled>
                </div>
              )}
            </section>
          )}
        </ServiceForm>
      </div>
    </Modal>
  )
}
