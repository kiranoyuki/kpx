/**
 * "Khám răng": one pass over the mouth. Choose a condition, press every tooth
 * that has it, and save the whole exam once. What is not saved yet is kept
 * while another page is looked at.
 */

import { Alert, App, Button, Checkbox, Input, Select } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { ApiError } from '../../shared/api/client'
import { send } from '../../shared/desk/api'
import { Empty, Sheet } from '../../shared/desk/parts'
import { errorText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import type { ChartFinding, ClinicalOptions, PatientChart } from './api'
import { ByCondition, ByTabs } from './ByCondition'
import { ConditionList } from './ConditionList'
import type { Choice } from './conditions'
import { press, unsaved, withExam } from './exam'
import { Examiner } from './Examiner'
import { GradePicker } from './GradePicker'
import { Odontogram } from './Odontogram'
import { recordMessages } from './recordMessages'
import { byPlace, isCurrent, isMilk } from './teeth'
import { Badge } from './ToothDrawing'
import { useExaminer } from './useExaminer'
import { useFindingWords } from './useFindingWords'

export function ExamSheet({ personId, chart, options, doctorUserId, onClose }: { personId: string; chart: PatientChart; options: ClinicalOptions; doctorUserId?: string | undefined; onClose: () => void }) {
  const t = useT(recordMessages)
  const words = useFindingWords()
  const { message, modal } = App.useApp()
  const queryClient = useQueryClient()
  const examiner = useExaminer(doctorUserId)
  const [lines, setLines] = useState<readonly ChartFinding[]>(() => unsaved.get(personId) ?? [])
  const [choice, setChoice] = useState<Choice | null>(null)
  const [grade, setGrade] = useState<number | null>(null)
  const [by, setBy] = useState<'tooth' | 'condition'>('tooth')
  const [milkOn, setMilkOn] = useState(false)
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

  const pressed = (toothCode: string, surface: string | null) => {
    const tooth = options.teeth.find((x) => x.code === toothCode)
    if (tooth === undefined) return
    if (choice === null) return void message.info(t('chooseFirst'))
    if (choice.type.bySurface && surface === null && choice.level === null) return void message.info(t('pressSurface'))
    keep(press(lines, choice, tooth, surface, grade))
  }
  const change = (line: ChartFinding, patch: Partial<ChartFinding>) => keep(lines.map((f) => (f.id === line.id ? { ...f, ...patch } : f)))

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
      const line = error instanceof ApiError ? lines[Number(/^findings\.(\d+)/.exec(error.field ?? '')?.[1] ?? -1)] : undefined
      const why = error instanceof ApiError && error.code !== 'NETWORK_ERROR' ? error.message : errorText(error)
      setProblem(line === undefined ? why : `${t('tooth', { code: line.toothCode })}, ${line.conditionName}: ${why}`)
      setSaving(false)
    }
  }

  const sorted = [...lines].sort(byPlace)
  const teeth = new Set(lines.map((f) => f.toothCode)).size
  const milkNeeded = [...lines, ...chart.findings.filter(isCurrent)].some((f) => isMilk(f.toothCode))
  return (
    <Sheet
      title={t('exam')}
      extra={<div className="k-row">{!milkNeeded && <button type="button" className="k-link k-sub" onClick={() => setMilkOn(!milkOn)}>{milkOn ? t('hideMilk') : t('showMilk')}</button>}<Button onClick={leave}>{t('close')}</Button></div>}
    >
      <div className="k-exam">
        <ConditionList types={options.conditionTypes} chosen={choice?.key ?? null} onChoose={(c) => { setChoice(c.key === choice?.key ? null : c); setGrade(null) }} focus />
        <div>
          <div className="k-armed" aria-live="polite">
            {choice === null ? <p className="k-sub">{t('examHow')}</p> : (
              <>
                <div className="k-row"><Badge type={choice.type}>{choice.badge}</Badge><b>{choice.name}</b><span className="k-sub">{choice.type.bySurface ? t('pressSurfaces') : t('pressTeeth')}</span></div>
                <GradePicker value={grade} onChange={setGrade} />
              </>
            )}
          </div>
          <Odontogram
            chart={withExam(chart, lines, options.teeth)} selected={undefined} milk={milkOn || milkNeeded}
            onPick={(code) => pressed(code, null)} onFace={choice?.type.bySurface === true ? pressed : undefined}
          />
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
