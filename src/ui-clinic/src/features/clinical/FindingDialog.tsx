/** "Ghi tình trạng": from the tooth rather than the condition. One condition at a time, on one tooth or on several. */

import { Alert, App, Button, Checkbox, Input, Modal } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { ApiError } from '../../shared/api/client'
import { send } from '../../shared/desk/api'
import { errorText } from '../../shared/forms/fieldErrors'
import { useLanguage } from '../../shared/i18n/language'
import { useT } from '../../shared/i18n/messages'
import type { ClinicalOptions } from './api'
import { ConditionList } from './ConditionList'
import type { Choice } from './conditions'
import { Examiner } from './Examiner'
import { GradePicker } from './GradePicker'
import { recordMessages } from './recordMessages'
import { flip } from './teeth'
import { ToothRing } from './ToothDrawing'
import { useConditionTypes } from './useConditionTypes'
import { useExaminer } from './useExaminer'

interface FindingDialogProps { personId: string; teeth: readonly string[]; options: ClinicalOptions; doctorUserId?: string | undefined; onClose: () => void }

const EMPTY = { choice: null as Choice | null, surfaces: {} as Readonly<Record<string, string>>, grade: null as number | null, note: '', watch: false }

export function FindingDialog({ personId, teeth, options, doctorUserId, onClose }: FindingDialogProps) {
  const t = useT(recordMessages)
  const language = useLanguage()
  const types = useConditionTypes()
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const examiner = useExaminer(doctorUserId)
  const [entry, setEntry] = useState(EMPTY)
  const [round, setRound] = useState(0)
  const [saving, setSaving] = useState<'close' | 'more' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const { choice, surfaces, grade, note, watch } = entry
  const set = (patch: Partial<typeof EMPTY>) => setEntry((was) => ({ ...was, ...patch }))
  const chosen = options.teeth.filter((x) => teeth.includes(x.code))
  const only = chosen.length === 1 ? chosen[0] : undefined

  const save = async (then: 'close' | 'more') => {
    if (choice === null) return
    setSaving(then)
    setProblem(null)
    try {
      await send(`/patients/${personId}/findings`, {
        doneBy: examiner.doneBy,
        findings: teeth.map((toothCode) => ({
          toothCode, conditionType: choice.type.value, surfaces: (choice.type.bySurface && surfaces[toothCode]) || null, decayLevel: choice.level, grade, note, status: watch ? 'Monitoring' : 'Active',
        })),
      })
      await queryClient.invalidateQueries()
      void message.success(t('recorded'))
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
      title={only !== undefined ? t('recordTitle', { code: only.code }) : t('recordMany', { n: teeth.length, codes: teeth.join(', ') })}
      footer={[
        <Button key="close" onClick={onClose}>{t('close')}</Button>,
        <Button key="more" disabled={choice === null || saving !== null} loading={saving === 'more'} onClick={() => void save('more')}>{t('saveMore')}</Button>,
        <Button key="ok" type="primary" disabled={choice === null || saving !== null} loading={saving === 'close'} onClick={() => void save('close')}>{t('recordOk')}</Button>,
      ]}
    >
      <div className="k-stack k-finding">
        {only !== undefined && <p className="k-sub">{language === 'vi' ? only.nameVi : only.name}</p>}
        {/* A fresh list each time, with nothing typed and the cursor in it. */}
        <ConditionList key={round} types={options.conditionTypes} chosen={choice?.key ?? null} onChoose={(c) => set({ choice: c.key === choice?.key ? null : c })} focus />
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
        {problem !== null && <Alert type="error" showIcon title={problem} />}
      </div>
    </Modal>
  )
}
