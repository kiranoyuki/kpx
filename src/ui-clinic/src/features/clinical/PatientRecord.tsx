/**
 * A patient's clinical record: the whole mouth, everything recorded, and the
 * sessions done. A tooth pressed opens the exam on it. It is a tab of a treatment
 * plan and of the patient's page, which works in the plan that is open; with none,
 * the first item opens one.
 *
 * On the patient's page the services are worked on and paid here as well, beside
 * what they are for (`TreatList.tsx`, `PaySlip.tsx`; `decisions.md`, 2026-12-31).
 *
 * A patient can have several. Only the last is written on; an older one is the
 * same page without anything to press (`decisions.md`, 2026-12-28).
 */

import { App, Button } from 'antd'
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { useClinic, type PlanPageData, type Role } from '../../shared/desk/api'
import { clinicAt, todayHere } from '../../shared/desk/format'
import { Empty, Sheet, Waiting, When, Whos } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { HealthSheet } from '../people/HealthSheet'
import { usePictures } from '../pictures/api'
import { RecordPictures } from '../pictures/RecordPictures'
import { AddService } from '../planning/AddService'
import { RecordPlans } from '../planning/RecordPlans'
import { usePlanForms } from '../planning/usePlanForms'
import { InvoicesMade, PaySlip, ToPay } from '../treatment/PaySlip'
import { TreatList, type AddWith } from '../treatment/TreatList'
import type { ChartFinding, ChartProcedure, ClinicalOptions, ClinicalTrail, ClinicalTrailEntry, PatientChart } from './api'
import { ByCondition, ByTabs } from './ByCondition'
import { blank, NO_EXAM, unsaved, withExam, type Exam } from './exam'
import { ExamSheet } from './ExamSheet'
import { FindingDialog } from './FindingDialog'
import { Odontogram } from './Odontogram'
import { NewRecordDialog, OnlyToRead, RecordRow } from './RecordHead'
import { ItemLine, SeenBy } from './RecordParts'
import { recordMessages } from './recordMessages'
import { inUseOf, namesWithNew, recordName, recordPath, startRecord, useChart, useWholeChart } from './records'
import { SessionsDone } from './SessionsDone'
import { byPlace, earlier, isCurrent, isMilk, isTreated, itemsFor, itemsOn, lacks, teethInPlans, unplanned } from './teeth'
import { useFindingWords } from './useFindingWords'
import { useRecordForms } from './useRecordForms'

const RECENT = 6

/** `base` is this record's address; the tooth being examined is the part after it. `older`: the one to read, when it is not the one in use. `onPatient`: the medical history and the sessions have tabs of their own there. */
interface RecordProps { personId: string; base: string; tooth?: string | undefined; older?: string | undefined; plan?: PlanPageData | undefined; onPatient?: boolean }

export function PatientRecord(props: RecordProps) {
  const chart = useChart(props.personId, props.older)
  const whole = useWholeChart(props.personId, props.older)
  const options = useClinic<ClinicalOptions>('/clinical-options')
  if (chart.data === undefined || whole.data === undefined) return <Waiting query={chart} />
  if (options.data === undefined) return <Waiting query={options} />
  return <RecordBody {...props} chart={chart.data} whole={whole.data} options={options.data} />
}

