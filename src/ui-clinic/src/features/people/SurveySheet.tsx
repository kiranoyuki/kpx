/**
 * "Phiếu khai tiền sử": the form the patient signed, what the doctor should
 * notice first. Reception does not see the answers to 8, 16 and 17; until there
 * is a real login that hides them on the screen only (`viewRole.ts`).
 */

import { Button } from 'antd'
import { useState } from 'react'

import { send } from '../../shared/desk/api'
import { useAsk } from '../../shared/desk/entry'
import { fullDate } from '../../shared/desk/format'
import { Sheet } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { useViewRole } from '../../shared/role/viewRole'
import { usePatientSurvey, type AnswerLine, type SurveyPart } from './survey'
import { surveyMessages } from './surveyMessages'

const PARTS: readonly SurveyPart[] = ['Medical', 'Dental']

/** Nothing until there is a signed form. Once the doctor has gone through it, it stays folded. */
export function SurveySheet({ personId }: { personId: string }) {
  const t = useT(surveyMessages)
  const ask = useAsk()
  const role = useViewRole()
  const [open, setOpen] = useState(false)
  const s = usePatientSurvey(personId).data?.signed
  if (s == null) return null

  const hidden = (l: AnswerLine) => l.isPrivate && role === 'Receptionist'
  const shown = open || s.review === null
  const review = () => ask({
    title: t('review'), ok: t('review'), done: t('reviewSaved'), fields: [{ kind: 'who', role: 'Doctor', name: 'doneBy' }],
    submit: (v) => send(`/health-surveys/${s.id}/review`, v),
  })
  const noted = (part: SurveyPart) => {
    const lines = s.lines.filter((l) => l.part === part && l.noted && !hidden(l))
    return (
      <section key={part} className="k-survey" aria-label={t(part)}>
        <h3>{t(part)}</h3>
        {lines.length === 0 ? <p className="k-sub">{t('nothing')}</p> : (
          <ul>
            {lines.map((l) => (
              <li key={l.number}><b>{l.short}</b><span>{l.inPerson ? <span className="k-flag">{t('inPerson')}</span> : l.unclear ? <span className="k-dim">{t('unclear')}</span> : l.detail}</span><small className="k-dim">{t('number', { n: l.number })}</small></li>
            ))}
          </ul>
        )}
      </section>
    )
  }
  return (
    <Sheet title={t('form')} extra={<span className="k-sub">{s.signer === 'Guardian' ? t('byGuardian', { name: s.signerName ?? '' }) : t('byPatient')}{s.signedIn === 'en' && ` (${t('inEnglish')})`}, {t('when', { time: s.signedTime, date: fullDate(s.signedDate) })}</span>}>
      <div className="k-pad k-stack" data-testid="survey">
        {shown && (
          <>
            {s.detailsNote !== null && <p className="k-notice">{t('wrong', { note: s.detailsNote })}</p>}
            {PARTS.map(noted)}
            {role === 'Receptionist' && <p className="k-sub">{t('private')}</p>}
            {open && (
              <>
                {PARTS.map((part) => (
                  <table key={part} className="k-survey-all">
                    <caption>{t('allOf', { part: t(`part.${part}`) })}</caption>
                    <tbody>{s.lines.filter((l) => l.part === part).map((l) => <tr key={l.number}><td className="k-num">{l.number}</td><td>{l.question}</td><td>{hidden(l) ? <span className="k-dim">{t('privateCell')}</span> : l.said !== '' ? l.said : <span className="k-dim">{t('empty')}</span>}</td></tr>)}</tbody>
                  </table>
                ))}
                <div><div className="k-sub">{t('signature')}</div><img className="k-signature" src={s.signature} alt={t('signature')} /></div>
              </>
            )}
          </>
        )}
        <div className="k-row">
          {s.review !== null && <span className="k-sub">{t('reviewed', { name: s.review.by, time: s.review.time, date: fullDate(s.review.date) })}</span>}
          <Button onClick={() => setOpen(!open)}>{t(open ? 'less' : s.review === null ? 'all' : 'see')}</Button>
          {s.review === null && (role === 'Receptionist' ? <span className="k-sub">{t('waiting')}</span> : <Button type="primary" onClick={review}>{t('review')}</Button>)}
        </div>
      </div>
    </Sheet>
  )
}
