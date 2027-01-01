/**
 * "Phiếu khai tiền sử": the form the patient signed. Filled in again, it starts
 * with what is different from last time; then what the doctor should notice.
 * Reception does not see the private answers; until there is a real login that
 * hides them on the screen only (`viewRole.ts`).
 */

import { Button } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import { send } from '../../shared/desk/api'
import { useAsk } from '../../shared/desk/entry'
import { fullDate } from '../../shared/desk/format'
import { Sheet, Waiting } from '../../shared/desk/parts'
import { useLanguage } from '../../shared/i18n/language'
import { useT } from '../../shared/i18n/messages'
import { useViewRole } from '../../shared/role/viewRole'
import { usePatientSurvey, useSignedForm, type AnswerLine, type SignedForm, type SurveyPart } from './survey'
import { SurveyLine } from './SurveyLine'
import { surveyMessages } from './surveyMessages'
import { useSurvey } from './useSurvey'

const PARTS: readonly SurveyPart[] = ['Medical', 'Dental']
const useHides = () => { const role = useViewRole(); return (l: { isPrivate: boolean }) => l.isPrivate && role === 'Receptionist' }

/** "Bệnh nhân ký (bản tiếng Anh), 10:24 ngày 27/12/2026". */
function Signed({ form: s }: { form: SignedForm }) {
  const t = useT(surveyMessages)
  return <span className="k-sub">{s.signer === 'Guardian' ? t('byGuardian', { name: s.signerName ?? '' }) : t('byPatient')}{s.signedIn === 'en' && ` (${t('inEnglish')})`}, {t('when', { time: s.signedTime, date: fullDate(s.signedDate) })}</span>
}

/** Nothing until there is a signed form. Once the doctor has gone through it, it stays folded. */
export function SurveySheet({ personId, patient }: { personId: string; patient: string }) {
  const t = useT(surveyMessages)
  const ask = useAsk()
  const survey = useSurvey()
  const role = useViewRole()
  const hides = useHides()
  const [open, setOpen] = useState(false)
  const { state, signed: s } = usePatientSurvey(personId).data ?? {}
  useReloadOnceSigned(s?.id)
  if (s == null) return null

  const shown = open || s.review === null
  const review = () => ask({
    title: t('review'), ok: t('review'), done: t('reviewSaved'), fields: [{ kind: 'who', role: 'Doctor', name: 'doneBy' }],
    submit: (v) => send(`/health-surveys/${s.id}/review`, v),
  })
  const noted = (part: SurveyPart) => {
    const lines = s.lines.filter((l) => l.part === part && l.noted && !hides(l))
    return (
      <section key={part} className="k-survey" aria-label={t(part)}>
        <h3>{t(part)}</h3>
        {lines.length === 0 ? <p className="k-sub">{t('nothing')}</p> : (
          <ul>
            {lines.map((l) => (
              <li key={l.id}><b>{l.short}</b><span>{l.inPerson ? <span className="k-flag">{t('inPerson')}</span> : l.unclear ? <span className="k-dim">{t('unclear')}</span> : l.detail}</span><small className="k-dim">{t('number', { n: l.number })}</small></li>
            ))}
          </ul>
        )}
      </section>
    )
  }
  return (
    <Sheet title={t('form')} extra={<Signed form={s} />}>
      {shown && <Changes form={s} />}
      <div className="k-pad k-stack" data-testid="survey">
        {shown && (
          <>
            {s.detailsNote !== null && <p className="k-notice">{t('wrong', { note: s.detailsNote })}</p>}
            {PARTS.map(noted)}
            {role === 'Receptionist' && <Private lines={s.lines} />}
            {open && <AllAnswers form={s} />}
          </>
        )}
        <div className="k-row">
          {s.review !== null && <span className="k-sub">{t('reviewed', { name: s.review.by, time: s.review.time, date: fullDate(s.review.date) })}</span>}
          <Button onClick={() => setOpen(!open)}>{open ? t('less') : s.review === null ? t('all', { n: s.questions }) : t('see')}</Button>
          {s.review === null && (role === 'Receptionist' ? <span className="k-sub">{t('waiting')}</span> : <Button type="primary" onClick={review}>{t('review')}</Button>)}
          {state?.state !== 'Open' && <Button onClick={() => void survey.open({ personId, patient, since: s.signedDate })}>{t('again')}</Button>}
        </div>
        {state?.state === 'Open' && <SurveyLine visit={{ personId, patient, survey: state }} since={s.signedDate} />}
      </div>
    </Sheet>
  )
}

