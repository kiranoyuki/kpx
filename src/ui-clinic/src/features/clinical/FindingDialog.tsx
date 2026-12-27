/**
 * "Ghi tình trạng": from the tooth rather than the condition. One condition at a
 * time, on one tooth or on several. "Sửa" is the same form, filled in with the
 * entry that was wrong; there the tooth can be changed too.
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
import { choiceOf, type Choice } from './conditions'
import { Examiner } from './Examiner'
import { GradePicker } from './GradePicker'
import { recordMessages } from './recordMessages'
import { carried, flip, isCurrent, isTreated, itemsFor, samePlace } from './teeth'
import { ToothRing } from './ToothDrawing'
import { useConditionTypes } from './useConditionTypes'
import { useExaminer } from './useExaminer'
import { useFindingWords } from './useFindingWords'

interface FindingDialogProps {
  personId: string
  teeth: readonly string[]
  options: ClinicalOptions
  doctorUserId?: string | undefined
  /** The entry to correct, and what is needed to say what that touches. */
  edit?: { finding: ChartFinding; chart: PatientChart; nameOf: (p: ChartProcedure) => string; onMoved: (toothCode: string) => void }
  onClose: () => void
}

const EMPTY = { choice: null as Choice | null, surfaces: {} as Readonly<Record<string, string>>, grade: null as number | null, note: '', watch: false }

