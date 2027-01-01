/** "Tiền sử" of one patient: what the clinic has written down, the form in use, and every form there has been. */

import { Button } from 'antd'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { fullDate } from '../../shared/desk/format'
import { Sheet, Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { canOpen, useViewRole } from '../../shared/role/viewRole'
import { questionMessages } from '../questions/messages'
import { HealthSheet } from './HealthSheet'
import { usePatientSurvey, type FormTime } from './survey'
import { SurveyLine } from './SurveyLine'
import { surveyMessages } from './surveyMessages'
import { EarlierForm, SurveySheet } from './SurveySheet'
import { useSurvey } from './useSurvey'

export function HealthTab({ personId, patient }: { personId: string; patient: string }) {
  const query = usePatientSurvey(personId)
  /** The earlier form being looked at. */
  const [looking, setLooking] = useState<string | null>(null)
  const survey = query.data
  return (
    <div className="k-stack">
      <HealthSheet personId={personId} asks={false} />
      {survey === undefined ? <Waiting query={query} />
        : looking !== null ? <EarlierForm id={looking} onBack={() => setLooking(null)} />
          : survey.signed === null ? <NoForm personId={personId} patient={patient} state={survey.state} />
            : <SurveySheet personId={personId} patient={patient} />}
      {survey !== undefined && survey.forms.length > 1 && <Times forms={survey.forms} looking={looking} look={setLooking} />}
    </div>
  )
}

function NoForm({ personId, patient, state }: { personId: string; patient: string; state: Parameters<typeof SurveyLine>[0]['visit']['survey'] }) {
  const t = useT(surveyMessages)
  const q = useT(questionMessages)
  const survey = useSurvey()
  const designs = canOpen(useViewRole(), '/questions')
  return (
    <Sheet title={t('form')}>
      <div className="k-pad k-stack" data-testid="no-form">
        <div><h3>{t('none')}</h3><p className="k-sub">{t('noneWhy')}</p></div>
        {state?.state === 'Open' ? <SurveyLine visit={{ personId, patient, survey: state }} /> : (
          <div className="k-row"><Button type="primary" onClick={() => void survey.open({ personId, patient })}>{t('open')}</Button>{designs && <Link className="k-btn" to="/questions">{q('change')}</Link>}</div>
        )}
      </div>
    </Sheet>
  )
}

function Times({ forms, looking, look }: { forms: readonly FormTime[]; looking: string | null; look: (id: string | null) => void }) {
  const t = useT(surveyMessages)
  return (
    <section className="k-sheet" aria-label={t('times')}>
      <header><h2>{t('times')}</h2><span className="k-sub">{t('timesCount', { n: forms.length })}</span></header>
      <ul className="k-times">
        {forms.map((f, i) => (
          <li key={f.id}>
            <b className="k-num">{fullDate(f.date)}</b><span>{f.signer === 'Guardian' ? t('byGuardian', { name: f.signerName ?? '' }) : t('byPatient')}</span>
            {i === 0 ? <span className="k-st k-Completed">{t('inUse')}</span> : <span className="k-sub">{t('earlier')}</span>}
            {f.id !== (looking ?? forms[0]?.id) && <button type="button" className="k-link" aria-label={`${t('look')}: ${fullDate(f.date)}`} onClick={() => look(i === 0 ? null : f.id)}>{t('look')}</button>}
          </li>
        ))}
      </ul>
    </section>
  )
}
