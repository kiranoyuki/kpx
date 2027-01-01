/**
 * The page a new patient is greeted with ("Khai tiền sử"), opened from the
 * clinic's QR code: hello, their details, the clinic's questions a few at a
 * time, then a look back and a signature. Answers are kept at every step, so a
 * phone that was closed carries on where it was. The step is in the address
 * (#3), so the phone's own Back goes one step back and not out of the form.
 *
 * Somebody who has signed one before gets last time's answers to look through,
 * and sees at the end what they changed.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'

import { ApiError, publicApi, type SurveyAnswer, type SurveyAnswers, type SurveyForm, type SurveyQuestion } from '../../api'
import { CLINIC } from '../../clinic'
import { useLang, type Lang } from '../../i18n'
import { EMPTY, isLeft, isNoted, progressOf, saidBefore, saidOf, wordsOf } from './progress'
import { Question } from './Question'
import { SignaturePad } from './SignaturePad'
import './welcome.css'
import { useSay } from './words'

type Shown = { form: SurveyForm } | 'loading' | 'signed' | 'thanks' | 'closed' | 'unreachable'

const day = (iso: string): string => iso.split('-').reverse().join('/')

/** Signed already, no longer open, or out of reach. */
const endingOf = (error: unknown): 'signed' | 'closed' | 'unreachable' =>
  error instanceof ApiError && error.code === 'HEALTH_SURVEY_SIGNED' ? 'signed' : error instanceof ApiError && error.status === 404 ? 'closed' : 'unreachable'

const Tooth = () => (
  <svg className="w-tooth" viewBox="0 0 100 124" aria-hidden="true">
    <path d="M50 18C32 6 9 16 11 46c1 22 11 32 14 54 2 17 12 18 15 2 2-14 4-24 10-24s8 10 10 24c3 16 13 15 15-2 3-22 13-32 14-54C91 16 68 6 50 18Z" /><path d="M33 42Q50 60 67 42" />
  </svg>
)

export function Welcome() {
  const { code = '' } = useParams()
  const say = useSay()
  const { lang } = useLang()
  const [shown, setShown] = useState<Shown>('loading')
  const load = useCallback(() => {
    publicApi.survey(code).then((form) => setShown({ form }), (error: unknown) => setShown(endingOf(error)))
  }, [code])
  // In another language the questions come again; the answers on screen stay (`Form` keeps them).
  useEffect(() => {
    document.title = CLINIC.name
    document.documentElement.lang = lang
    load()
  }, [load, lang])

  if (typeof shown === 'object') return <Form code={code} form={shown.form} onEnd={setShown} />
  if (shown === 'loading') return <End title={say.loading} />
  if (shown === 'thanks') return <End title={say.thanks} lines={[say.thanksLead, say.handBack]} />
  if (shown === 'signed') return <End title={say.signedAlready} lines={[say.thanksLead]} />
  if (shown === 'closed') return <End title={say.closed} lines={[say.closedLead]} />
  return <End title={say.unreachable(CLINIC.phone)}><button type="button" className="w-btn w-go" onClick={() => { setShown('loading'); load() }}>{say.retry}</button></End>
}

const LANGUAGES: ReadonlyArray<[Lang, string]> = [['vi', 'Tiếng Việt'], ['en', 'English']]

/** On the first screen only: once the questions have begun, the words stay put. */
function Languages() {
  const { lang, setLang } = useLang()
  return <div className="w-lang">{LANGUAGES.map(([l, name]) => <button key={l} type="button" lang={l} aria-pressed={lang === l} onClick={() => setLang(l)}>{name}</button>)}</div>
}

function End({ title, lines = [], children }: { title: string; lines?: string[]; children?: ReactNode }) {
  return <main className="w w-end"><Tooth /><h1>{title}</h1>{lines.map((l) => <p key={l}>{l}</p>)}{children}</main>
}