function RecordBody({ personId, base, tooth, plan, onPatient = false, chart, whole, options }: RecordProps & { chart: PatientChart; whole: PatientChart; options: ClinicalOptions }) {
  const t = useT(recordMessages)
  const words = useFindingWords()
  const forms = useRecordForms(chart)
  const newPlan = usePlanForms().create
  const navigate = useNavigate()
  const { message } = App.useApp()
  const inUse = inUseOf(chart)
  const canWrite = chart.record?.inUse !== false
  const [milkOn, setMilkOn] = useState(false)
  const [wrongShown, setWrongShown] = useState(false)
  // Open without a tooth.
  const [exam, setExam] = useState(false)
  const [draft, setDraft] = useState<Exam>(() => unsaved.get(personId) ?? NO_EXAM)
  const started = draft.isNew || draft.lines.length > 0
  const [editing, setEditing] = useState<ChartFinding | null>(null)
  // "Đổi dịch vụ" on the plan leads here, to choose another service for this condition.
  const asked = (useLocation().state as { addFor?: string } | null)?.addFor
  // `opensPlan`: there was no plan when the window opened. One that arrives meanwhile does not change what is being filled in.
  const [adding, setAdding] = useState<AddWith & { opensPlan: boolean } | null>(() => {
    const finding = chart.findings.find((f) => f.id === asked)
    return finding === undefined || !canWrite ? null : { tooth: finding.toothCode, findings: [finding], opensPlan: plan === undefined }
  })
  const add = (to: AddWith) => setAdding({ ...to, opensPlan: plan === undefined })

  // Back after a year or more: writing on the record in use is asked about first, once.
  const [writes, setWrites] = useState(false)
  const away = canWrite && !writes && !started ? chart.away : null
  const [asking, setAsking] = useState<{ go?: () => void } | null>(null)
  const touch = (go: () => void) => { if (away === null) go(); else setAsking({ go }) }
  const [by, setBy] = useState<'tooth' | 'condition'>('tooth')

  const working = plan?.procedures.filter((i) => !['Declined', 'Skipped'].includes(i.status)) ?? []
  const current = chart.findings.filter(isCurrent)
  const inPlans = teethInPlans(chart)
  const planned = onPatient ? (plan === undefined && inPlans.size === 0 ? undefined : inPlans) : plan === undefined ? undefined : new Set(working.flatMap((i) => i.teeth.map((x) => x.toothCode)))
  const selected = options.teeth.find((x) => x.code === tooth)
  // Never hidden while one of them holds something.
  const milkNeeded = current.some((f) => isMilk(f.toothCode))
  const open = new Set(unplanned(chart).map((f) => f.id))
  const atTooth = canWrite && selected !== undefined
  // Opening the exam is a step back undoes; going from tooth to tooth inside it is not.
  const pick = (code: string) => {
    setExam(false)
    void navigate(`${base}/${code}`)
  }
  const change = (next: Exam) => {
    unsaved.set(personId, next)
    setDraft(next)
    // Saving does not end the exam, however it was come back to.
    if (selected === undefined) setExam(true)
  }
  const goTo = (code: string | null) => void navigate(code === null ? base : `${base}/${code}`, { replace: true })

  // A new record is the patient's, not the plan's: it is made on their page, on the empty chart.
  const names = namesWithNew(chart)
  const startNew = () => {
    setAsking(null)
    change(startRecord(chart))
    void navigate(recordPath(personId), { replace: onPatient })
  }
  const askNew = () => {
    if (inUse !== undefined && clinicAt(inUse.openedAt).date === todayHere()) void message.info(t('openedToday', { name: recordName(inUse.openedAt, chart.records) }))
    else setAsking({})
  }

  const flag = (f: ChartFinding) => {
    const says = f.status === 'EnteredInError' ? t('wrong') : isTreated(f) ? t('resolved') : f.status === 'Monitoring' ? t('watching') : null
    return says !== null && <span className="k-flag">{says}</span>
  }

  const rank = (f: ChartFinding): number => (open.has(f.id) ? 0 : isCurrent(f) ? 1 : 2)
  const wrong = chart.findings.filter((f) => f.status === 'EnteredInError').length
  const rows = chart.findings.filter((f) => f.status !== 'Replaced' && (wrongShown || f.status !== 'EnteredInError')).sort((a, b) => rank(a) - rank(b) || b.observedAt.localeCompare(a.observedAt) || byPlace(a, b))

  const tools = (
    <>
      {wrong > 0 && by === 'tooth' && <button type="button" className="k-link k-sub" onClick={() => setWrongShown(!wrongShown)}>{wrongShown ? t('hideWrong') : t('showWrong', { n: wrong })}</button>}
      {rows.length > 0 && <ByTabs by={by} onChange={setBy} />}
    </>
  )

  // A tooth pressed, or come to by its address, waits for the answer as well.
  const toWrite = asking?.go !== undefined || (away !== null && atTooth)
  const windows = (
    <>
      {(asking !== null || toWrite) && (
        <NewRecordDialog
          names={names} years={toWrite ? chart.away?.years : undefined} onNew={startNew}
          onWrite={() => { setWrites(true); setAsking(null); asking?.go?.() }}
          onClose={() => { setAsking(null); if (atTooth) goTo(null) }}
        />
      )}
      {adding !== null && <AddService personId={personId} plan={adding.opensPlan ? undefined : plan} tooth={adding.tooth} findings={adding.findings ?? []} service={adding.service} chart={chart} clinical={options} onClose={() => { setAdding(null); if (asked !== undefined) goTo(tooth ?? null) }} />}
      {editing !== null && (
        <FindingDialog
          key={editing.id} finding={editing} chart={chart} nameOf={forms.fullName} options={options} doctorUserId={plan?.doctorUserId}
          onMoved={goTo} onClose={() => setEditing(null)}
        />
      )}
    </>
  )

  const recent = <RecentEntries personId={personId} chart={canWrite ? whole : chart} itemName={forms.fullName} />
  /** The patient's page in use: the money beside the teeth. */
  const treating = onPatient && canWrite

  /** One tooth is examined beside the list; several, or a new record, on a page of their own. */
  const beside = treating && atTooth && !toWrite && !exam && !draft.isNew
  const examSheet = {
    personId, options, plan, milkOn, onMilk: setMilkOn, exam: draft, onLines: (lines: readonly ChartFinding[]) => change({ ...draft, lines, on: started ? draft.on : inUse?.id ?? null }),
    onAdd: (code: string, finding?: ChartFinding) => add({ tooth: code, ...(finding === undefined ? {} : { findings: [finding] }) }), onEdit: setEditing,
    onClose: () => { unsaved.delete(personId); setDraft(NO_EXAM); setExam(false); goTo(null) },
  }

  // An exam not saved yet is never out of sight, whichever way the page is come back to.
  if (canWrite && !toWrite && !beside && (exam || started || atTooth)) return (
    <>
      {windows}
      <ExamSheet
        key={draft.isNew ? 'new' : 'exam'} {...examSheet} chart={draft.isNew ? blank(chart) : chart} planned={draft.isNew ? undefined : planned} anyPlan={onPatient}
        newName={draft.isNew || chart.record === null ? names.next : undefined}
        tooth={selected ?? null} onTooth={(code) => { setExam(code === null || treating); goTo(code) }}
      />
    </>
  )
  return (
    <div className={onPatient ? 'k-split k-treating' : 'k-split'}>
      {windows}
      <div className="k-stack">
        {canWrite && chart.away !== null && <div className="k-notice k-row" style={{ justifyContent: 'space-between' }}><span><b>{t('backNotice', { n: chart.away.years })}</b> {t('backAdvice')}</span>{!onPatient && <Button onClick={askNew}>{t('newRecord')}</Button>}</div>}
        {!canWrite && <OnlyToRead personId={personId} />}
        <Sheet
          title={t('chart')} beside={onPatient && chart.records.length > 0 && <RecordRow chart={chart} onNew={askNew} />}
          extra={(
            <div className="k-row">
              {!milkNeeded && <button type="button" className="k-link k-sub" onClick={() => setMilkOn(!milkOn)}>{milkOn ? t('hideMilk') : t('showMilk')}</button>}
              {canWrite && <>{!onPatient && <Button onClick={() => touch(() => add({}))}>{t('addItem')}</Button>}<Button type={onPatient ? 'default' : 'primary'} onClick={() => touch(() => setExam(true))}>{t(onPatient ? 'examMany' : 'exam')}</Button></>}
            </div>
          )}
        >
          <Odontogram chart={beside ? withExam(chart, draft.lines, options.teeth) : chart} planned={planned} anyPlan={onPatient} selected={beside ? tooth : undefined} milk={milkOn || milkNeeded || (beside && isMilk(selected.code))} onPick={beside ? goTo : canWrite ? pick : undefined} />
        </Sheet>

        {treating ? (
          <TreatList
            personId={personId} chart={chart} plan={plan} withMistakes={wrongShown} tools={tools} instead={by === 'condition' && rows.length > 0 ? <ByCondition lines={current} onPick={pick} /> : undefined}
            at={beside ? tooth : undefined} onTooth={beside ? goTo : pick} onWindow={add} touch={touch}
          />
        ) : <Sheet title={t('findings')} extra={<div className="k-row">{tools}</div>}>
          {rows.length === 0 ? <Empty>{chart.record === null ? t('noFindings') : t('nothingFound')}</Empty> : by === 'condition' ? <ByCondition lines={current} onPick={canWrite ? pick : undefined} /> : (
            <div className="k-scroll">
              <table>
                <thead><tr><th>{t('col.tooth')}</th><th>{t('state')}</th><th>{t('work')}</th><th>{t('col.by')}</th></tr></thead>
                <tbody>
                  {rows.map((f) => {
                    // What is already in the mouth was put there by finished work on that tooth.
                    const items = f.layer === 'Fixed' ? itemsOn(chart, f.toothCode).filter((p) => p.status === 'Completed') : itemsFor(chart, f)
                    return (
                      <tr key={f.id} data-testid="record-row" className={isCurrent(f) ? '' : 'k-off'}>
                        <td>{canWrite ? <button type="button" className="k-link k-num" onClick={() => pick(f.toothCode)}><b>{f.toothCode}</b></button> : <b className="k-num">{f.toothCode}</b>}</td>
                        <td>
                          <span className={f.status === 'EnteredInError' ? 'k-strike' : undefined}>{words.state(f)}</span>{' '}
                          {flag(f)}
                          {f.note !== null && <div className="k-sub">{f.note}</div>}
                        </td>
                        <td>
                          {open.has(f.id) && <div className="k-stack" style={{ gap: 6, justifyItems: 'start' }}><span className="k-flag k-red">{t(lacks(items))}</span>{canWrite && <Button onClick={() => touch(() => add({ tooth: f.toothCode, findings: [f] }))}>{t('addToPlan')}</Button>}</div>}
                          {f.status === 'EnteredInError' ? null
                            : items.length === 0 ? !open.has(f.id) && <span className="k-dim">{t('noItem')}</span>
                            : items.map((p) => <div key={p.id}><ItemLine item={p} name={forms.itemName(p)} chart={chart} planId={plan?.id} /></div>)}
                        </td>
                        <td className="k-sub"><div className="k-whos"><SeenBy finding={f} /></div></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Sheet>}
        <div className="k-stack k-later">
          {treating && <InvoicesMade personId={personId} />}
          <RecordPictures chart={chart} />
          {onPatient && chart.record !== null && <RecordPlans chart={chart} record={chart.record} onNew={canWrite ? () => touch(() => newPlan(personId, recordName(inUse?.openedAt ?? '', chart.records))) : undefined} />}
          {!onPatient && <SessionsDone chart={canWrite ? whole : chart} planId={plan?.id} />}
          {treating && recent}
        </div>
      </div>
      <aside className="k-stack">
        {!onPatient && <HealthSheet personId={personId} link />}
        {beside ? <ExamSheet {...examSheet} chart={chart} tooth={selected} onTooth={(code) => { if (code === null) setExam(true); goTo(code) }} beside={(leave) => <ToPay personId={personId} onOpen={leave} />} />
          : treating ? <PaySlip personId={personId} /> : recent}
      </aside>
    </div>
  )
}

function RecentEntries({ personId, chart, itemName }: { personId: string; chart: PatientChart; itemName: (p: ChartProcedure) => string }) {
  const t = useT(recordMessages)
  const words = useFindingWords()
  const trail = useClinic<ClinicalTrail>(`/patients/${personId}/clinical-trail`)
  const pictures = usePictures(personId).data?.pictures ?? []
  if (trail.data === undefined) return <Sheet title={t('recent')} pad><Waiting query={trail} /></Sheet>

  const say = (e: ClinicalTrailEntry): string => {
    const finding = chart.findings.find((f) => f.id === e.entityId)
    const [was] = finding === undefined || e.action !== 'Corrected' ? [] : earlier(chart, finding)
    if (finding !== undefined && was !== undefined) return t('recent.changed', { what: words.onTooth(finding), was: words.onTooth(was) })
    if (finding !== undefined) return t(e.action === 'EnteredInError' ? 'recent.mistake' : e.action === 'Updated' ? 'recent.treated' : 'recent.found', { what: words.onTooth(finding) })
    const item = chart.procedures.find((p) => p.sessions.some((s) => s.id === e.entityId))
    if (item !== undefined) return t(e.action === 'Corrected' ? 'recent.corrected' : e.action === 'Updated' ? 'recent.done' : 'recent.started', { what: itemName(item) })
    if (e.entityType === 'PatientMedia') return t.value('recent.picture', e.action).replace('{n}', String(addedWith(e).length))
    return e.entityType === 'HealthRecord' ? t('recent.health') : e.summary
  }
  // A session dropped with its item is not work done; the plan's history tells that one.
  const dropped = new Set(chart.procedures.flatMap((p) => p.sessions.filter((s) => s.status === 'Cancelled').map((s) => s.id)))
  // A line that took another's place says it once: the old one being replaced is not news.
  const replaced = new Set(chart.findings.filter((f) => f.status === 'Replaced').map((f) => f.id))
  // What was found on another record is told there. On an older one the rest is only what was done for it.
  const known = new Set([...chart.findings.map((f) => f.id), ...chart.procedures.flatMap((p) => p.sessions.map((s) => s.id))])
  const elsewhere = (e: ClinicalTrailEntry): boolean => {
    if (e.entityType !== 'PatientMedia') return (e.entityType === 'ToothCondition' || chart.record?.inUse === false) && !known.has(e.entityId)
    const on = pictures.find((p) => p.id === e.entityId)?.recordId
    return chart.record?.inUse === false ? on !== chart.record.id : on !== undefined && on !== chart.record?.id
  }
  const told = trail.data.entries.filter((e) => !elsewhere(e) && !dropped.has(e.entityId) && !(e.action === 'Updated' && (replaced.has(e.entityId) || e.entityType === 'PatientMedia')))
  // Conditions saved together are one exam. Work that is finished also charts what it leaves, but beside its session.
  const saved = (e: ClinicalTrailEntry): string => `${e.recordedAt} ${e.recordedBy.id}`
  const atWork = new Set(told.filter((e) => e.entityType === 'ProcedureSession').map(saved))
  const exams = new Map<string, ClinicalTrailEntry[]>()
  for (const e of told) if (e.entityType === 'ToothCondition' && e.action === 'Created' && !atWork.has(saved(e))) exams.set(saved(e), [...(exams.get(saved(e)) ?? []), e])
  const examOf = (e: ClinicalTrailEntry): ClinicalTrailEntry[] => { const all = exams.get(saved(e)) ?? []; return all.length > 1 && all.includes(e) ? all : [e] }
  // Pictures are sent one by one: those added after each other by the same person on the same day are told once.
  const added = (e: ClinicalTrailEntry): string | null => (e.entityType === 'PatientMedia' && e.action === 'Created' ? `${clinicAt(e.recordedAt).date} ${e.recordedBy.id}` : null)
  const addedWith = (e: ClinicalTrailEntry): ClinicalTrailEntry[] => {
    const rest = told.slice(told.indexOf(e))
    const end = rest.findIndex((x) => added(x) !== added(e))
    return end === -1 ? rest : rest.slice(0, end)
  }
  const first = (e: ClinicalTrailEntry): boolean => { const before = told[told.indexOf(e) - 1]; return added(e) === null || before === undefined || added(before) !== added(e) }
  const entries = told.filter((e) => examOf(e)[0] === e && first(e)).slice(0, RECENT)
  return (
    <Sheet title={t('recent')}>
      {entries.length === 0 ? <Empty>{t('none')}</Empty> : (
        <ol className="k-led">
          {entries.map((e) => (
            <li key={e.id} data-testid="record-entry">
              <time><When {...clinicAt(e.recordedAt)} /></time>
              <div>{examOf(e).length > 1 ? t('recent.exam', { n: examOf(e).length, teeth: new Set(examOf(e).map((x) => chart.findings.find((f) => f.id === x.entityId)?.toothCode)).size }) : say(e)}</div>
              {e.reason !== null && !(['ToothCondition', 'PatientMedia'].includes(e.entityType) && e.action === 'Corrected') && <div className="k-sub">{t('reasonIs', { reason: e.reason })}</div>}
              <Whos people={[{ role: e.recordedBy.role as Role, name: e.recordedBy.name }]} />
            </li>
          ))}
        </ol>
      )}
    </Sheet>
  )
}
