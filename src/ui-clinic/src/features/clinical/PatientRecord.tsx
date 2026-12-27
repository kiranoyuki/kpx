/**
 * A patient's clinical record: the whole mouth, one tooth's condition beside
 * its treatment, everything recorded, and the sessions done. It opens inside a
 * treatment plan, where a condition becomes an item and an item is worked
 * without leaving; a patient with no open plan has it on a page of its own,
 * where the first item opens the plan.
 */

import { Button } from 'antd'
import { useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { useClinic, type PlanPageData, type Role } from '../../shared/desk/api'
import { clinicAt } from '../../shared/desk/format'
import { Empty, Sheet, Status, Waiting, When, Who, Whos } from '../../shared/desk/parts'
import { useLanguage } from '../../shared/i18n/language'
import { useT } from '../../shared/i18n/messages'
import { HealthSheet } from '../people/HealthSheet'
import { AddService } from '../planning/AddService'
import { ItemActions } from '../planning/ItemActions'
import type { ChartFinding, ChartProcedure, ClinicalOptions, ClinicalTrail, ClinicalTrailEntry, PatientChart } from './api'
import { ByCondition, ByTabs } from './ByCondition'
import { hasUnsavedExam } from './exam'
import { ExamSheet } from './ExamSheet'
import { FindingDialog } from './FindingDialog'
import { Odontogram } from './Odontogram'
import { recordMessages } from './recordMessages'
import { byPlace, earlier, isCurrent, isMilk, isTreated, itemsFor, itemsOn, toCheck, unplanned } from './teeth'
import { useFindingWords } from './useFindingWords'
import { useRecordForms } from './useRecordForms'

const RECENT = 6
const CLOSED = ['Completed', 'Cancelled']

/** `base` is this record's address; the chosen tooth is the part after it. `moveOn` leads away, once no window is open here. */
interface RecordProps { personId: string; base: string; tooth?: string | undefined; plan?: PlanPageData | undefined; moveOn?: ReactNode }

export function PatientRecord(props: RecordProps) {
  const chart = useClinic<PatientChart>(`/patients/${props.personId}/chart`)
  const options = useClinic<ClinicalOptions>('/clinical-options')
  if (chart.data === undefined) return <Waiting query={chart} />
  if (options.data === undefined) return <Waiting query={options} />
  return <RecordBody {...props} chart={chart.data} options={options.data} />
}

function RecordBody({ personId, base, tooth, plan, moveOn, chart, options }: RecordProps & { chart: PatientChart; options: ClinicalOptions }) {
  const t = useT(recordMessages)
  const words = useFindingWords()
  const forms = useRecordForms(chart)
  const navigate = useNavigate()
  const language = useLanguage()
  const panel = useRef<HTMLDivElement>(null)
  const [milkOn, setMilkOn] = useState(false)
  const [wrongShown, setWrongShown] = useState(false)
  const [examining, setExamining] = useState(() => hasUnsavedExam(personId))
  const [recording, setRecording] = useState(false)
  const [editing, setEditing] = useState<ChartFinding | null>(null)
  const [adding, setAdding] = useState<{ tooth: string; finding?: ChartFinding } | null>(null)
  const [by, setBy] = useState<'tooth' | 'condition'>('tooth')

  const canAdd = plan === undefined || !CLOSED.includes(plan.status)
  const working = plan?.procedures.filter((i) => !['Declined', 'Skipped'].includes(i.status)) ?? []
  const current = chart.findings.filter(isCurrent)
  const first = working.find((i) => i.status !== 'Completed' && i.teeth.length > 0) ?? working.find((i) => i.teeth.length > 0)
  const selected = options.teeth.find((x) => x.code === (tooth ?? first?.teeth[0]?.toothCode ?? current[0]?.toothCode))
  // Never hidden while one of them holds something, or is the tooth being read.
  const milkNeeded = (selected !== undefined && isMilk(selected.code)) || current.some((f) => isMilk(f.toothCode))
  const open = new Set(unplanned(chart).map((f) => f.id))
  const pick = (code: string) => void navigate(`${base}/${code}`, { replace: true })
  const addFor = (finding: ChartFinding, main: boolean) =>
    canAdd && <Button type={main ? 'primary' : 'default'} onClick={() => setAdding({ tooth: finding.toothCode, finding })}>{t('addToPlan')}</Button>

  const itemLine = (item: ChartProcedure) => (
    <>
      <div className={item.status === 'Skipped' ? 'k-strike' : undefined}>{forms.itemName(item)}</div>
      <div className="k-row k-sub" style={{ gap: '2px 14px' }}><Status of="proc" value={item.status} />{item.planId !== plan?.id && <Link to={`/plans/${item.planId}`}>{item.planTitle}</Link>}{toCheck(chart, item.id) !== undefined && <Link className="k-flag" to={`/plans/${item.planId}`}>{t('checkService')}</Link>}</div>
    </>
  )
  const seen = (f: ChartFinding) => <><When {...clinicAt(f.observedAt)} /><Who role={f.observedByRole} name={f.observedByName} /></>

  /** What the line said before, each with when it was changed. */
  const before = (f: ChartFinding) => earlier(chart, f).map((w, i, all) => (
    <div key={w.id} className="k-sub" data-testid="earlier"><When {...clinicAt((all[i - 1] ?? f).observedAt)} />, {t('was', { what: (w.toothCode === f.toothCode ? words.state(w) : words.onTooth(w)) + (w.note === null || w.note === f.note ? '' : `, “${w.note}”`) })}</div>
  ))

  /** Planned on another tooth for a condition that turned out to be on this one. */
  const toMove = (code: string) => chart.procedures.filter((p) => { const c = toCheck(chart, p.id); return c?.now.toothCode === code && c.was.toothCode !== code })

  const flag = (f: ChartFinding) => {
    const says = f.status === 'EnteredInError' ? t('wrong') : isTreated(chart, f) ? t('resolved') : f.status === 'Monitoring' ? t('watching') : null
    return says !== null && <span className="k-flag">{says}</span>
  }

  const rank = (f: ChartFinding): number => (open.has(f.id) ? 0 : isCurrent(f) ? 1 : 2)
  const wrong = chart.findings.filter((f) => f.status === 'EnteredInError').length
  const rows = chart.findings.filter((f) => f.status !== 'Replaced' && (wrongShown || f.status !== 'EnteredInError')).sort((a, b) => rank(a) - rank(b) || b.observedAt.localeCompare(a.observedAt) || byPlace(a, b))
  const show = (code: string) => { pick(code); panel.current?.scrollIntoView({ block: 'center' }) }

  if (examining) return <ExamSheet personId={personId} chart={chart} options={options} doctorUserId={plan?.doctorUserId} onClose={() => setExamining(false)} />
  return (
    <div className="k-split">
      {adding === null && editing === null && !recording && moveOn}
      {adding !== null && <AddService personId={personId} plan={plan} tooth={adding.tooth} finding={adding.finding} chart={chart} clinical={options} onClose={() => setAdding(null)} />}
      <div className="k-stack">
        <Sheet
          title={t('chart')}
          extra={(
            <div className="k-row">
              {!milkNeeded && <button type="button" className="k-link k-sub" onClick={() => setMilkOn(!milkOn)}>{milkOn ? t('hideMilk') : t('showMilk')}</button>}
              <Button type="primary" onClick={() => setExamining(true)}>{t('exam')}</Button>
            </div>
          )}
        >
          <Odontogram chart={chart} planned={plan === undefined ? undefined : new Set(working.flatMap((i) => i.teeth.map((x) => x.toothCode)))} selected={selected?.code} milk={milkOn || milkNeeded} onPick={pick} />
          {selected === undefined ? <Empty>{t('pick')}</Empty> : (
            <div className="k-tooth" ref={panel} data-testid="tooth-panel">
              <div className="k-row" style={{ justifyContent: 'space-between' }}>
                <div><h3 className="k-big">{t('tooth', { code: selected.code })}</h3><p className="k-sub">{language === 'vi' ? selected.nameVi : selected.name}</p></div>
                <div className="k-row">
                  <Button onClick={() => setRecording(true)}>{t('record')}</Button>
                  {recording && <FindingDialog personId={personId} teeth={[selected.code]} options={options} doctorUserId={plan?.doctorUserId} onClose={() => setRecording(false)} />}
                  {editing !== null && (
                    <FindingDialog
                      key={editing.id} personId={personId} teeth={[editing.toothCode]} options={options} doctorUserId={plan?.doctorUserId}
                      edit={{ finding: editing, chart, nameOf: forms.fullName, onMoved: pick }} onClose={() => setEditing(null)}
                    />
                  )}
                  {/* A condition still waiting has this button beside it, to the same window. */}
                  {canAdd && !current.some((f) => f.toothCode === selected.code && open.has(f.id)) && <Button onClick={() => setAdding({ tooth: selected.code })}>{t('addItem')}</Button>}
                </div>
              </div>
              <div className="k-pair">
                <section>
                  <h4>{t('state')}</h4>
                  {current.some((f) => f.toothCode === selected.code) ? (
                    <ul>
                      {current.filter((f) => f.toothCode === selected.code).map((f) => (
                        <li key={f.id}>
                          <div>
                            <b>{words.state(f)}</b> {flag(f)}
                            {f.note !== null && <div className="k-sub">{f.note}</div>}
                            <div className="k-row k-sub" style={{ gap: '4px 12px' }}>{seen(f)}</div>
                            {before(f)}
                          </div>
                          <div className="k-row">{open.has(f.id) && addFor(f, true)}{!isTreated(chart, f) && <button type="button" className="k-link k-sub" onClick={() => setEditing(f)}>{t('edit')}</button>}<button type="button" className="k-link k-sub" onClick={() => forms.mistake(f)}>{t('mistake')}</button></div>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="k-dim">{t('nothingHere')}</p>}
                </section>
                <section>
                  <h4>{t('work')}</h4>
                  {itemsOn(chart, selected.code).length + toMove(selected.code).length > 0 ? (
                    <ul>
                      {toMove(selected.code).map((p) => (
                        <li key={p.id}><div>{forms.fullName(p)}<div><Link className="k-flag" to={`/plans/${p.planId}`}>{t('checkService')}</Link></div></div></li>
                      ))}
                      {itemsOn(chart, selected.code).map((p) => {
                        const item = plan?.procedures.find((i) => i.id === p.id)
                        return <li key={p.id} data-testid="tooth-item"><div>{itemLine(p)}</div>{plan !== undefined && item !== undefined && <ItemActions plan={plan} item={item} />}</li>
                      })}
                    </ul>
                  ) : <p className="k-dim">{t('noWork')}</p>}
                </section>
              </div>
            </div>
          )}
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
          {rows.length === 0 ? <Empty>{t('noFindings')}</Empty> : by === 'condition' ? <ByCondition lines={current} onPick={show} /> : (
            <div className="k-scroll">
              <table>
                <thead><tr><th>{t('col.tooth')}</th><th>{t('state')}</th><th>{t('work')}</th><th>{t('col.by')}</th></tr></thead>
                <tbody>
                  {rows.map((f) => {
                    // What is already in the mouth was put there by finished work on that tooth.
                    const items = f.layer === 'Fixed' ? itemsOn(chart, f.toothCode).filter((p) => p.status === 'Completed') : itemsFor(chart, f)
                    return (
                      <tr key={f.id} data-testid="record-row" className={isCurrent(f) ? '' : 'k-off'}>
                        <td><button type="button" className="k-link k-num" onClick={() => show(f.toothCode)}><b>{f.toothCode}</b></button></td>
                        <td>
                          <span className={f.status === 'EnteredInError' ? 'k-strike' : undefined}>{words.state(f)}</span>{' '}
                          {flag(f)}
                          {f.note !== null && <div className="k-sub">{f.note}</div>}
                        </td>
                        <td>
                          {open.has(f.id) ? <div className="k-stack" style={{ gap: 6, justifyItems: 'start' }}><span className="k-flag k-red">{t('unplanned')}</span>{addFor(f, false)}</div>
                            : f.status === 'EnteredInError' ? null
                            : items.length === 0 ? <span className="k-dim">{t('noItem')}</span>
                            : items.map((p) => <div key={p.id}>{itemLine(p)}</div>)}
                        </td>
                        <td className="k-sub"><div className="k-whos">{seen(f)}</div></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Sheet>
        <SessionsDone chart={chart} planId={plan?.id} forms={forms} />
      </div>
      <aside className="k-stack">
        <HealthSheet personId={personId} />
        <RecentEntries personId={personId} chart={chart} itemName={forms.fullName} />
      </aside>
    </div>
  )
}

function SessionsDone({ chart, planId, forms }: { chart: PatientChart; planId: string | undefined; forms: ReturnType<typeof useRecordForms> }) {
  const t = useT(recordMessages)
  const done = chart.procedures
    .flatMap((p) => p.sessions.flatMap((s) => (s.completedAt === null ? [] : [{ p, s, at: s.completedAt }])))
    .sort((a, b) => b.at.localeCompare(a.at) || b.s.sessionNumber - a.s.sessionNumber)
  return (
    <Sheet title={t('sessions')}>
      {done.length === 0 ? <Empty>{t('noSessions')}</Empty> : (
        <ul className="k-list">
          {done.map(({ p, s, at }) => (
            <li key={s.id} data-testid="session-done">
              <div>
                <b>{forms.fullName(p)}</b>{p.plannedSessions > 1 && <span className="k-dim">, {t('nth', { n: s.sessionNumber, total: p.plannedSessions })}</span>}
                <div className="k-row k-sub" style={{ gap: '4px 12px' }}>
                  <When {...clinicAt(at)} />
                  <Whos people={[{ role: 'Doctor', name: s.performedByName }, ...(s.assistantName === null ? [] : [{ role: 'Assistant' as const, name: s.assistantName }])]} />
                  {p.planId !== planId && <Link to={`/plans/${p.planId}`}>{p.planTitle}</Link>}
                </div>
                <p style={{ marginTop: 4 }}>{s.progressNote ?? <span className="k-dim">{t('noNote')}</span>} {s.lastEntry?.action === 'Corrected' && <span className="k-flag">{t('corrected')}</span>}</p>
                {/* Stock is drawn for the item, not one session: said once, on its latest. */}
                {p.materials.length > 0 && done.find((x) => x.p.id === p.id)?.s.id === s.id && <div className="k-sub">{t('materials', { list: p.materials.map((m) => `${String(m.quantity)} ${m.unit} ${m.item}`).join(', ') })}</div>}
              </div>
              <div className="k-row">
                <button type="button" className="k-link k-sub" onClick={() => forms.note(p, s)}>{t('editNote')}</button>
                <button type="button" className="k-link k-sub" onClick={() => void forms.material(p)}>{t('addMaterial')}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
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
