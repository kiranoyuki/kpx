/**
 * "Khám răng": one pass over the mouth, saved once. With a tooth chosen, what is
 * pressed in the list goes on it, and another tooth pressed is the next one. With
 * none, a condition is chosen first and goes on every tooth pressed. What is not
 * saved yet is kept while another page is looked at.
 */

import { Alert, App, Button, Checkbox, Input, Select } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'

import { ApiError } from '../../shared/api/client'
import { send } from '../../shared/desk/api'
import { Empty, Sheet } from '../../shared/desk/parts'
import { errorText } from '../../shared/forms/fieldErrors'
import { useLanguage } from '../../shared/i18n/language'
import { useT } from '../../shared/i18n/messages'
import type { ChartFinding, ChartTooth, ClinicalOptions, PatientChart } from './api'
import { ByCondition, ByTabs } from './ByCondition'
import { ConditionList } from './ConditionList'
import type { Choice } from './conditions'
import { entriesOn, lineFor, needsSurface, press, put, unsaved, withExam } from './exam'
import { Examiner } from './Examiner'
import { GradePicker } from './GradePicker'
import { Odontogram } from './Odontogram'
import { recordMessages } from './recordMessages'
import { byPlace, isCurrent, isMilk } from './teeth'
import { Badge } from './ToothDrawing'
import { useExaminer } from './useExaminer'
import { useFindingWords } from './useFindingWords'

interface ExamProps {
  personId: string
  chart: PatientChart
  options: ClinicalOptions
  doctorUserId?: string | undefined
  /** Teeth the open plan works on. */
  planned?: ReadonlySet<string> | undefined
  /** The tooth being examined; null while a condition goes on several. */
  tooth: ChartTooth | null
  onTooth: (toothCode: string | null) => void
  milkOn: boolean
  onMilk: (on: boolean) => void
  /** What the chosen tooth has on record already. */
  children?: ReactNode
  onClose: () => void
}

