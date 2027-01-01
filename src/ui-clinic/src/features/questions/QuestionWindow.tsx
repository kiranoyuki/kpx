/** One question: its words, how it is answered and where the answer goes, beside what the patient will see of it. */

import { Button, Checkbox, Form, Input, Modal, Radio, Select } from 'antd'
import { useState } from 'react'

import { newKey } from '../../shared/desk/entry'
import { useT } from '../../shared/i18n/messages'
import { questionMessages } from './messages'
import { PhoneQuestion } from './Phone'
import { completed, firstWords, PARTS, type DraftQuestion, type Fills, type Item, type Kind, type OpenQuestion, type PagePart, type Question } from './questions'

/** What a new question can be; "Choice" is only for the paper's own, with answers of their own. */
const KINDS = ['YesNo', 'List', 'Written'] as const
const FILLS: readonly Fills[] = ['allergies', 'medications', 'conditions']
const NEW: DraftQuestion = { id: null, text: '', short: '', textEn: null, kind: 'YesNo', items: [], record: null, isPrivate: false }

/** `question`: null for a new one. `was`: the question as patients are asked it now. */
export function QuestionWindow({ question, was, number, page, pages, onClose, onSave }: {
  question: Question | null; was: OpenQuestion | undefined; number: string; page: PagePart; pages: readonly PagePart[]; onClose: () => void; onSave: (q: Question, to: PagePart) => void
}) {
  const t = useT(questionMessages)
  const [d, setD] = useState<DraftQuestion>(question ?? NEW)
  const [to, setTo] = useState(page.key)
  const [tried, setTried] = useState(false)
  const set = (more: Partial<DraftQuestion>) => setD((now) => ({ ...now, ...more }))
  const filled = d.items.filter((i) => i.label.trim() !== '').map((i) => ({ ...i, label: i.label.trim() }))
  const seen = completed({ ...d, items: filled }, was)
  const noText = d.text.trim() === ''
  const noItems = d.kind === 'List' && filled.length === 0

  const save = () => {
    setTried(true)
    const into = pages.find((p) => p.key === to)
    if (noText || noItems || into === undefined) return
    const text = d.text.trim()
    const textEn = d.textEn?.trim() ?? ''
    onSave({ ...seen, number: question?.number ?? '', text, short: d.short.trim() === '' ? firstWords(text) : d.short.trim(), textEn: textEn === '' ? null : textEn, key: question?.key ?? newKey(), moved: question?.moved }, into)
  }
  const pick = (kind: Kind) => set({ kind, ...(kind === 'List' && d.items.length === 0 ? { items: [{ value: null, label: '' }] } : {}) })
  const item = (at: number, label: string) => set({ items: d.items.map((i, n): Item => (n === at ? { ...i, label } : i)) })
  const wrong = (on: boolean, words: string) => (tried && on ? { validateStatus: 'error' as const, help: words } : {})

  return (
    <Modal
      open className="k-dialog k-askwindow" width={880} title={question === null ? t('addTitle') : t('changeTitle', { number })} onCancel={onClose}
      footer={<><Button onClick={onClose}>{t('close')}</Button><Button type="primary" onClick={save}>{t(question === null ? 'add' : 'save')}</Button></>}
    >
      <div className="k-asktwo">
        <Form layout="vertical" component="div">
          <Form.Item label={t('question')} htmlFor="q-text" {...wrong(noText, t('needText'))}><Input.TextArea id="q-text" autoFocus autoSize={{ minRows: 2 }} maxLength={300} value={d.text} onChange={(e) => set({ text: e.target.value })} /></Form.Item>
          <div className="k-grid2">
            <Form.Item label={t('short')} htmlFor="q-short"><Input id="q-short" maxLength={80} placeholder={t('shortSuch')} value={d.short} onChange={(e) => set({ short: e.target.value })} /></Form.Item>
            <Form.Item label={t('part')} htmlFor="q-part">
              <Select id="q-part" value={to} onChange={setTo} options={PARTS.map((part) => ({ label: t(`part.${part}`), title: part, options: pages.filter((p) => p.part === part && p.cut !== true).map((p) => ({ value: p.key, label: p.title })) }))} />
            </Form.Item>
          </div>
          <Form.Item label={<span>{t('english')}<span className="k-opt">{t('englishEmpty')}</span></span>} htmlFor="q-en"><Input.TextArea id="q-en" autoSize={{ minRows: 2 }} maxLength={300} value={d.textEn ?? ''} onChange={(e) => set({ textEn: e.target.value })} /></Form.Item>
          {d.kind !== 'Choice' && (
            <Form.Item label={t('answered')}><Radio.Group className="k-boxes" value={d.kind} onChange={(e) => pick(e.target.value as Kind)}>{KINDS.map((kind) => <Radio key={kind} value={kind}>{t(`as.${kind}`)}</Radio>)}</Radio.Group></Form.Item>
          )}
          {d.kind === 'List' && (
            <Form.Item label={t('list')} {...wrong(noItems, t('needItem'))}>
              <div className="k-askitems">
                {d.items.map((i, n) => (
                  <div key={n}><Input aria-label={t('item', { n: n + 1 })} maxLength={100} value={i.label} onChange={(e) => item(n, e.target.value)} /><Button aria-label={t('cutItem', { n: n + 1 })} onClick={() => set({ items: d.items.filter((_, x) => x !== n) })}>{t('cut')}</Button></div>
                ))}
                {d.items.length < 30 && <button type="button" className="k-link" onClick={() => set({ items: [...d.items, { value: null, label: '' }] })}>+ {t('addItem')}</button>}
              </div>
            </Form.Item>
          )}
          {(d.kind === 'YesNo' || d.kind === 'List') && !d.isPrivate && (
            <Form.Item label={t('into')} htmlFor="q-into">
              <Select<Fills | ''> id="q-into" value={d.record ?? ''} onChange={(field) => set({ record: field === '' ? null : field })} options={[{ value: '', label: t('into.none') }, ...FILLS.map((field) => ({ value: field, label: t(`into.${field}`) }))]} />
            </Form.Item>
          )}
          <Checkbox checked={d.isPrivate} onChange={(e) => set({ isPrivate: e.target.checked })}>{t('privateBox')}</Checkbox>
          {d.isPrivate && <p className="k-sub">{t('privateWhy')}</p>}
        </Form>
        <section className="k-asksees" aria-label={t('sees')}>
          <h3>{t('sees')}</h3>
          <div className="k-w" lang="vi"><PhoneQuestion key={d.kind} question={seen} number={number === '' ? '•' : number} /></div>
        </section>
      </div>
    </Modal>
  )
}
