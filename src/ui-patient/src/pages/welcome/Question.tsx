import type { SurveyAnswer, SurveyQuestion } from '../../api'
import { useSay } from './words'

/** One question: its answers as buttons, and under "Có" what there is to tick and describe. */
/** `last`: what they said last time, when it is something else. */
export function Question({ question: q, answer: a, last, missed, onChange }: { question: SurveyQuestion; answer: SurveyAnswer; last: string | null; missed: boolean; onChange: (next: SurveyAnswer) => void }) {
  const say = useSay()
  const title = `q-${q.id}`
  const written = q.choices.length === 0
  const open = q.opensOn !== null && a.choice === q.opensOn && (q.options.length > 0 || q.detail !== null)
  const hint = q.isPrivate ? say.onlyTheDoctor : q.hint
  const tick = (value: string, on: boolean) => onChange({ ...a, options: q.options.map((o) => o.value).filter((v) => (v === value ? on : a.options.includes(v))) })
  return (
    <div className={`w-q${written || q.choices.length > 3 ? ' w-wide' : ''}`} id={q.id}>
      <span className="w-n">{q.number}</span>
      <h3 id={title}>{q.text}{hint !== null && <small>{hint}</small>}{last !== null && <small className="w-was">{say.lastTime(last)}</small>}</h3>
      {written ? (
        <textarea className="w-in" rows={3} maxLength={500} aria-labelledby={title} placeholder={say.mayBeEmpty} value={a.detail} onChange={(e) => onChange({ ...a, detail: e.target.value })} />
      ) : (
        <div className="w-ans" role="radiogroup" aria-labelledby={title}>
          {q.choices.map((c) => (
            <label key={c.value} className="w-a"><input type="radio" name={q.id} checked={a.choice === c.value} onChange={() => onChange({ ...a, choice: c.value })} /><span>{c.label}</span></label>
          ))}
        </div>
      )}
      {open && (
        <div className="w-more">
          {q.options.length > 0 && (
            <div className="w-ticks" role="group" aria-label={say.pickAll}>
              {q.options.map((o) => (
                <label key={o.value} className="w-a"><input type="checkbox" checked={a.options.includes(o.value)} onChange={(e) => tick(o.value, e.target.checked)} /><span>{o.label}</span></label>
              ))}
            </div>
          )}
          {q.detail !== null && <label className="w-lab">{q.detail}<textarea className="w-in" rows={2} maxLength={500} value={a.detail} onChange={(e) => onChange({ ...a, detail: e.target.value })} /></label>}
        </div>
      )}
      {missed && <p className="w-miss">{say.notAnswered}</p>}
    </div>
  )
}
