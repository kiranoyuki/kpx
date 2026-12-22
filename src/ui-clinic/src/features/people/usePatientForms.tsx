/** Patient records: register, medical history, and what was found on a tooth. */

import { useNavigate } from 'react-router-dom'

import { read, send } from '../../shared/desk/api'
import { text, useAsk } from '../../shared/desk/entry'
import { useNow } from '../../shared/desk/useNow'
import { deskMessages } from '../../shared/desk/messages'
import { useT } from '../../shared/i18n/messages'
import type { ChartFinding, ClinicalOptions } from '../clinical/api'
import { clinicalMessages } from '../clinical/messages'
import { patientMessages } from './deskMessages'

export interface PatientPageData {
  id: string
  fullName: string
  phone: string
  allergies: string | null
  medications: string | null
  conditions: string | null
}

export function usePatientForms() {
  const t = useT(patientMessages)
  const d = useT(deskMessages)
  const c = useT(clinicalMessages)
  const ask = useAsk()
  const now = useNow()
  const navigate = useNavigate()

  const tooth = async (personId: string, code: string, found: readonly ChartFinding[]) => {
    const { conditionTypes } = await read<ClinicalOptions>('/clinical-options')
    ask({
      title: t('tooth', { code }), ok: d('save'), done: t('toothSaved'),
      ...(found.length === 0 ? {} : {
        intro: found.map((f) => (
          <div key={f.id} className="k-row">
            {t('now', { what: [c.value('condition', f.conditionType), f.surfaces, f.note].filter(Boolean).join(', ') })}
            <button type="button" className="k-link k-sub" onClick={() => void now(() => send(`/findings/${f.id}/entered-in-error`), t('removed'))}>{t('wrong')}</button>
          </div>
        )),
      }),
      fields: (v) => [
        { kind: 'select', name: 'conditionType', label: t('condition'), options: conditionTypes.map((x) => ({ value: x.value, label: c.value('condition', x.value) })) },
        conditionTypes.find((x) => x.value === v['conditionType'])?.wholeTooth === false && { kind: 'text', name: 'surfaces', label: t('surfaces'), optional: true },
        { kind: 'text', name: 'note', label: d('dialog.note'), optional: true },
        { kind: 'check', name: 'watch', label: t('watch') },
        { kind: 'who', role: 'Doctor', name: 'doneBy', label: t('examinedBy') },
      ],
      submit: ({ watch, doneBy, ...v }) => send(`/patients/${personId}/findings`, { doneBy, findings: [{ ...v, toothCode: code, status: watch === true ? 'Monitoring' : 'Active' }] }),
    })
  }

  return {
    tooth,
    register: () => {
      let id: string | undefined
      ask({
        title: t('register'), ok: t('save'), done: t('saved'),
        fields: [
          { kind: 'text', name: 'fullName', label: t('name') }, { kind: 'text', name: 'phone', label: t('phone'), half: true }, { kind: 'date', name: 'dateOfBirth', label: t('dob'), half: true, optional: true },
          { kind: 'text', name: 'allergies', label: t('allergy'), optional: true }, { kind: 'who', role: 'Receptionist', name: 'doneBy' },
        ],
        submit: async ({ allergies, ...v }) => {
          id ??= (await send<{ id: string }>('/patients', v)).id
          if (text(allergies) !== undefined) await send(`/patients/${id}/health`, { allergies, doneBy: v['doneBy'] })
          return id
        },
        then: (made) => void navigate(`/patients/${String(made)}`),
      })
    },
    health: (p: PatientPageData) => ask({
      title: t('healthTitle'), ok: d('save'), done: t('toothSaved'),
      fields: [
        { kind: 'text', name: 'allergies', label: t('allergy'), value: p.allergies, optional: true }, { kind: 'text', name: 'medications', label: t('medication'), value: p.medications, optional: true },
        { kind: 'text', name: 'conditions', label: t('conditions'), value: p.conditions, optional: true }, { kind: 'who', role: 'Doctor', name: 'doneBy', label: t('takenBy') },
      ],
      submit: (v) => send(`/patients/${p.id}/health`, v),
    }),
  }
}
