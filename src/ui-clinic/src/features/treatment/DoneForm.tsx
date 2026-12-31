/** "Làm xong": what was done is filled in from the service and the tooth, and can be changed. Several are saved one after another; what was refused stays, with the reason. */

import { Alert, App, Button, Input, Select } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { send, usePeople, type Role } from '../../shared/desk/api'
import { deskMessages } from '../../shared/desk/messages'
import { Stamp } from '../../shared/desk/parts'
import { reloadThen } from '../../shared/desk/reload'
import { refusalText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import { planMessages } from '../planning/messages'
import { treatMessages } from './messages'
import type { Work } from './rows'

/** Who helped last: the likeliest one next time. */
let lastAssistant: string | undefined

export function DoneForm({ works, shortOf, noteOf, onClose }: { works: readonly Work[]; /** "46", or what the service is called. */ shortOf: (w: Work) => string; noteOf: (w: Work) => string; onClose: () => void }) {
  const t = useT(treatMessages)
  const p = useT(planMessages)
  const d = useT(deskMessages)
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const people = usePeople()
  const [notes, setNotes] = useState<Readonly<Record<string, string>>>(() => Object.fromEntries(works.map((w) => [w.item.id, noteOf(w)])))
  const [doctor, setDoctor] = useState<string>()
  const [assistant, setAssistant] = useState<string | null>()
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const working = (role: Role, also?: string | null) => people.filter((x) => x.role === role && (x.working || x.staffId === also)).map((x) => ({ value: x.staffId, label: x.name }))
  const open = works.length === 1 ? works[0]?.item.openSession ?? null : null
  const performedBy = doctor ?? open?.performedBy ?? works[0]?.plan.doctorId
  const helpers = working('Assistant', open?.assistantId)
  const assistantId = assistant === undefined ? open?.assistantId ?? helpers.find((x) => x.value === lastAssistant)?.value ?? helpers[0]?.value ?? null : assistant

  const save = async () => {
    setSaving(true)
    setProblem(null)
    for (const w of works) {
      try {
        await send(`/procedures/${w.item.id}/session-records`, { progressNote: notes[w.item.id] ?? noteOf(w), performedBy, assistantId: assistantId ?? undefined, doneBy: people.find((x) => x.staffId === performedBy)?.userId })
      } catch (error) {
        // Those before it are saved, and leave the form.
        await queryClient.invalidateQueries()
        setProblem(works.length === 1 ? refusalText(error) : t('notSaved', { what: shortOf(w), why: refusalText(error) }))
        return setSaving(false)
      }
    }
    lastAssistant = assistantId ?? undefined
    await reloadThen(queryClient, onClose)
    void message.success(t('saved'))
  }
  const who = (role: 'Doctor' | 'Assistant', value: string | null | undefined, choose: (id: string | undefined) => void) => (
    <label className="k-who"><Stamp role={role} /><Select aria-label={d(`role.${role}`)} value={value ?? undefined} onChange={choose} allowClear={role === 'Assistant'} placeholder={d('dialog.none')} options={working(role, value)} style={{ minWidth: 170 }} /></label>
  )
  return (
    <form className="k-doneform" data-testid="done-form" onSubmit={(e) => { e.preventDefault(); void save() }} onKeyDown={(e) => { if (e.key === 'Escape' && !saving) onClose() }}>
      <b>{p('whatDone')}</b>
      {works.map((w, i) => (
        <div key={w.item.id} className={works.length > 1 ? 'k-noteline' : undefined}>
          {works.length > 1 && <b className="k-num">{shortOf(w)}</b>}
          <Input.TextArea autoSize autoFocus={i === 0} aria-label={t('whatFor', { what: shortOf(w) })} value={notes[w.item.id] ?? noteOf(w)} onChange={(e) => setNotes({ ...notes, [w.item.id]: e.target.value })} />
        </div>
      ))}
      {problem !== null && <Alert type="error" showIcon title={problem} />}
      <div className="k-row">
        {who('Doctor', performedBy, setDoctor)}
        {who('Assistant', assistantId, (id) => setAssistant(id ?? null))}
        <span className="k-row" style={{ marginLeft: 'auto' }}>
          <Button disabled={saving} onClick={onClose}>{d('dialog.close')}</Button>
          <Button type="primary" htmlType="submit" loading={saving}>{works.length > 1 ? t('saveAll', { n: works.length }) : d('save')}</Button>
        </span>
      </div>
    </form>
  )
}
