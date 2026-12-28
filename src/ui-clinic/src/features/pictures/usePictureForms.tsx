/** Correcting what is said of a picture, and marking one as a mistake. */

import { send, useClinic } from '../../shared/desk/api'
import { list, text, useAsk } from '../../shared/desk/entry'
import { useT } from '../../shared/i18n/messages'
import type { ClinicalOptions } from '../clinical/api'
import { PICTURE_STAGES, PICTURE_TYPES, type Picture } from './api'
import { pictureMessages } from './messages'

export function usePictureForms() {
  const t = useT(pictureMessages)
  const ask = useAsk()
  const teeth = useClinic<ClinicalOptions>('/clinical-options').data?.teeth ?? []
  return {
    /** The corrected one has another id. */
    correct: (p: Picture, onDone: (id: string) => void) => ask({
      title: t('editTitle'), done: t('edited'), intro: t('editIntro'),
      fields: [
        { kind: 'area', name: 'notes', label: t('note'), value: p.notes, optional: true },
        { kind: 'select', name: 'type', label: t('type'), value: p.type, half: true, options: PICTURE_TYPES.map((x) => ({ value: x, label: t.value('type', x) })) },
        { kind: 'date', name: 'takenAt', label: t('takenAt'), value: p.takenAt, half: true },
        { kind: 'select', name: 'stage', label: t('stage'), value: p.stage, half: true, optional: true, blank: t('stage.none'), options: PICTURE_STAGES.map((x) => ({ value: x, label: t.value('stage', x) })) },
        { kind: 'many', name: 'teeth', label: t('tooth'), value: p.teeth.join(), half: true, optional: true, blank: t('whole'), options: teeth.map((x) => ({ value: x.code, label: x.code })) },
        { kind: 'who', role: 'Assistant', name: 'doneBy' },
      ],
      submit: (v) => send<{ id: string }>(`/pictures/${p.id}/corrections`, { ...v, stage: text(v.stage), teeth: list(v.teeth) }),
      then: (answer) => onDone((answer as { id: string }).id),
    }),

    mistake: (p: Picture, onDone: () => void) => ask({
      title: t('wrongTitle'), ok: t('wrongTitle'), danger: true, done: t('marked'), intro: t('wrongIntro'),
      fields: [{ kind: 'area', name: 'reason', label: t('wrongWhat') }, { kind: 'who', role: 'Assistant', name: 'doneBy' }],
      submit: (v) => send(`/pictures/${p.id}/entered-in-error`, v),
      then: onDone,
    }),
  }
}