function Form({ code, form, onEnd }: { code: string; form: SurveyForm; onEnd: (ending: Shown) => void }) {
  const say = useSay()
  const { patient, pages, previous } = form
  const before = previous?.answers ?? {}
  const navigate = useNavigate()
  const { hash } = useLocation()
  const [answers, setAnswers] = useState<SurveyAnswers>(form.answers)
  const [missed, setMissed] = useState(false)
  const [problem, setProblem] = useState('')
  const [sending, setSending] = useState(false)
  const [wrong, setWrong] = useState<string | null>(null)
  const [guardian, setGuardian] = useState(false)
  const [signerName, setSignerName] = useState('')
  const [signature, setSignature] = useState('')
  const [cleared, setCleared] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const jumpTo = useRef<string | null>(null)

  /** 0 hello, 1 their details, then the pages, then the signature. */
  const last = pages.length + 2
  const step = Math.min(Math.max(Number.parseInt(hash.slice(1), 10) || 0, 0), last)
  const page = pages[step - 2]
  const { answered, total } = progressOf(pages, answers)

  useEffect(() => {
    const target = jumpTo.current === null ? null : document.getElementById(jumpTo.current)
    jumpTo.current = null
    if (target !== null) return target.scrollIntoView({ block: 'center' })
    window.scrollTo(0, 0)
    if (step > 0) heading.current?.focus({ preventScroll: true })
  }, [step])

  /** Kept on every turn of a page. Signing sends every answer again, so one that could not be kept now is not lost. */
  const keep = () => {
    if (page !== undefined) publicApi.saveSurvey(code, answers).catch((error: unknown) => { if (endingOf(error) !== 'unreachable') onEnd(endingOf(error)) })
  }
  const go = (to: number, question: string | null = null) => {
    keep()
    jumpTo.current = question
    setMissed(question !== null && isLeft(questionOf(question), answers))
    setProblem('')
    void navigate({ hash: to === 0 ? '' : `#${String(to)}` })
    if (question !== null && to === step) document.getElementById(question)?.scrollIntoView({ block: 'center' })
  }
  const questionOf = (id: string) => pages.flatMap((p) => p.questions).find((q) => q.id === id) ?? pages[0]!.questions[0]!
  const stepOf = (id: string) => pages.findIndex((p) => p.questions.some((q) => q.id === id)) + 2
  const change = (id: string, next: SurveyAnswer) => {
    setAnswers((was) => ({ ...was, [id]: next }))
    setProblem('')
  }

  const start = () => {
    // Filled in already: they look through all of it, from their details on.
    if (previous !== null) return go(1)
    const at = pages.findIndex((p) => p.questions.some((q) => isLeft(q, answers)))
    go(answered === 0 ? 1 : at === -1 ? last : at + 2)
  }

  const next = () => {
    const left = page?.questions.filter((q) => isLeft(q, answers)) ?? []
    if (left[0] !== undefined) {
      setMissed(true)
      setProblem(say.stillLeft(left.length))
      document.getElementById(left[0].id)?.scrollIntoView({ block: 'center' })
      return
    }
    go(step + 1)
  }

  const sign = async () => {
    const left = pages.flatMap((p) => p.questions).find((q) => isLeft(q, answers))
    if (left !== undefined) return go(stepOf(left.id), left.id)
    if (guardian && signerName.trim() === '') return setProblem(say.needSignerName)
    if (signature === '') return setProblem(say.needSignature)
    setSending(true)
    try {
      await publicApi.signSurvey(code, { answers, detailsNote: wrong, signer: guardian ? 'Guardian' : 'Patient', signerName: guardian ? signerName : null, signature })
      // The step goes with it: a reload shows the form is signed.
      void navigate({ hash: '' }, { replace: true })
      onEnd('thanks')
    } catch (error) {
      setSending(false)
      const ending = endingOf(error)
      if (ending !== 'unreachable') return onEnd(ending)
      setProblem(error instanceof ApiError ? error.message : say.unreachable(CLINIC.phone))
    }
  }

  if (step === 0) {
    const numbers = (part: string) => progressOf(pages.filter((p) => p.part === part), {}).total
    return (
      <main className="w w-hi">
        <header><b>{CLINIC.name}</b><Languages /></header>
        <div className="w-mid">
          {previous === null ? <div className="w-hello"><Tooth /><h1>{say.hello(patient.fullName)}</h1><p>{say.thanksForComing(CLINIC.name)}</p><p>{say.mostlyTaps}</p></div>
            : <div className="w-hello"><Tooth /><h1>{say.helloAgain(patient.fullName)}</h1><p>{say.filledIn(day(previous.date))}</p>{pages.some((p) => p.questions.some((q) => q.isPrivate)) && <p>{say.privateEmpty}</p>}</div>}
          <ol><li>{say.details}</li>{(['Medical', 'Dental'] as const).filter((part) => numbers(part) > 0).map((part) => <li key={part}>{say[part]} <span>{say.count(numbers(part))}</span></li>)}<li>{say.review}</li></ol>
        </div>
        <div className="w-start"><button type="button" className="w-btn" onClick={start}>{previous !== null ? say.lookThrough : answered === 0 ? say.start : say.resume}</button><p>{previous !== null || answered === 0 ? say.help : say.answered(answered, total)}</p></div>
      </main>
    )
  }

  const all = pages.flatMap((p) => p.questions)
  /** To look at before signing: what the doctor will notice, or, on a form filled in again, what is new. */
  const toCheck: Array<{ q: SurveyQuestion; words: string }> = previous === null
    ? all.filter((q) => isNoted(q, answers)).map((q) => ({ q, words: wordsOf(q, answers[q.id]) }))
    : all.flatMap((q) => {
      const [was, now] = [saidBefore(q, answers[q.id], before), saidOf(q, answers[q.id]) || say.leftEmpty]
      return was !== null ? [{ q, words: `${was} → ${now}` }] : before[q.id] === undefined && isNoted(q, answers) ? [{ q, words: now }] : []
    })
  return (
    <div className="w">
      <header className="w-top">
        <div><b>{CLINIC.name}</b><span>{previous === null ? say.answered(answered, total) : page === undefined ? '' : say.pageOf(step - 1, pages.length)}</span></div>
        <div className="w-bar" aria-hidden="true"><i style={{ width: `${String((previous === null ? answered / total : step / last) * 100)}%` }} /></div>
      </header>
      <main className="w-body">
        {step === 1 && (
          <>
            <h1 ref={heading} tabIndex={-1}>{say.areTheseRight}</h1>
            <dl className="w-facts">
              <div><dt>{say.name}</dt><dd>{patient.fullName}</dd></div>
              <div><dt>{say.born}</dt><dd>{patient.dateOfBirth === null ? say.notKnown : day(patient.dateOfBirth)}</dd></div>
              <div><dt>{say.phone}</dt><dd>{patient.phone}</dd></div>
              <div><dt>{say.doctor}</dt><dd>{patient.doctor ?? say.doctorLater}</dd></div>
            </dl>
            {wrong === null ? <button type="button" className="w-txt" onClick={() => setWrong('')}>{say.somethingWrong}</button> : (
              <><label className="w-lab">{say.whatIsWrong}<textarea className="w-in" rows={2} maxLength={500} autoFocus value={wrong} onChange={(e) => setWrong(e.target.value)} /></label><p className="w-dim">{say.deskWillFix}</p></>
            )}
          </>
        )}
        {page !== undefined && (
          <>
            <p className="w-part">{say[page.part]}</p>
            <h1 ref={heading} tabIndex={-1}>{page.title}</h1>
            <p className="w-dim">{say.range(plainNumber(page.questions[0]?.number), plainNumber(page.questions.at(-1)?.number), progressOf(pages.filter((p) => p.part === page.part), {}).total)}</p>
            <div className="w-qs">{page.questions.map((q) => <Question key={q.id} question={q} answer={answers[q.id] ?? EMPTY} last={saidBefore(q, answers[q.id], before)} missed={missed && isLeft(q, answers)} onChange={(a) => change(q.id, a)} />)}</div>
          </>
        )}
        {step === last && (
          <>
            <h1 ref={heading} tabIndex={-1}>{previous === null ? say.checkFirst : say.changed}</h1>
            {previous === null ? <p className="w-dim">{toCheck.length === 0 ? say.nothingToNote : say.checkLead}</p> : toCheck.length === 0 && <p className="w-dim">{say.nothingChanged}</p>}
            <ul className="w-sum">
              {toCheck.map(({ q, words }) => <li key={q.id}><div><b>{q.short}</b><div className="w-dim">{words}</div></div><button type="button" className="w-txt" aria-label={say.changeOf(q.short)} onClick={() => go(stepOf(q.id), q.id)}>{say.change}</button></li>)}
            </ul>
            <p className="w-oath">{say.oath}</p>
            <div className="w-row"><b id="signer">{say.signer}</b>
              <div className="w-ans" role="radiogroup" aria-labelledby="signer">
                {([false, true] as const).map((g) => <label key={String(g)} className="w-a"><input type="radio" name="signer" checked={guardian === g} onChange={() => { setGuardian(g); setProblem('') }} /><span>{g ? say.Guardian : say.Patient}</span></label>)}
              </div>
            </div>
            {guardian && <label className="w-lab">{say.signerName}<input className="w-in" maxLength={200} autoComplete="name" value={signerName} onChange={(e) => { setSignerName(e.target.value); setProblem('') }} /></label>}
            <div className="w-row"><b>{say.signHere}</b><button type="button" className="w-txt" onClick={() => { setCleared((n) => n + 1); setSignature('') }}>{say.signAgain}</button></div>
            <SignaturePad clearedTimes={cleared} onChange={(png) => { setSignature(png); setProblem('') }} />
            <p className="w-dim">{say.date(day(form.today))}</p>
          </>
        )}
      </main>
      <footer className="w-foot">
        <button type="button" className="w-btn" onClick={() => go(step - 1)}>{say.back}</button>
        <p role="status">{problem}</p>
        {step === last ? <button type="button" className="w-btn w-go" disabled={sending} onClick={() => void sign()}>{say.sign}</button> : <button type="button" className="w-btn w-go" onClick={next}>{step === 1 ? say.right : say.next}</button>}
      </footer>
    </div>
  )
}

const plainNumber = (n = ''): string => n.replace(/[ab]$/, '')
