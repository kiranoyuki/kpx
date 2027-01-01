/**
 * The form as a patient sees it (`ui-patient`, `pages/welcome`), to look at while
 * the questions are being written. What is pressed here goes nowhere. It speaks
 * Vietnamese whatever language the staff work in, as the form does.
 */

import { useRef, useState } from 'react'

import { numbersOf, type OpenQuestion, type PagePart } from './questions'

interface Said { choice: string | null; ticked: string[]; detail: string }
const NOTHING: Said = { choice: null, ticked: [], detail: '' }

export function PhoneQuestion({ question: q, number }: { question: OpenQuestion; number: string }) {
  const [said, setSaid] = useState(NOTHING)
  return <Asked question={q} number={number} said={said} onSay={setSaid} />
}

function Asked({ question: q, number, said, onSay }: { question: OpenQuestion; number: string; said: Said; onSay: (next: Said) => void }) {
  const hint = q.isPrivate ? 'Chỉ bác sĩ và quản lý đọc câu trả lời này.' : q.hint
  const open = q.opensOn !== null && said.choice === q.opensOn && (q.items.length > 0 || q.detail !== null)
  const label = (i: number) => `${String(i)}-${q.items[i]?.label ?? ''}`
  return (
    <div className="k-w-q">
      <span className="k-num">{number}</span>
      <h4>{q.text.trim() === '' ? '…' : q.text}{hint !== null && <small>{hint}</small>}</h4>
      {q.kind === 'Written' ? <textarea rows={3} placeholder="Có thể để trống" aria-label={q.text} value={said.detail} onChange={(e) => onSay({ ...said, detail: e.target.value })} /> : (
        <div className="k-w-ans" role="radiogroup" aria-label={q.text}>
          {q.choices.map((c) => <label key={c.value}><input type="radio" checked={said.choice === c.value} onChange={() => onSay({ ...said, choice: c.value })} /><span>{c.label}</span></label>)}
        </div>
      )}
      {open && (
        <div className="k-w-more">
          {q.items.length > 0 && (
            <div className="k-w-ans k-w-ticks">
              {q.items.map((item, i) => <label key={label(i)}><input type="checkbox" checked={said.ticked.includes(label(i))} onChange={(e) => onSay({ ...said, ticked: e.target.checked ? [...said.ticked, label(i)] : said.ticked.filter((x) => x !== label(i)) })} /><span>{item.label}</span></label>)}
            </div>
          )}
          {q.detail !== null && <label>{q.detail}<textarea rows={2} value={said.detail} onChange={(e) => onSay({ ...said, detail: e.target.value })} /></label>}
        </div>
      )}
    </div>
  )
}

const PART = { Medical: 'Tiền sử y khoa', Dental: 'Tiền sử nha khoa' }

/** Every page of the form, from the one being worked on. */
export function PhoneForm({ pages, from, name, onClose }: { pages: readonly PagePart[]; from: string | undefined; name: string; onClose: () => void }) {
  const shown = pages.filter((p) => p.questions.length > 0)
  const [at, setAt] = useState(Math.max(0, shown.findIndex((p) => p.key === from)))
  const [said, setSaid] = useState<Record<string, Said>>({})
  const screen = useRef<HTMLDivElement>(null)
  const numbers = numbersOf(shown)
  const page = shown[at]
  const go = (to: number) => { if (to >= shown.length) { onClose(); return } setAt(to); if (screen.current !== null) screen.current.scrollTop = 0 }
  if (page === undefined) return null
  return (
    <section className="k-phone" lang="vi" aria-label={name}>
      <header><div><b>KPX</b><span>Trang {at + 1}/{shown.length}</span></div><i style={{ width: `${String(((at + 1) / shown.length) * 100)}%` }} /></header>
      <div ref={screen} className="k-w">
        <p>{PART[page.part]}</p>
        <h3>{page.title}</h3>
        {page.questions.map((q) => <Asked key={q.key} question={q} number={numbers.get(q.key) ?? ''} said={said[q.key] ?? NOTHING} onSay={(next) => setSaid((was) => ({ ...was, [q.key]: next }))} />)}
      </div>
      <footer><button type="button" disabled={at === 0} onClick={() => go(at - 1)}>Quay lại</button><button type="button" className="k-w-go" onClick={() => go(at + 1)}>{at === shown.length - 1 ? 'Đóng xem thử' : 'Tiếp'}</button></footer>
    </section>
  )
}
