/** "Làm xong": what was done is filled in from the service and the tooth, and can be changed, and the doctor says which conditions are over. Several are saved one after another; what was refused stays, with the reason. */

import { Alert, App, Button, Input, Select } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { send, usePeople, type Role } from '../../shared/desk/api'
import { deskMessages } from '../../shared/desk/messages'
import { Stamp } from '../../shared/desk/parts'
import { reloadThen } from '../../shared/desk/reload'
import { refusalText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import type { PatientChart } from '../clinical/api'
import { OverTicks } from '../clinical/ConditionTicks'
import { endedBy, endingsOf, overAtFirst } from '../clinical/teeth'
import { planMessages } from '../planning/messages'
import { treatMessages } from './messages'
import type { Work } from './rows'

/** Who helped last: the likeliest one next time. */
let lastAssistant: string | undefined

interface DoneFormProps {
  works: readonly Work[]
  chart: PatientChart
  /** "46", or what the service is called. */
  shortOf: (w: Work) => string
  /** What its nth session is filled in with. */
  noteOf: (w: Work, nth: number) => string
  /** What was typed, by session: kept by the list, so it is still there when another form was open in between. */
  notes: Readonly<Record<string, string>>
  onNote: (session: string, note: string) => void
  onClose: () => void
}

export function DoneForm({ works, chart, shortOf, noteOf, notes, onNote, onClose }: DoneFormProps) {
  const t = useT(treatMessages)
  const p = useT(planMessages)
  const d = useT(deskMessages)
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const people = usePeople()
  const form = useRef<HTMLFormElement>(null)
  // The session it was opened for, whatever is saved meanwhile: an answer can get lost on the way.
  const [seen] = useState<ReadonlyMap<string, number>>(() => new Map(works.map((w) => [w.item.id, w.item.sessionsDone])))
  const doneOf = ({ item }: Work) => seen.get(item.id) ?? item.sessionsDone
  const keyOf = (w: Work) => `${w.item.id} ${String(doneOf(w))}`
  const saysOf = (w: Work) => notes[keyOf(w)] ?? noteOf(w, doneOf(w) + 1)
  const [doctor, setDoctor] = useState<string>()
  const [assistant, setAssistant] = useState<string | null>()
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  // Asked once for all of them: the conditions of those that this finishes.
  const finished = works.filter((w) => doneOf(w) + 1 >= w.item.plannedSessions).map((w) => w.item.id)
  const endings = endingsOf(chart, finished)
  const [said, setSaid] = useState<string>()
  const over = said ?? overAtFirst(endings)

  const working = (role: Role, also?: string | null) => people.filter((x) => x.role === role && (x.working || x.staffId === also)).map((x) => ({ value: x.staffId, label: x.name }))
  // Each service has its own doctor until one is chosen here for all of them.
  const doctorOf = ({ plan, item }: Work): string => doctor ?? item.openSession?.performedBy ?? item.nextVisit?.doctorId ?? plan.doctorId
  // Opened without an assistant, it had none.
  const assistantOf = ({ item }: Work): string | null => (assistant !== undefined ? assistant : item.openSession !== null ? item.openSession.assistantId : working('Assistant').find((x) => x.value === lastAssistant)?.value ?? null)

  const save = async () => {
    setSaving(true)
    setProblem(null)
    const ends = endedBy(chart, finished, over.split(','))
    for (const w of works) {
      try {
        const performedBy = doctorOf(w)
        await send(`/procedures/${w.item.id}/session-records`, { progressNote: saysOf(w), treated: ends[finished.indexOf(w.item.id)], performedBy, assistantId: assistantOf(w), sessionsDone: doneOf(w), doneBy: people.find((x) => x.staffId === performedBy)?.userId })
      } catch (error) {
        const why = works.length === 1 ? refusalText(error) : t('notSaved', { what: shortOf(w), why: refusalText(error) })
        // Those before it are saved, and leave the form.
        await reloadThen(queryClient, () => { setProblem(why); setSaving(false) })
        // It is finished already, on another screen or by this one: the form is gone, but not the reason.
        if (form.current === null) void message.error(why, 8)
        return
      }
    }
    lastAssistant = works.map(assistantOf).at(-1) ?? undefined
    await reloadThen(queryClient, onClose)
    void message.success(t('saved'))
  }
  const who = (role: 'Doctor' | 'Assistant', of: (w: Work) => string | null, choose: (id: string | undefined) => void) => {
    const all = [...new Set(works.map(of))]
    const [one] = all
    const names = all.length > 1 ? <span style={{ color: 'var(--ink)' }}>{all.map((x) => people.find((p) => p.staffId === x)?.name).filter(Boolean).join(', ')}</span> : d('dialog.none')
    return <label className="k-who"><Stamp role={role} /><Select aria-label={d(`role.${role}`)} value={all.length === 1 ? one ?? undefined : undefined} onChange={choose} allowClear={role === 'Assistant'} placeholder={names} options={working(role, one)} style={{ minWidth: 170 }} /></label>
  }
  return (
    <form ref={form} className="k-doneform" data-testid="done-form" onSubmit={(e) => { e.preventDefault(); void save() }} onKeyDown={(e) => { if (e.key === 'Escape' && !saving) onClose() }}>
      <b>{p('whatDone')}</b>
      {works.map((w, i) => (
        <div key={w.item.id} className={works.length > 1 ? 'k-noteline' : undefined}>
          {works.length > 1 && <b className="k-num">{shortOf(w)}</b>}
          <Input.TextArea autoSize autoFocus={i === 0} aria-label={t('whatFor', { what: shortOf(w) })} value={saysOf(w)} onChange={(e) => onNote(keyOf(w), e.target.value)} />
        </div>
      ))}
      <OverTicks endings={endings} value={over} onChange={setSaid} />
      {problem !== null && <Alert type="error" showIcon title={problem} />}
      <div className="k-row">
        {who('Doctor', doctorOf, setDoctor)}
        {who('Assistant', assistantOf, (id) => setAssistant(id ?? null))}
        <span className="k-row" style={{ marginLeft: 'auto' }}>
          <Button disabled={saving} onClick={onClose}>{d('dialog.close')}</Button>
          <Button type="primary" htmlType="submit" loading={saving}>{works.length > 1 ? t('saveAll', { n: works.length }) : d('save')}</Button>
        </span>
      </div>
    </form>
  )
}
