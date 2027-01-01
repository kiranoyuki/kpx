/** "Khai tiền sử": the form a new patient fills in themselves, on their own phone or on a clinic tablet. */

import { App, Button, QRCode } from 'antd'
import { useQueryClient } from '@tanstack/react-query'

import { send } from '../../shared/desk/api'
import { useAsk } from '../../shared/desk/entry'
import { fullDate } from '../../shared/desk/format'
import { errorText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import { patientSite } from '../../shared/patientSite'
import { surveyMessages } from './surveyMessages'

/** `since`: the day of the form they signed before, which the new one takes the place of. */
export interface SurveyPerson { personId: string; patient: string; since?: string }

export function useSurvey() {
  const t = useT(surveyMessages)
  const ask = useAsk()
  const queryClient = useQueryClient()
  const { message } = App.useApp()

  /** The form's code; the same one all day, until it is signed. */
  const start = (who: SurveyPerson) => send<{ code: string }>(`/patients/${who.personId}/health-survey`)
  const show = (who: SurveyPerson, code: string) => {
    const link = `${patientSite()}/welcome/${code}`
    ask({
      title: t(who.since === undefined ? 'title' : 'againTitle', { patient: who.patient }),
      intro: who.since === undefined ? undefined : t('stillCounts', { date: fullDate(who.since) }),
      fields: [{
        kind: 'node',
        node: (
          <div className="k-qr">
            <QRCode value={link} type="svg" size={208} />
            <div className="k-stack"><p>{t('scan')}</p><p className="k-sub">{t('only')}</p><div><Button href={link} target="_blank" rel="noopener">{t('here')}</Button></div></div>
          </div>
        ),
      }],
    })
  }
  return {
    open: async (who: SurveyPerson) => {
      try {
        const { code } = await start(who)
        await queryClient.invalidateQueries()
        show(who, code)
      } catch (error) {
        void message.error(errorText(error))
      }
    },
    /** Right after registering. Closing it is a no: the card on "Hôm nay" still asks. */
    offer: (who: SurveyPerson) => ask({
      title: t('offerTitle'), intro: t('offer', { patient: who.patient }), fields: [], ok: t('open'),
      submit: () => start(who), then: (made) => show(who, (made as { code: string }).code),
    }),
  }
}