/** The patient signs on a phone: everything else on the page, the red allergy first, has to be read again. */
function useReloadOnceSigned(id: string | undefined): void {
  const queryClient = useQueryClient()
  const was = useRef(id)
  useEffect(() => {
    if (was.current !== undefined && id !== undefined && was.current !== id) void queryClient.invalidateQueries()
    was.current = id
  }, [id, queryClient])
}

/** What the patient answered differently this time. */
function Changes({ form }: { form: SignedForm }) {
  const t = useT(surveyMessages)
  const hides = useHides()
  if (form.before === null) return null
  const changes = form.before.changes.filter((c) => !hides(c))
  const date = fullDate(form.before.date)
  const title = changes.length === 0 ? t('noChanges', { date }) : t('changes', { date, n: changes.length })
  return (
    <section className="k-changes" aria-label={title}>
      <h3>{title}</h3>
      {changes.length === 0 ? <p className="k-sub">{t('nothingChanged')}</p> : (
        <ul>{changes.map((c) => <li key={c.part + c.number}><b>{c.short}</b><span>{c.was === null ? <span className="k-dim">{t('newQuestion')}</span> : <s>{c.was === '' ? t('empty') : c.was}</s>} → {c.now === '' ? t('empty') : c.now}</span></li>)}</ul>
      )}
    </section>
  )
}

/** Which questions reception does not see the answers to. */
function Private({ lines }: { lines: readonly AnswerLine[] }) {
  const t = useT(surveyMessages)
  const language = useLanguage()
  const numbers = lines.filter((l) => l.isPrivate).map((l) => (l.part === 'Dental' ? t('dentalNumber', { n: l.number }) : l.number))
  if (numbers.length === 0) return null
  return <p className="k-sub">{t(numbers.length === 1 ? 'privateOne' : 'private', { numbers: new Intl.ListFormat(language === 'vi' ? 'vi' : 'en-GB').format(numbers) })}</p>
}

/** Every answer, as the patient gave it, and the signature. */
function AllAnswers({ form: s }: { form: SignedForm }) {
  const t = useT(surveyMessages)
  const hides = useHides()
  const said = (l: AnswerLine) => (hides(l) ? <span className="k-dim">{t('privateCell')}</span> : l.said !== '' ? l.said : <span className="k-dim">{t('empty')}</span>)
  return (
    <>
      {PARTS.map((part) => [part, s.lines.filter((l) => l.part === part)] as const).filter(([, lines]) => lines.length > 0).map(([part, lines]) => (
        <table key={part} className="k-survey-all">
          <caption>{t('allOf', { part: t(`part.${part}`) })}</caption>
          <tbody>{lines.map((l) => <tr key={l.id}><td className="k-num">{l.number}</td><td>{l.question}</td><td>{said(l)}</td></tr>)}</tbody>
        </table>
      ))}
      <div><div className="k-sub">{t('signature')}</div><img className="k-signature" src={s.signature} alt={t('signature')} /></div>
    </>
  )
}

/** A form that a newer one has taken the place of. */
export function EarlierForm({ id, onBack }: { id: string; onBack: () => void }) {
  const t = useT(surveyMessages)
  const query = useSignedForm(id)
  const back = <div><Button onClick={onBack}>{t('back')}</Button></div>
  if (query.data === undefined) return <Sheet title={t('form')} pad><Waiting query={query} />{back}</Sheet>
  return (
    <Sheet title={t('formOf', { date: fullDate(query.data.signedDate) })} extra={<Signed form={query.data} />}>
      <div className="k-pad k-stack"><p className="k-notice">{t('lookOnly')}</p><AllAnswers form={query.data} />{back}</div>
    </Sheet>
  )
}
