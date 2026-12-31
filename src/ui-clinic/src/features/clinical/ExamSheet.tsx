/**
 * "Khám răng": one pass over the mouth. With a tooth chosen, what is pressed in
 * the list goes on it, and another tooth pressed is the next one. With none, a
 * condition is chosen first and goes on every tooth pressed. Everything marked is
 * listed under the chart (`MarkedTeeth.tsx`), saved a line at a time or together,
 * and the exam stays open until it is closed. What is not saved yet is kept while
 * another page is looked at.
 *
 * On the patient's page one tooth is examined beside the list of teeth, which stays
 * where it is; saved, the panel closes (`ToothPanel.tsx`; `decisions.md`, 2026-12-31).
 *
 * "Hồ sơ mới" is the same exam on an empty chart, saved whole, with or without
 * anything found: that is when it takes over from the record before it.
 */

import { Alert, App, Button } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { ApiError } from '../../shared/api/client'
import { send, type PlanPageData } from '../../shared/desk/api'
import { Sheet } from '../../shared/desk/parts'
import { errorText } from '../../shared/forms/fieldErrors'
import { useLanguage } from '../../shared/i18n/language'
import { useT } from '../../shared/i18n/messages'
import type { ChartFinding, ChartTooth, ClinicalOptions, PatientChart } from './api'
import { ConditionList } from './ConditionList'
import type { Choice } from './conditions'
import { changing, entriesOn, examRows, lineFor, needsSurface, openOn, press, pressAgain, put, tidy, withExam, type Exam } from './exam'
import { Examiner } from './Examiner'
import { GradePicker } from './GradePicker'
import { MarkedTeeth } from './MarkedTeeth'
import { Odontogram } from './Odontogram'
import { recordMessages } from './recordMessages'
import { saveExam, saveRecord } from './saveExam'
import { drawnAs, isCurrent, isMilk } from './teeth'
import { ToothPanel } from './ToothPanel'
import { Badge, ToothArt, ToothRing } from './ToothDrawing'
import { useConditionTypes } from './useConditionTypes'
import { useExaminer } from './useExaminer'

interface ExamProps {
  personId: string
  chart: PatientChart
  options: ClinicalOptions
  plan?: PlanPageData | undefined
  /** Not saved yet. */
  exam: Exam
  /** What the new record will be called; undefined when what is found goes on the one there is. */
  newName?: string | undefined
  onLines: (lines: readonly ChartFinding[]) => void
  /** Teeth the open plan works on. */
  planned?: ReadonlySet<string> | undefined
  anyPlan?: boolean | undefined
  /** The tooth being examined; null while a condition goes on several. */
  tooth: ChartTooth | null
  onTooth: (toothCode: string | null) => void
  milkOn: boolean
  onMilk: (on: boolean) => void
  onAdd: (toothCode: string, finding?: ChartFinding) => void
  onEdit: (finding: ChartFinding) => void
  onClose: () => void
  /** Only the chosen tooth, next to a chart that is there already; with what stands above it, which can ask to leave as well. */
  beside?: ((leave: () => void) => ReactNode) | undefined
}

const reasonOf = (error: unknown): string => (error instanceof ApiError && error.code !== 'NETWORK_ERROR' ? error.message : errorText(error))