export function FindingDialog({ personId, teeth: given, options, doctorUserId, edit, onClose }: FindingDialogProps) {
  const t = useT(recordMessages)
  const language = useLanguage()
  const types = useConditionTypes()
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const examiner = useExaminer(doctorUserId)
  const words = useFindingWords()
  const was = edit?.finding
  const [teeth, setTeeth] = useState(given)
  const [entry, setEntry] = useState(was === undefined ? EMPTY : {
    choice: choiceOf(options.conditionTypes, was), surfaces: { [was.toothCode]: was.surfaces ?? '' } as Readonly<Record<string, string>>, grade: was.grade, note: was.note ?? '', watch: was.status === 'Monitoring',
  })
  const [round, setRound] = useState(0)
  const [saving, setSaving] = useState<'close' | 'more' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const { choice, surfaces, grade, note, watch } = entry
  const set = (patch: Partial<typeof EMPTY>) => setEntry((was) => ({ ...was, ...patch }))
  const chosen = options.teeth.filter((x) => teeth.includes(x.code))
  const only = chosen.length === 1 ? chosen[0] : undefined
  const typed = (toothCode: string) => ({
    toothCode, conditionType: choice?.type.value ?? '', surfaces: (choice?.type.bySurface === true && surfaces[toothCode]) || null, decayLevel: choice?.level ?? null, grade, note: note.trim(),
    status: watch ? ('Monitoring' as const) : ('Active' as const),
  })

  // What a correction comes to, before it is saved.
  const now = was === undefined || only === undefined ? undefined : typed(only.code)
  const unchanged = was !== undefined && now !== undefined && samePlace(was, now) && was.decayLevel === now.decayLevel && was.grade === now.grade && (was.note ?? '') === now.note && was.status === now.status
  const clash = edit === undefined || now === undefined ? undefined
    : edit.chart.findings.find((f) => f.id !== edit.finding.id && isCurrent(f) && !isTreated(edit.chart, f) && f.toothCode === now.toothCode && f.conditionType === now.conditionType)
  const touched = edit === undefined || now === undefined || samePlace(edit.finding, now) ? [] : itemsFor(edit.chart, edit.finding).filter((p) => p.status !== 'Declined' && p.status !== 'Completed')
  const blocked = choice === null || saving !== null || unchanged || clash !== undefined

  const moveTo = (code: string) => {
    const from = teeth[0] ?? code
    const tooth = options.teeth.find((x) => x.code === code)
    if (tooth === undefined) return
    setTeeth([code])
    set({ surfaces: { [code]: carried(surfaces[from] ?? '', tooth) } })
  }

  const save = async (then: 'close' | 'more') => {
    if (choice === null) return
    setSaving(then)
    setProblem(null)
    try {
      if (was === undefined) await send(`/patients/${personId}/findings`, { doneBy: examiner.doneBy, findings: teeth.map(typed) })
      else await send(`/findings/${was.id}/corrections`, { doneBy: examiner.doneBy, ...now })
      await queryClient.invalidateQueries()
      void message.success(was === undefined ? t('recorded') : touched.length > 0 ? t('editedCheck') : t('edited'))
      if (edit !== undefined && now !== undefined && now.toothCode !== edit.finding.toothCode) edit.onMoved(now.toothCode)
      if (then === 'close') return onClose()
      setEntry(EMPTY)
      setRound(round + 1)
    } catch (error) {
      setProblem(error instanceof ApiError && error.code !== 'NETWORK_ERROR' ? error.message : errorText(error))
    }
    setSaving(null)
  }

  return (
    <Modal
      open width={640} className="k-dialog" onCancel={onClose} destroyOnHidden
      title={was !== undefined ? t('editTitle', { code: was.toothCode }) : only !== undefined ? t('recordTitle', { code: only.code }) : t('recordMany', { n: teeth.length, codes: teeth.join(', ') })}
      footer={[
        <Button key="close" onClick={onClose}>{t('close')}</Button>,
        was === undefined && <Button key="more" disabled={blocked} loading={saving === 'more'} onClick={() => void save('more')}>{t('saveMore')}</Button>,
        <Button key="ok" type="primary" disabled={blocked} loading={saving === 'close'} onClick={() => void save('close')}>{t('recordOk')}</Button>,
      ]}
    >
      <div className="k-stack k-finding">
        {was !== undefined && <p>{t('editing', { what: words.state(was) })}</p>}
        {was !== undefined && only !== undefined && (
          <label className="k-row"><span className="k-sub">{t('col.tooth')}</span>
            <Select aria-label={t('col.tooth')} showSearch={{ optionFilterProp: 'label' }} value={only.code} onChange={moveTo} style={{ minWidth: 300 }} options={options.teeth.map((x) => ({ value: x.code, label: `${x.code}, ${language === 'vi' ? x.nameVi : x.name}` }))} />
          </label>
        )}
        {was === undefined && only !== undefined && <p className="k-sub">{language === 'vi' ? only.nameVi : only.name}</p>}
        {/* A fresh list each time, with nothing typed and the cursor in it. */}
        <ConditionList key={round} types={options.conditionTypes} chosen={new Set(choice === null ? [] : [choice.key])} onChoose={(c) => set({ choice: c.key === choice?.key ? null : c })} focus />
        {choice?.type.bySurface === true && (
          <div>
            <h4>{t('surfaces')} <span className="k-dim">{t('tickSurfaces')}</span></h4>
            <div className="k-rings">
              {chosen.map((tooth) => {
                const on = surfaces[tooth.code] ?? ''
                return (
                  <figure key={tooth.code}>
                    <ToothRing
                      alone code={tooth.code} types={types} marks={[{ conditionType: choice.type.value, surfaces: on, decayLevel: null, grade: null, layer: watch ? 'Watch' : choice.type.layer }]}
                      onFace={(s) => set({ surfaces: { ...surfaces, [tooth.code]: flip(on, s, tooth) } })}
                    />
                    <figcaption>{tooth.code} <span className="k-dim">{on}</span></figcaption>
                  </figure>
                )
              })}
            </div>
          </div>
        )}
        <GradePicker value={grade} onChange={(g) => set({ grade: g })} />
        <label className="k-field"><span className="k-sub">{t('note')}</span><Input value={note} onChange={(e) => set({ note: e.target.value })} /></label>
        <Checkbox checked={watch} onChange={(e) => set({ watch: e.target.checked })}>{t('watch')}</Checkbox>
        <Examiner {...examiner} />
        {clash !== undefined && <Alert type="warning" showIcon title={t('editClash', { what: words.onTooth(clash) })} />}
        {clash === undefined && touched.map((p) => <Alert key={p.id} type="warning" showIcon title={t('editTouches', { item: edit?.nameOf(p) ?? '' })} />)}
        {problem !== null && <Alert type="error" showIcon title={problem} />}
      </div>
    </Modal>
  )
}
