/**
 * A patient's clinical record: the whole mouth, everything recorded, and the
 * sessions done. A tooth pressed opens the exam on it. It is a tab of a treatment
 * plan and of the patient's page, which works in the plan that is open; with none,
 * the first item opens one.
 */

import { Button } from 'antd'
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { useClinic, type PlanPageData, type Role } from '../../shared/desk/api'
import { clinicAt } from '../../shared/desk/format'
import { Empty, Sheet, Waiting, When, Whos } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { HealthSheet } from '../people/HealthSheet'
import { AddService } from '../planning/AddService'
import type { ChartFinding, ChartProcedure, ClinicalOptions, ClinicalTrail, ClinicalTrailEntry, PatientChart } from './api'
import { ByCondition, ByTabs } from './ByCondition'
import { unsaved } from './exam'
import { ExamSheet } from './ExamSheet'
import { FindingDialog } from './FindingDialog'
import { Odontogram } from './Odontogram'
import { ItemLine, SeenBy } from './RecordParts'
import { recordMessages } from './recordMessages'
import { SessionsDone } from './SessionsDone'
import { byPlace, earlier, isCurrent, isMilk, isTreated, itemsFor, itemsOn, teethInPlans, unplanned } from './teeth'
import { useFindingWords } from './useFindingWords'
import { useRecordForms } from './useRecordForms'

const RECENT = 6

/** `base` is this record's address; the tooth being examined is the part after it. `onPatient`: the medical history and the sessions have tabs of their own there. */
interface RecordProps { personId: string; base: string; tooth?: string | undefined; plan?: PlanPageData | undefined; onPatient?: boolean }

export function PatientRecord(props: RecordProps) {
  const chart = useClinic<PatientChart>(`/patients/${props.personId}/chart`)
  const options = useClinic<ClinicalOptions>('/clinical-options')
  if (chart.data === undefined) return <Waiting query={chart} />
  if (options.data === undefined) return <Waiting query={options} />
  return <RecordBody {...props} chart={chart.data} options={options.data} />
}