export function ExamSheet({ personId, chart, options, plan, exam: { lines, on, isNew }, newName, onLines, planned, anyPlan, tooth: at, onTooth, milkOn, onMilk, onAdd, onEdit, onClose, beside }: ExamProps) {
  const t = useT(recordMessages)
  const language = useLanguage()
  const { message, modal } = App.useApp()
  const queryClient = useQueryClient()
  const examiner = useExaminer(plan?.doctorUserId)
  const types = useConditionTypes()
  const [choice, setChoice] = useState<Choice | null>(null)
  const [grade, setGrade] = useState<number | null>(null)
  const [chosenAt, setChosenAt] = useState(at?.code)
  const [saving, setSaving] = useState<string | null>(null)
  // Why a line was not saved, until it is changed.
  const [refused, setRefused] = useState<ReadonlyMap<ChartFinding, string>>(new Map())
  const [notSaved, setNotSaved] = useState<string | null>(null)

  const busy = saving !== null
  const keep = (next: readonly ChartFinding[]) => { if (!busy) onLines(tidy(chart, next)) }
  const waiting = lines.length > 0
  useEffect(() => {
    if (!waiting) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [waiting])

  // Where the user is by the time something is saved: at another tooth, or on another page.
  const now = useRef<string | undefined>(undefined)
  useEffect(() => {
    now.current = at?.code
    return () => { now.current = undefined }
  }, [at?.code])

  const leave = () => {
    if (!waiting) return onClose()
    modal.confirm({ title: t('leaveTitle', { n: lines.length }), content: t('leaveWhy'), okText: t('leaveOk'), okButtonProps: { danger: true }, cancelText: t('leaveNo'), onOk: onClose })
  }

  const arm = (next: Choice | null) => {
    setChoice(next)
    setGrade(null)
  }
  // What was chosen for one tooth is never in hand for the next, however it was reached.
  if (chosenAt !== at?.code) {
    setChosenAt(at?.code)
    arm(null)
  }
  const rows = examRows(chart, lines, options.teeth)
  const recorded = (toothCode: string, c: Choice) => openOn(chart, { toothCode, conditionType: c.type.value })
  // What the tooth has now, less what finished work was for: found again, that is a new line.
  const open = rows.filter((r) => r.line !== undefined || openOn(chart, r.was) === r.was).map((r) => r.now)
  // On a chosen tooth the last entry pressed stays at hand, for its surfaces and its Phân loại, until its line is taken off.
  const line = at === null || choice === null ? undefined : lineFor(open, at.code, choice)
  const armed = choice !== null && at !== null && line === undefined && !needsSurface(choice) ? null : choice
  const onList = at === null ? [] : [...entriesOn(open, at.code)]
  const choose = (c: Choice) => {
    const off = c.key === armed?.key
    if (at === null) return arm(off ? null : c)
    const was = recorded(at.code, c)
    if (was !== undefined && lineFor(lines, at.code, c)?.replacesId !== null) {
      const next = pressAgain(was, lines, c, at, null, null)
      if (next !== undefined) keep(next)
      else if (!off && !c.type.bySurface) return void message.info(t('alreadyOn', { code: at.code, what: c.name }))
      return arm(off ? null : c)
    }
    if (off && !onList.includes(c.key)) return arm(null)
    keep(put(lines, c, at))
    arm(onList.includes(c.key) ? null : c)
  }
  const pressed = (toothCode: string, surface: string | null) => {
    const tooth = options.teeth.find((x) => x.code === toothCode)
    if (tooth === undefined) return
    if (toothCode !== at?.code && (at !== null || armed === null)) return onTooth(toothCode)
    if (armed === null || (at !== null && !armed.type.bySurface)) return
    if (needsSurface(armed) && surface === null) return void message.info(t('pressSurface'))
    if (at !== null && surface === null) return
    const how = line === undefined ? grade : null
    const was = recorded(toothCode, armed)
    if (was === undefined || lineFor(lines, toothCode, armed)?.replacesId === null) return keep(press(lines, armed, tooth, surface, how))
    const next = pressAgain(was, lines, armed, tooth, surface, how)
    if (next === undefined) return void message.info(surface === null ? t('alreadyOn', { code: toothCode, what: armed.name }) : t('keepSurface'))
    keep(next)
  }
  const change = (now: ChartFinding, patch: Partial<ChartFinding>) => {
    const row = rows.find((r) => r.now.id === now.id)
    if (row === undefined) return
    keep(row.line === undefined ? [...lines, { ...changing(row.was), ...patch }] : lines.map((f) => (f === row.line ? { ...f, ...patch } : f)))
  }

  /** Saves these and stays: the tooth, the list and what else is not saved are as they were. Beside the list there is nothing to stay for once all is saved. */
  const save = async (which: readonly ChartFinding[], what: string) => {
    setSaving(what)
    const { saved, refused: no } = await saveExam({ personId, on, chart, lines: which, doneBy: examiner.doneBy, post: send })
    await queryClient.invalidateQueries()
    onLines(lines.filter((f) => !saved.has(f)))
    setRefused(new Map([...no].map(([f, error]) => [f, reasonOf(error)])))
    if (saved.size > 0) {
      arm(null)
      const only = which.length === 1 ? which[0] : undefined
      void message.success(only === undefined ? t('examSaved', { n: saved.size }) : t('rowSaved', { code: only.toothCode }))
    }
    setSaving(null)
    if (beside !== undefined && no.size === 0 && now.current === at?.code) onClose()
  }

  // A patient's first record opens with their first condition: it is only saved by itself when nothing is found.
  const whole = newName !== undefined && (isNew || !waiting)
  const saveWhole = async () => {
    setSaving('all')
    const no = await saveRecord({ personId, on, lines, doneBy: examiner.doneBy, post: send })
    await queryClient.invalidateQueries()
    setSaving(null)
    if (no === undefined) {
      void message.success(t('recordSaved', { name: newName ?? '' }))
      return onClose()
    }
    setRefused(new Map(no.about === undefined ? [] : [[no.about, reasonOf(no.error)]]))
    setNotSaved(no.about === undefined ? reasonOf(no.error) : null)
  }

  // Said once for all the lines it is about.
  const why = new Map<string, string[]>()
  for (const f of lines) {
    const reason = refused.get(f)
    if (reason !== undefined) why.set(reason, [...(why.get(reason) ?? []), `${t('tooth', { code: f.toothCode })}, ${f.conditionName}`])
  }
  const drawn = withExam(chart, lines, options.teeth)
  const marks = drawn.findings.filter((f) => f.toothCode === at?.code && isCurrent(f)).map((f) => ({ ...f, layer: drawnAs(drawn, f) }))
  const milkNeeded = (at !== null && isMilk(at.code)) || rows.some((r) => isMilk(r.now.toothCode))
  const inHand = (
    <div className={at === null ? 'k-armed' : 'k-armed k-one'} aria-live="polite">
      {at !== null && (
        <div className="k-atooth">
          <ToothArt code={at.code} marks={marks} types={types} />
          <ToothRing alone code={at.code} marks={marks} types={types} onFace={armed?.type.bySurface === true ? (surface) => pressed(at.code, surface) : undefined} />
          <div>
            <h3 className="k-big">{t('tooth', { code: at.code })}</h3><div className="k-sub">{language === 'vi' ? at.nameVi : at.name}</div>
            <button type="button" className="k-link k-sub" onClick={() => onTooth(null)}>{t('manyTeeth')}</button>
          </div>
        </div>
      )}
      {armed === null ? <p className="k-sub">{at === null ? t('examHow') : t('examOne')}</p> : (
        <>
          <div className="k-row"><Badge type={armed.type}>{armed.badge}</Badge><b>{armed.name}</b><span className="k-sub">{at === null ? (armed.type.bySurface ? t('pressSurfaces') : t('pressTeeth')) : armed.type.bySurface && t('pressRing', { code: at.code })}</span></div>
          <GradePicker value={line === undefined ? grade : line.grade} onChange={(n) => (line === undefined ? setGrade(n) : change(line, { grade: n }))} />
        </>
      )}
    </div>
  )
  const conditions = <ConditionList types={options.conditionTypes} chosen={new Set(armed === null ? onList : [...onList, armed.key])} onChoose={choose} focus />
  const problems = (
    <>
      {why.size > 0 && <Alert type="error" showIcon title={[...why].map(([reason, which]) => <div key={reason}>{t('refused', { which: which.join('; '), why: reason })}</div>)} style={{ margin: '12px 16px' }} />}
      {notSaved !== null && <Alert type="error" showIcon title={<span className="k-why">{notSaved}</span>} style={{ margin: '12px 16px' }} />}
    </>
  )
  if (beside !== undefined && at !== null) return (
    <>
      {beside(leave)}
      <Sheet title={t('exam')} extra={<Button onClick={leave} disabled={busy}>{t('close')}</Button>}>
        <ToothPanel at={at.code} chart={chart} rows={rows} busy={busy} onChange={(row, patch) => change(row.now, patch)} onDrop={(f) => keep(lines.filter((x) => x !== f))} onEdit={onEdit} inHand={inHand} conditions={conditions} />
        <div className="k-examfoot">
          {problems}
          <Examiner {...examiner} />
          <Button type="primary" block disabled={!waiting || busy} loading={busy} onClick={() => void save(lines, 'all')}>{lines.length > 1 ? t('saveAll', { n: lines.length }) : t('saveRow')}</Button>
        </div>
      </Sheet>
    </>
  )
  return (
    <Sheet
      title={isNew ? t('newExam', { name: newName ?? '' }) : t('exam')}
      extra={<div className="k-row">{!milkNeeded && <button type="button" className="k-link k-sub" onClick={() => onMilk(!milkOn)}>{milkOn ? t('hideMilk') : t('showMilk')}</button>}<Button onClick={leave} disabled={busy}>{t('close')}</Button></div>}
    >
      <div className="k-exam">
        <div className="k-examside">
          {inHand}
          {conditions}
        </div>
        <Odontogram
          chart={drawn} planned={planned} anyPlan={anyPlan} selected={at?.code} milk={milkOn || milkNeeded}
          onPick={(code) => pressed(code, null)} onFace={armed?.type.bySurface === true ? pressed : undefined}
        />
      </div>
      <MarkedTeeth
        chart={chart} drawn={drawn} rows={rows} at={at?.code} plan={plan} saving={saving} refused={refused} whole={isNew} onTooth={onTooth} onAdd={onAdd} onEdit={onEdit}
        onChange={(row, patch) => change(row.now, patch)} onDrop={(f) => keep(lines.filter((x) => x !== f))} onSave={(f) => void save([f], f.id)}
      />
      {problems}
      <div className="k-examfoot">
        <Examiner {...examiner} />
        <div className="k-row">
          {(waiting || whole) && <span className="k-sub">{waiting ? t('notSaved', { n: lines.length }) : t('savesEmpty')}</span>}
          {whole ? <Button type="primary" disabled={busy} loading={busy} onClick={() => void saveWhole()}>{t('saveRecord', { name: newName })}</Button>
            : <Button type="primary" disabled={!waiting || busy} loading={saving === 'all'} onClick={() => void save(lines, 'all')}>{waiting ? t('saveAll', { n: lines.length }) : t('allSaved')}</Button>}
        </div>
      </div>
    </Sheet>
  )
}
