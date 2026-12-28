/** Patient records: registering, and the medical history. Teeth are in `clinical/useRecordForms.tsx`. */

import { useNavigate } from 'react-router-dom'

import { send } from '../../shared/desk/api'
import { text, useAsk } from '../../shared/desk/entry'
import { deskMessages } from '../../shared/desk/messages'
import { useT } from '../../shared/i18n/messages'
import { patientMessages } from './deskMessages'
import { useSurvey, type SurveyPerson } from './useSurvey'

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
  const ask = useAsk()
  const navigate = useNavigate()
  const survey = useSurvey()

  return {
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
          return { personId: id, patient: String(v['fullName']) }
        },
        then: (made) => {
          const person = made as SurveyPerson
          void navigate(`/patients/${person.personId}`)
          survey.offer(person)
        },
      })
    },
    health: (p: PatientPageData) => ask({
      title: t('healthTitle'), ok: d('save'), done: t('historySaved'),
      fields: [
        { kind: 'text', name: 'allergies', label: t('allergy'), value: p.allergies, optional: true }, { kind: 'text', name: 'medications', label: t('medication'), value: p.medications, optional: true },
        { kind: 'text', name: 'conditions', label: t('conditions'), value: p.conditions, optional: true }, { kind: 'who', role: 'Doctor', name: 'doneBy', label: t('takenBy') },
      ],
      submit: (v) => send(`/patients/${p.id}/health`, v),
    }),
  }
}