function RecordBody({ personId, base, tooth, plan, onPatient = false, chart, options }: RecordProps & { chart: PatientChart; options: ClinicalOptions }) {
  const t = useT(recordMessages)
  const words = useFindingWords()
  const forms = useRecordForms(chart)
  const navigate = useNavigate()
  const [milkOn, setMilkOn] = useState(false)
  const [wrongShown, setWrongShown] = useState(false)
  // Open without a tooth.
  const [exam, setExam] = useState(false)
  const [lines, setLines] = useState<readonly ChartFinding[]>(() => unsaved.get(personId) ?? [])
  const [editing, setEditing] = useState<ChartFinding | null>(null)
  // "Đổi dịch vụ" on the plan leads here, to choose another service for this condition.
  const asked = (useLocation().state as { addFor?: string } | null)?.addFor
  // `opensPlan`: there was no plan when the window opened. One that arrives meanwhile does not change what is being filled in.
  const [adding, setAdding] = useState<{ tooth?: string; finding?: ChartFinding; opensPlan: boolean } | null>(() => {
    const finding = chart.findings.find((f) => f.id === asked)
    return finding === undefined ? null : { tooth: finding.toothCode, finding, opensPlan: plan === undefined }
  })
  const add = (to: { tooth?: string; finding?: ChartFinding }) => setAdding({ ...to, opensPlan: plan === undefined })
  const [by, setBy] = useState<'tooth' | 'condition'>('tooth')

  const working = plan?.procedures.filter((i) => !['Declined', 'Skipped'].includes(i.status)) ?? []
  const current = chart.findings.filter(isCurrent)
  const planned = plan === undefined ? undefined : onPatient ? teethInPlans(chart) : new Set(working.flatMap((i) => i.teeth.map((x) => x.toothCode)))
  const selected = options.teeth.find((x) => x.code === tooth)
  // Never hidden while one of them holds something.
  const milkNeeded = current.some((f) => isMilk(f.toothCode))
  const open = new Set(unplanned(chart).map((f) => f.id))
  // Opening the exam is a step back undoes; going from tooth to tooth inside it is not.
  const pick = (code: string) => {
    setExam(false)
    void navigate(`${base}/${code}`)
  }
  const keep = (next: readonly ChartFinding[]) => {
    unsaved.set(personId, next)
    setLines(next)
    // Saving does not end the exam, however it was come back to.
    if (selected === undefined) setExam(true)
  }
  const goTo = (code: string | null) => void navigate(code === null ? base : `${base}/${code}`, { replace: true })

  const flag = (f: ChartFinding) => {
    const says = f.status === 'EnteredInError' ? t('wrong') : isTreated(chart, f) ? t('resolved') : f.status === 'Monitoring' ? t('watching') : null
    return says !== null && <span className="k-flag">{says}</span>
  }

  const rank = (f: ChartFinding): number => (open.has(f.id) ? 0 : isCurrent(f) ? 1 : 2)
  const wrong = chart.findings.filter((f) => f.status === 'EnteredInError').length
  const rows = chart.findings.filter((f) => f.status !== 'Replaced' && (wrongShown || f.status !== 'EnteredInError')).sort((a, b) => rank(a) - rank(b) || b.observedAt.localeCompare(a.observedAt) || byPlace(a, b))

  const windows = (
    <>
      {adding !== null && <AddService personId={personId} plan={adding.opensPlan ? undefined : plan} tooth={adding.tooth} finding={adding.finding} chart={chart} clinical={options} onClose={() => { setAdding(null); if (asked !== undefined) goTo(tooth ?? null) }} />}
      {editing !== null && (
        <FindingDialog
          key={editing.id} finding={editing} chart={chart} nameOf={forms.fullName} options={options} doctorUserId={plan?.doctorUserId}
          onMoved={goTo} onClose={() => setEditing(null)}
        />
      )}
    </>
  )

  // An exam not saved yet is never out of sight, whichever way the page is come back to.
  if (exam || lines.length > 0 || selected !== undefined) return (
    <>
      {windows}
      <ExamSheet
        personId={personId} chart={chart} options={options} plan={plan} lines={lines} onLines={keep} planned={planned} anyPlan={onPatient} milkOn={milkOn} onMilk={setMilkOn}
        tooth={selected ?? null} onTooth={(code) => { setExam(code === null); goTo(code) }}
        onAdd={(code, finding) => add(finding === undefined ? { tooth: code } : { tooth: code, finding })} onEdit={setEditing}
        onClose={() => { unsaved.delete(personId); setLines([]); setExam(false); goTo(null) }}
      />
    </>
  )
  return (
    <div className={onPatient ? 'k-stack' : 'k-split'}>
      {windows}
      <div className="k-stack">
        <Sheet
          title={t('chart')}
          extra={(
            <div className="k-row">
              {!milkNeeded && <button type="button" className="k-link k-sub" onClick={() => setMilkOn(!milkOn)}>{milkOn ? t('hideMilk') : t('showMilk')}</button>}
              <Button onClick={() => add({})}>{t('addItem')}</Button>
              <Button type="primary" onClick={() => setExam(true)}>{t('exam')}</Button>
            </div>
          )}
        >
          <Odontogram chart={chart} planned={planned} anyPlan={onPatient} selected={undefined} milk={milkOn || milkNeeded} onPick={pick} />
        </Sheet>

        <Sheet
          title={t('findings')}
          extra={(
            <div className="k-row">
              {wrong > 0 && by === 'tooth' && <button type="button" className="k-link k-sub" onClick={() => setWrongShown(!wrongShown)}>{wrongShown ? t('hideWrong') : t('showWrong', { n: wrong })}</button>}
              <ByTabs by={by} onChange={setBy} />
            </div>
          )}
        >
          {rows.length === 0 ? <Empty>{t('noFindings')}</Empty> : by === 'condition' ? <ByCondition lines={current} onPick={pick} /> : (
            <div className="k-scroll">
              <table>
                <thead><tr><th>{t('col.tooth')}</th><th>{t('state')}</th><th>{t('work')}</th><th>{t('col.by')}</th></tr></thead>
                <tbody>
                  {rows.map((f) => {
                    // What is already in the mouth was put there by finished work on that tooth.
                    const items = f.layer === 'Fixed' ? itemsOn(chart, f.toothCode).filter((p) => p.status === 'Completed') : itemsFor(chart, f)
                    return (
                      <tr key={f.id} data-testid="record-row" className={isCurrent(f) ? '' : 'k-off'}>
                        <td><button type="button" className="k-link k-num" onClick={() => pick(f.toothCode)}><b>{f.toothCode}</b></button></td>
                        <td>
                          <span className={f.status === 'EnteredInError' ? 'k-strike' : undefined}>{words.state(f)}</span>{' '}
                          {flag(f)}
                          {f.note !== null && <div className="k-sub">{f.note}</div>}
                        </td>
                        <td>
                          {open.has(f.id) ? <div className="k-stack" style={{ gap: 6, justifyItems: 'start' }}><span className="k-flag k-red">{t('unplanned')}</span><Button onClick={() => add({ tooth: f.toothCode, finding: f })}>{t('addToPlan')}</Button></div>
                            : f.status === 'EnteredInError' ? null
                            : items.length === 0 ? <span className="k-dim">{t('noItem')}</span>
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
        </Sheet>
        {!onPatient && <SessionsDone chart={chart} planId={plan?.id} />}
      </div>
      <aside className="k-stack">
        {!onPatient && <HealthSheet personId={personId} link />}
        <RecentEntries personId={personId} chart={chart} itemName={forms.fullName} />
      </aside>
    </div>
  )
}

function RecentEntries({ personId, chart, itemName }: { personId: string; chart: PatientChart; itemName: (p: ChartProcedure) => string }) {
  const t = useT(recordMessages)
  const words = useFindingWords()
  const trail = useClinic<ClinicalTrail>(`/patients/${personId}/clinical-trail`)
  if (trail.data === undefined) return <Sheet title={t('recent')} pad><Waiting query={trail} /></Sheet>

  const say = (e: ClinicalTrailEntry): string => {
    const finding = chart.findings.find((f) => f.id === e.entityId)
    const [was] = finding === undefined || e.action !== 'Corrected' ? [] : earlier(chart, finding)
    if (finding !== undefined && was !== undefined) return t('recent.changed', { what: words.onTooth(finding), was: words.onTooth(was) })
    if (finding !== undefined) return t(e.action === 'EnteredInError' ? 'recent.mistake' : e.action === 'Updated' ? 'recent.treated' : 'recent.found', { what: words.onTooth(finding) })
    const item = chart.procedures.find((p) => p.sessions.some((s) => s.id === e.entityId))
    if (item !== undefined) return t(e.action === 'Corrected' ? 'recent.corrected' : e.action === 'Updated' ? 'recent.done' : 'recent.started', { what: itemName(item) })
    return e.entityType === 'HealthRecord' ? t('recent.health') : e.entityType === 'PatientMedia' ? t('recent.media') : e.summary
  }
  // A session dropped with its item is not work done; the plan's history tells that one.
  const dropped = new Set(chart.procedures.flatMap((p) => p.sessions.filter((s) => s.status === 'Cancelled').map((s) => s.id)))
  // A line that took another's place says it once: the old one being replaced is not news.
  const replaced = new Set(chart.findings.filter((f) => f.status === 'Replaced').map((f) => f.id))
  const told = trail.data.entries.filter((e) => !dropped.has(e.entityId) && !(e.action === 'Updated' && replaced.has(e.entityId)))
  // Conditions saved together are one exam. Work that is finished also charts what it leaves, but beside its session.
  const saved = (e: ClinicalTrailEntry): string => `${e.recordedAt} ${e.recordedBy.id}`
  const atWork = new Set(told.filter((e) => e.entityType === 'ProcedureSession').map(saved))
  const exams = new Map<string, ClinicalTrailEntry[]>()
  for (const e of told) if (e.entityType === 'ToothCondition' && e.action === 'Created' && !atWork.has(saved(e))) exams.set(saved(e), [...(exams.get(saved(e)) ?? []), e])
  const examOf = (e: ClinicalTrailEntry): ClinicalTrailEntry[] => { const all = exams.get(saved(e)) ?? []; return all.length > 1 && all.includes(e) ? all : [e] }
  const entries = told.filter((e) => examOf(e)[0] === e).slice(0, RECENT)
  return (
    <Sheet title={t('recent')}>
      {entries.length === 0 ? <Empty>{t('none')}</Empty> : (
        <ol className="k-led">
          {entries.map((e) => (
            <li key={e.id} data-testid="record-entry">
              <time><When {...clinicAt(e.recordedAt)} /></time>
              <div>{examOf(e).length > 1 ? t('recent.exam', { n: examOf(e).length, teeth: new Set(examOf(e).map((x) => chart.findings.find((f) => f.id === x.entityId)?.toothCode)).size }) : say(e)}</div>
              {e.reason !== null && !(e.entityType === 'ToothCondition' && e.action === 'Corrected') && <div className="k-sub">{t('reasonIs', { reason: e.reason })}</div>}
              <Whos people={[{ role: e.recordedBy.role as Role, name: e.recordedBy.name }]} />
            </li>
          ))}
        </ol>
      )}
    </Sheet>
  )
}