export function ExamSheet({ personId, chart, options, doctorUserId, planned, tooth: at, onTooth, milkOn, onMilk, children, onClose }: ExamProps) {
  const t = useT(recordMessages)
  const language = useLanguage()
  const words = useFindingWords()
  const { message, modal } = App.useApp()
  const queryClient = useQueryClient()
  const examiner = useExaminer(doctorUserId)
  const [lines, setLines] = useState<readonly ChartFinding[]>(() => unsaved.get(personId) ?? [])
  const [choice, setChoice] = useState<Choice | null>(null)
  const [grade, setGrade] = useState<number | null>(null)
  const [chosenAt, setChosenAt] = useState(at?.code)
  const [by, setBy] = useState<'tooth' | 'condition'>('tooth')
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const keep = (next: readonly ChartFinding[]) => {
    unsaved.set(personId, next)
    setLines(next)
  }
  const waiting = lines.length > 0
  useEffect(() => {
    if (!waiting) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [waiting])

  const close = () => {
    unsaved.delete(personId)
    onClose()
  }
  const leave = () => {
    if (!waiting) return close()
    modal.confirm({ title: t('leaveTitle', { n: lines.length }), content: t('leaveWhy'), okText: t('leaveOk'), okButtonProps: { danger: true }, cancelText: t('leaveNo'), onOk: close })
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
  // On a chosen tooth the last entry pressed stays at hand, for its surfaces and its Phân loại, until its line is taken off.
  const line = at === null || choice === null ? undefined : lineFor(lines, at.code, choice)
  const armed = choice !== null && at !== null && line === undefined && !needsSurface(choice) ? null : choice
  const onList = at === null ? [] : [...entriesOn(lines, at.code)]
  const choose = (c: Choice) => {
    const off = c.key === armed?.key
    if (at === null) return arm(off ? null : c)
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
    keep(press(lines, armed, tooth, surface, line === undefined ? grade : null))
  }
  const change = (which: ChartFinding, patch: Partial<ChartFinding>) => keep(lines.map((f) => (f.id === which.id ? { ...f, ...patch } : f)))

  const save = async () => {
    setSaving(true)
    setProblem(null)
    try {
      await send(`/patients/${personId}/findings`, {
        doneBy: examiner.doneBy,
        findings: lines.map(({ toothCode, surfaces, conditionType, status, decayLevel, grade: g, note }) => ({ toothCode, surfaces, conditionType, status, decayLevel, grade: g, note })),
      })
      await queryClient.invalidateQueries()
      void message.success(t('examSaved', { n: lines.length }))
      close()
    } catch (error) {
      const refused = error instanceof ApiError ? lines[Number(/^findings\.(\d+)/.exec(error.field ?? '')?.[1] ?? -1)] : undefined
      const why = error instanceof ApiError && error.code !== 'NETWORK_ERROR' ? error.message : errorText(error)
      setProblem(refused === undefined ? why : `${t('tooth', { code: refused.toothCode })}, ${refused.conditionName}: ${why}`)
      setSaving(false)
    }
  }

  const sorted = [...lines].sort(byPlace)
  const teeth = new Set(lines.map((f) => f.toothCode)).size
  const milkNeeded = (at !== null && isMilk(at.code)) || [...lines, ...chart.findings.filter(isCurrent)].some((f) => isMilk(f.toothCode))
  return (
    <Sheet
      title={t('exam')}
      extra={<div className="k-row">{!milkNeeded && <button type="button" className="k-link k-sub" onClick={() => onMilk(!milkOn)}>{milkOn ? t('hideMilk') : t('showMilk')}</button>}<Button onClick={leave}>{t('close')}</Button></div>}
    >
      <div className="k-exam">
        <ConditionList types={options.conditionTypes} chosen={new Set(armed === null ? onList : [...onList, armed.key])} onChoose={choose} focus />
        <div>
          <div className={at === null ? 'k-armed' : 'k-armed k-one'} aria-live="polite">
            {at !== null && (
              <div className="k-row" style={{ justifyContent: 'space-between' }}>
                <div className="k-row"><h3 className="k-big">{t('tooth', { code: at.code })}</h3><span className="k-sub">{language === 'vi' ? at.nameVi : at.name}</span></div>
                <button type="button" className="k-link k-sub" onClick={() => onTooth(null)}>{t('manyTeeth')}</button>
              </div>
            )}
            {armed === null ? <p className="k-sub">{at === null ? t('examHow') : t('examOne')}</p> : (
              <>
                <div className="k-row"><Badge type={armed.type}>{armed.badge}</Badge><b>{armed.name}</b><span className="k-sub">{at === null ? (armed.type.bySurface ? t('pressSurfaces') : t('pressTeeth')) : armed.type.bySurface && t('pressRing', { code: at.code })}</span></div>
                <GradePicker value={line === undefined ? grade : line.grade} onChange={(n) => (line === undefined ? setGrade(n) : change(line, { grade: n }))} />
              </>
            )}
          </div>
          <Odontogram
            chart={withExam(chart, lines, options.teeth)} planned={planned} selected={at?.code} milk={milkOn || milkNeeded}
            onPick={(code) => pressed(code, null)} onFace={armed?.type.bySurface === true ? pressed : undefined}
          />
          {children}
        </div>
      </div>
      <div className="k-examlines">
        <div className="k-row"><h2>{t('thisExam')}</h2><ByTabs by={by} onChange={setBy} /></div>
        {!waiting ? <Empty>{t('nothingYet')}</Empty> : by === 'condition' ? <ByCondition lines={lines} /> : (
          <div className="k-scroll">
            <table className="k-lines">
              <thead><tr><th>{t('col.tooth')}</th><th>{t('state')}</th><th>{t('grade')}</th><th>{t('note')}</th><th>{t('watchShort')}</th><th><span className="k-sr">{t('drop')}</span></th></tr></thead>
              <tbody>
                {sorted.map((f, i) => (
                  <tr key={f.id} data-testid="exam-line">
                    <td className="k-num"><b>{sorted[i - 1]?.toothCode === f.toothCode ? '' : f.toothCode}</b></td>
                    <td>{words.state({ ...f, grade: null })}</td>
                    <td>
                      <Select
                        aria-label={t('ofTooth', { what: t('grade'), code: f.toothCode })} value={f.grade ?? undefined} allowClear placeholder={t('notStated')} style={{ width: 132 }}
                        onChange={(n: number | undefined) => change(f, { grade: n ?? null })} options={[0, 1, 2, 3, 4].map((n) => ({ value: n, label: String(n) }))}
                      />
                    </td>
                    <td><Input aria-label={t('ofTooth', { what: t('note'), code: f.toothCode })} value={f.note ?? ''} onChange={(e) => change(f, { note: e.target.value === '' ? null : e.target.value })} /></td>
                    <td><Checkbox aria-label={t('ofTooth', { what: t('watchShort'), code: f.toothCode })} checked={f.status === 'Monitoring'} onChange={(e) => change(f, { status: e.target.checked ? 'Monitoring' : 'Active' })} /></td>
                    <td><button type="button" className="k-link k-sub" aria-label={t('dropOf', { what: words.onTooth(f) })} onClick={() => keep(lines.filter((x) => x.id !== f.id))}>{t('drop')}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {problem !== null && <Alert type="error" showIcon title={problem} style={{ margin: '0 16px 12px' }} />}
      <div className="k-examfoot">
        <Examiner {...examiner} />
        <Button type="primary" disabled={!waiting} loading={saving} onClick={() => void save()}>{waiting ? t('examSave', { n: lines.length, teeth }) : t('recordOk')}</Button>
      </div>
    </Sheet>
  )
}
