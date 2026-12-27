/**
 * "Sửa": a condition that was written down wrong, its tooth included. What is
 * found anew is recorded in the exam (`ExamSheet.tsx`).
 */

import { Alert, App, Button, Checkbox, Input, Modal, Select } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { ApiError } from '../../shared/api/client'
import { send } from '../../shared/desk/api'
import { errorText } from '../../shared/forms/fieldErrors'
import { useLanguage } from '../../shared/i18n/language'
import { useT } from '../../shared/i18n/messages'
import type { ChartFinding, ChartProcedure, ClinicalOptions, PatientChart } from './api'
import { ConditionList } from './ConditionList'
import { choiceOf } from './conditions'
import { Examiner } from './Examiner'
import { GradePicker } from './GradePicker'
import { recordMessages } from './recordMessages'
import { carried, flip, isCurrent, isTreated, itemsFor, samePlace } from './teeth'
import { ToothRing } from './ToothDrawing'
import { useConditionTypes } from './useConditionTypes'
import { useExaminer } from './useExaminer'
import { useFindingWords } from './useFindingWords'

interface FindingDialogProps {
  /** The entry to correct; the rest is what it takes to say what that touches. */
  finding: ChartFinding
  chart: PatientChart
  nameOf: (p: ChartProcedure) => string
  options: ClinicalOptions
  doctorUserId?: string | undefined
  onMoved: (toothCode: string) => void
  onClose: () => void
}

export function FindingDialog({ finding: was, chart, nameOf, options, doctorUserId, onMoved, onClose }: FindingDialogProps) {
  const t = useT(recordMessages)
  const language = useLanguage()
  const types = useConditionTypes()
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const examiner = useExaminer(doctorUserId)
  const words = useFindingWords()
  const [code, setCode] = useState(was.toothCode)
  const [entry, setEntry] = useState({ choice: choiceOf(options.conditionTypes, was), surfaces: was.surfaces ?? '', grade: was.grade, note: was.note ?? '', watch: was.status === 'Monitoring' })
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const { choice, surfaces, grade, note, watch } = entry
  const set = (patch: Partial<typeof entry>) => setEntry((before) => ({ ...before, ...patch }))
  const tooth = options.teeth.find((x) => x.code === code)

  // What it comes to, before it is saved.
  const now = {
    toothCode: code, conditionType: choice?.type.value ?? '', surfaces: (choice?.type.bySurface === true && surfaces) || null, decayLevel: choice?.level ?? null, grade, note: note.trim(),
    status: watch ? ('Monitoring' as const) : ('Active' as const),
  }
  const same = samePlace(was, now)
  const unchanged = same && was.decayLevel === now.decayLevel && was.grade === now.grade && (was.note ?? '') === now.note && was.status === now.status
  const clash = chart.findings.find((f) => f.id !== was.id && isCurrent(f) && !isTreated(chart, f) && f.toothCode === now.toothCode && f.conditionType === now.conditionType)
  const touched = same ? [] : itemsFor(chart, was).filter((p) => p.status !== 'Declined' && p.status !== 'Completed')

  const moveTo = (to: string) => {
    const next = options.teeth.find((x) => x.code === to)
    if (next === undefined) return
    setCode(to)
    set({ surfaces: carried(surfaces, next) })
  }

  const save = async () => {
    setSaving(true)
    setProblem(null)
    try {
      await send(`/findings/${was.id}/corrections`, { doneBy: examiner.doneBy, ...now })
      await queryClient.invalidateQueries()
      void message.success(touched.length > 0 ? t('editedCheck') : t('edited'))
      if (code !== was.toothCode) onMoved(code)
      return onClose()
    } catch (error) {
      setProblem(error instanceof ApiError && error.code !== 'NETWORK_ERROR' ? error.message : errorText(error))
    }
    setSaving(false)
  }

  return (
    <Modal
      open width={640} className="k-dialog" onCancel={onClose} destroyOnHidden
      title={t('editTitle', { code: was.toothCode })}
      footer={[
        <Button key="close" onClick={onClose}>{t('close')}</Button>,
        <Button key="ok" type="primary" disabled={choice === null || unchanged || clash !== undefined} loading={saving} onClick={() => void save()}>{t('recordOk')}</Button>,
      ]}
    >
      <div className="k-stack k-finding">
        <p>{t('editing', { what: words.state(was) })}</p>
        <label className="k-row"><span className="k-sub">{t('col.tooth')}</span>
          <Select aria-label={t('col.tooth')} showSearch={{ optionFilterProp: 'label' }} value={code} onChange={moveTo} style={{ minWidth: 300 }} options={options.teeth.map((x) => ({ value: x.code, label: `${x.code}, ${language === 'vi' ? x.nameVi : x.name}` }))} />
        </label>
        <ConditionList types={options.conditionTypes} chosen={new Set(choice === null ? [] : [choice.key])} onChoose={(c) => set({ choice: c.key === choice?.key ? null : c })} focus />
        {choice?.type.bySurface === true && tooth !== undefined && (
          <div>
            <h4>{t('surfaces')} <span className="k-dim">{t('tickSurfaces')}</span></h4>
            <div className="k-rings">
              <figure>
                <ToothRing
                  alone code={code} types={types} marks={[{ conditionType: choice.type.value, surfaces, decayLevel: null, grade: null, layer: watch ? 'Watch' : choice.type.layer }]}
                  onFace={(s) => set({ surfaces: flip(surfaces, s, tooth) })}
                />
                <figcaption>{code} <span className="k-dim">{surfaces}</span></figcaption>
              </figure>
            </div>
          </div>
        )}
        <GradePicker value={grade} onChange={(g) => set({ grade: g })} />
        <label className="k-field"><span className="k-sub">{t('note')}</span><Input value={note} onChange={(e) => set({ note: e.target.value })} /></label>
        <Checkbox checked={watch} onChange={(e) => set({ watch: e.target.checked })}>{t('watch')}</Checkbox>
        <Examiner {...examiner} />
        {clash !== undefined && <Alert type="warning" showIcon title={t('editClash', { what: words.onTooth(clash) })} />}
        {clash === undefined && touched.map((p) => <Alert key={p.id} type="warning" showIcon title={t('editTouches', { item: nameOf(p) })} />)}
        {problem !== null && <Alert type="error" showIcon title={problem} />}
      </div>
    </Modal>
  )
}
