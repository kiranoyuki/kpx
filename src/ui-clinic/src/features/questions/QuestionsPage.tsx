/** "Câu hỏi tiền sử": the doctor or the manager writes what new patients are asked. */

import { App, Button, Modal } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { Icon } from '../../shared/components/Icon'
import { send } from '../../shared/desk/api'
import { newKey, text, useAsk } from '../../shared/desk/entry'
import { useLeaveGuard } from '../../shared/desk/leaving'
import { Empty, PageHead, Waiting } from '../../shared/desk/parts'
import { refusalText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import { questionMessages } from './messages'
import { PhoneForm } from './Phone'
import {
  addPart, countOf, cutPart, cutQuestion, forgetChanges, keepPart, keepQuestion, livePages, markOf, moveQuestion, numbersOf, PARTS, renamePart, saveQuestion, sent, useDesign, useQuestions,
  type PagePart, type Part, type Question, type QuestionList,
} from './questions'
import { QuestionWindow } from './QuestionWindow'

export function QuestionsPage() {
  const t = useT(questionMessages)
  const query = useQuestions()
  return <div className="k-prices">{query.data === undefined ? <><PageHead title={t('title')} sub={t('sub')} /><Waiting query={query} /></> : <Designer list={query.data} />}</div>
}

function Designer({ list }: { list: QuestionList }) {
  const t = useT(questionMessages)
  const ask = useAsk()
  const { message, modal } = App.useApp()
  const queryClient = useQueryClient()
  const { design, change } = useDesign(list)
  /** The part being looked at; by its name too, since applying makes the list anew. */
  const [at, setAt] = useState<{ key: string; title: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [asked, setAsked] = useState<{ go: () => void } | null>(null)
  /** The question in the window; `null` in it is a new one. */
  const [open, setOpen] = useState<{ question: Question | null } | null>(null)
  const [trying, setTrying] = useState(false)
  const n = countOf(design, list)
  useLeaveGuard(n > 0, (go) => setAsked({ go }))

  const page = design.pages.find((p) => p.key === at?.key) ?? design.pages.find((p) => p.title === at?.title) ?? design.pages[0]
  const live = livePages(design)
  const numbers = numbersOf(live)
  const look = (p: { key: string; title: string }) => setAt({ key: p.key, title: p.title })
  const does = (to: Parameters<typeof change>[0]) => { setProblem(null); change(to) }

  const apply = async (): Promise<boolean> => {
    if (live.every((p) => p.questions.length === 0)) { setProblem(t('none')); return false }
    setSaving(true)
    setProblem(null)
    try {
      await send('/health-questions', sent(design))
      if (page !== undefined) look(page)
      await queryClient.invalidateQueries()
      forgetChanges()
      void message.success(t('applied'))
      return true
    } catch (error) {
      setProblem(refusalText(error))
      return false
    } finally {
      setSaving(false)
    }
  }
  const drop = () => { forgetChanges(); setProblem(null); void queryClient.invalidateQueries() }

  const fillsOf = (questions: readonly Question[]) => [...new Set(questions.filter((q) => q.cut !== true).flatMap((q) => (q.record === null ? [] : [t(`fills.${q.record}`)])))].join(', ')
  const cut = (q: Question) => {
    const go = () => does(cutQuestion(q.key))
    if (q.record === null) return go()
    modal.confirm({
      title: t('cutTitle', { short: q.short }), content: t(q.record === 'allergies' ? 'cutAllergy' : 'cutFills', { fills: t(`fills.${q.record}`) }),
      okText: t('cutQuestion'), okButtonProps: { danger: true }, cancelText: t('keepIt'), onOk: go,
    })
  }
  const cutThisPart = (p: PagePart) => {
    const left = p.questions.filter((q) => q.cut !== true)
    if (left.length === 0) return does(cutPart(p.key))
    const fills = fillsOf(left)
    modal.confirm({
      title: t('cutPartTitle', { title: p.title }), content: <><p>{t('cutPartWhy', { n: left.length })}</p>{fills !== '' && <p>{t('cutPartFills', { fills })}</p>}</>,
      okText: t('cutPart'), okButtonProps: { danger: true }, cancelText: t('keepIt'), onOk: () => does(cutPart(p.key)),
    })
  }
  const name = (title: string, ok: string, value: string | undefined, then: (name: string) => void) => ask({
    title, ok, intro: t('partWhy'), fields: [{ kind: 'text', name: 'title', label: t('partName'), value }],
    submit: (v) => Promise.resolve(text(v['title'])?.trim() ?? ''), then: (given) => { if (given !== '') then(given as string) },
  })
  const add = (part: Part) => name(t('addPartTo', { part: t(`part.${part}`) }), t('add'), undefined, (title) => {
    const key = newKey()
    does(addPart(part, title, key))
    look({ key, title })
  })

  return (
    <>
      <PageHead title={t('title')} sub={t('sub')}><Button disabled={live.every((p) => p.questions.length === 0)} onClick={() => setTrying(true)}>{t('try')}</Button></PageHead>
      <div className="k-pricegrid">
        <div className="k-svcgroups" role="group" aria-label={t('parts')}>
          {PARTS.map((part) => (
            <div key={part} className="k-partlist">
              <small className="k-formpart">{t(`part.${part}`)}</small>
              {design.pages.filter((p) => p.part === part).map((p) => (
                <button key={p.key} type="button" aria-pressed={p === page} onClick={() => look(p)}><span className={p.cut === true ? 'k-strike' : undefined}>{p.title}</span> <small>{p.cut === true ? 0 : p.questions.filter((q) => q.cut !== true).length}</small></button>
              ))}
              <button type="button" className="k-plus" onClick={() => add(part)}>+ {t('addPart')}</button>
            </div>
          ))}
        </div>
        {page !== undefined && (
          <section className="k-sheet">
            <header>
              <h2>{page.title} {page.cut !== true && <span className="k-sub">{t('count', { n: page.questions.filter((q) => q.cut !== true).length })}</span>}</h2>
              <div className="k-row">
                {page.cut === true ? <button type="button" className="k-link k-sub" onClick={() => does(keepPart(page.key))}>{t('keepPart')}</button> : (
                  <><button type="button" className="k-link k-sub" onClick={() => name(t('renameTitle'), t('save'), page.title, (title) => { does(renamePart(page.key, title)); look({ key: page.key, title }) })}>{t('rename')}</button>
                    <button type="button" className="k-link k-sub k-bad" onClick={() => cutThisPart(page)}>{t('cutPart')}</button></>
                )}
              </div>
            </header>
            {page.cut === true && <p className="k-notice k-partcut">{t('partCut')}</p>}
            {page.questions.length === 0 ? <Empty>{t('empty')}</Empty> : (
              <ul className="k-questions">
                {page.questions.map((q, i) => (
                  <Row
                    key={q.key} question={q} number={numbers.get(q.key) ?? ''} mark={markOf(q, list)} fixed={page.cut === true} first={i === 0} last={i === page.questions.length - 1}
                    onMove={(by) => { does(moveQuestion(page.key, i, by)); focusAfterMove(q.key, by) }} onEdit={() => setOpen({ question: q })} onCut={() => cut(q)} onKeep={() => does(keepQuestion(q.key))}
                  />
                ))}
              </ul>
            )}
            {page.cut !== true && <div className="k-askadd"><Button onClick={() => setOpen({ question: null })}>+ {t('addQuestion')}</Button></div>}
          </section>
        )}
      </div>
      {n > 0 && (
        <div className="k-savebar" role="region" aria-label={t('waiting', { n })}>
          <div><b>{t('waiting', { n })}</b><div className="k-sub">{t('signedStay')}</div></div>
          {problem !== null && <span className="k-bad" role="alert">{problem}</span>}
          <Button onClick={() => modal.confirm({ title: t('dropTitle', { n }), content: t('dropWhy'), okText: t('drop'), cancelText: t('dropNo'), onOk: drop })}>{t('drop')}</Button>
          <Button type="primary" loading={saving} onClick={() => void apply()}>{t('apply')}</Button>
        </div>
      )}
      {open !== null && page !== undefined && (
        <QuestionWindow
          question={open.question} was={list.pages.flatMap((p) => p.questions).find((q) => q.id !== null && q.id === open.question?.id)} number={numbers.get(open.question?.key ?? '') ?? ''} page={page} pages={design.pages}
          onClose={() => setOpen(null)} onSave={(q, to) => { does(saveQuestion(q, to.key)); look(to); setOpen(null) }}
        />
      )}
      {trying && (
        <Modal open className="k-dialog" width={430} title={t('tryTitle')} footer={null} onCancel={() => setTrying(false)}>
          <p className="k-sub">{t('tryWhy')}</p><PhoneForm pages={live} from={page?.key} name={t('tryTitle')} onClose={() => setTrying(false)} />
        </Modal>
      )}
      {asked !== null && (
        <Modal
          open className="k k-dialog" title={t('leaveTitle', { n })} onCancel={() => setAsked(null)}
          footer={<>
            <Button onClick={() => setAsked(null)}>{t('stay')}</Button>
            <Button danger onClick={() => { drop(); setAsked(null); asked.go() }}>{t('drop')}</Button>
            <Button type="primary" loading={saving} onClick={() => void apply().then((done) => { setAsked(null); if (done) asked.go() })}>{t('leaveApply')}</Button>
          </>}
        >
          <p>{t('leaveWhy')}</p>
        </Modal>
      )}
    </>
  )
}

/** The button that was pressed stays under the finger, or the other one at the end of the list. */
function focusAfterMove(key: string, by: 1 | -1): void {
  requestAnimationFrame(() => {
    const [pressed, other] = (by === -1 ? ['up', 'down'] : ['down', 'up']).map((way) => document.getElementById(`${way}-${key}`) as HTMLButtonElement | null)
    if (pressed?.disabled === false) pressed.focus()
    else other?.focus()
  })
}

function Row({ question: q, number, mark, fixed, first, last, onMove, onEdit, onCut, onKeep }: {
  question: Question; number: string; mark: ReturnType<typeof markOf>; /** Its part is going: nothing to do to it. */ fixed: boolean; first: boolean; last: boolean
  onMove: (by: 1 | -1) => void; onEdit: () => void; onCut: () => void; onKeep: () => void
}) {
  const t = useT(questionMessages)
  const kind = q.kind === 'Choice' || q.kind === 'Written' ? t(`kind.${q.kind}`) : q.choices.map((c) => t.value('choice', c.value)).join(' / ')
  return (
    <li className={mark === null ? undefined : `k-q-${mark}`} data-testid="question">
      <span className="k-num">{number}</span>
      <div>
        <div className={mark === 'cut' ? 'k-strike' : undefined}>{q.text}</div>
        <div className="k-sub k-row">
          <span>{kind}{q.items.length > 0 && `, ${t('items', { n: q.items.length })}`}</span>
          {q.record !== null && <span className="k-tag">{t('fills', { fills: t(`fills.${q.record}`) })}</span>}
          {q.isPrivate && <span className="k-tag k-quiet">{t('private')}</span>}
          {mark !== null && <b>{t(`mark.${mark}`)}</b>}
        </div>
      </div>
      {!fixed && (
        <div className="k-row">
          {mark === 'cut' ? <button type="button" className="k-link" aria-label={`${t('keep')}: ${q.short}`} onClick={onKeep}>{t('keep')}</button> : (
            <>
              <span className="k-updown">
                <button type="button" id={`up-${q.key}`} disabled={first} aria-label={`${t('up')}: ${q.short}`} onClick={() => onMove(-1)}><Icon name="up" /></button>
                <button type="button" id={`down-${q.key}`} disabled={last} aria-label={`${t('down')}: ${q.short}`} onClick={() => onMove(1)}><Icon name="down" /></button>
              </span>
              <button type="button" className="k-link" aria-label={`${t('edit')}: ${q.short}`} onClick={onEdit}>{t('edit')}</button>
              <button type="button" className="k-link k-bad" aria-label={`${t('cut')}: ${q.short}`} onClick={onCut}>{t('cut')}</button>
            </>
          )}
        </div>
      )}
    </li>
  )
}
