import { Button } from 'antd'
import { Link } from 'react-router-dom'

import type { VisitCard } from '../../shared/desk/api'
import { useT } from '../../shared/i18n/messages'
import { surveyMessages } from './surveyMessages'
import { useSurvey } from './useSurvey'

/** The line on the card. It never holds up "Lên ghế". */
export function SurveyLine({ visit: v, since }: { visit: Pick<VisitCard, 'personId' | 'patient' | 'survey'>; since?: string }) {
  const t = useT(surveyMessages)
  const survey = useSurvey()
  const s = v.survey
  if (s === null) return null
  if (s.state === 'Signed') return <><div className="k-sub">{t('Signed', { time: s.time })}. <Link to={`/patients/${v.personId}`}>{t('see')}</Link></div>{s.note !== null && <div className="k-notice">{t('wrong', { note: s.note })}</div>}</>
  return (
    <div className="k-row">
      {s.state === 'Missing' ? <span className="k-flag">{t('Missing')}</span> : <span className="k-sub k-num">{s.again === true ? t('OpenAgain') : t('Open', { answered: s.answered, total: s.total })}</span>}
      <Button size="small" onClick={() => void survey.open({ personId: v.personId, patient: v.patient, ...(since === undefined ? {} : { since }) })}>{t(s.state === 'Missing' ? 'open' : 'reopen')}</Button>
    </div>
  )
}
