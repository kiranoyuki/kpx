/**
 * The one dialog every entry is made in: what happened, then "Ghi nhận cho" —
 * whose work it is. A refusal from the API lands on the field it names, or at
 * the foot of the form. Saving refreshes every screen (`api.ts`).
 */

import { Alert, App, Button, Checkbox, DatePicker, Form, Input, InputNumber, Modal, Radio, Select, TimePicker } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import dayjs from 'dayjs'
import { useCallback, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

import { ApiError } from '../api/client'
import { refusalText } from '../forms/fieldErrors'
import { useT } from '../i18n/messages'
import { usePeople, type Role, type StaffPerson } from './api'
import { AskContext, list, type EntrySpec, type Field, type Values } from './entry'
import { typedSearch } from './format'
import { Many } from './Many'
import { deskMessages } from './messages'
import { Stamp, Whos } from './parts'

type Input = Exclude<Field, { kind: 'fixed' } | { kind: 'node' }>
const isInput = (f: Field): f is Input => f.kind !== 'fixed' && f.kind !== 'node'

/** The last person recorded in each role: the likeliest one next time. */
const lastUsed = new Map<Role, string>()

const idOf = (p: StaffPerson, f: { as?: 'user' | 'staff' }): string => (f.as === 'staff' ? p.staffId : p.userId)

function choices(people: readonly StaffPerson[], f: Extract<Field, { kind: 'who' }>, managerLabel: string) {
  const list = people.filter((p) => p.role === f.role && (p.working || idOf(p, f) === f.value)).map((p) => ({ value: idOf(p, f), label: p.name }))
  // Only a doctor treats; anything else the manager may simply have done.
  const manager = f.role === 'Doctor' ? undefined : people.find((p) => p.role === 'Manager')
  if (manager !== undefined && f.role !== 'Manager') list.push({ value: idOf(manager, f), label: managerLabel })
  return list
}

function startValue(f: Input, people: readonly StaffPerson[]): Values[string] {
  if (f.kind !== 'who') return f.value ?? undefined
  if (f.value === null) return undefined
  const known = people.filter((p) => p.role === f.role)
  if (f.value !== undefined && people.some((p) => idOf(p, f) === f.value)) return f.value
  const working = known.filter((p) => p.working)
  const person = people.find((p) => p.userId === lastUsed.get(f.role) && p.working) ?? working[0]
  return person === undefined ? undefined : idOf(person, f)
}

/** Enter takes the day or time that was typed. It does not save the dialog too, with fields still to fill in below. */
const onlyTakeIt = (e: KeyboardEvent): void => { if (e.key === 'Enter') e.preventDefault() }

export function EntryDialogs({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<{ spec: EntrySpec; key: number } | null>(null)
  const people = usePeople()
  // Counted, not taken from the last one: a dialog opened as another closes must not take over what was typed in it.
  const opened = useRef(0)
  const ask = useCallback((spec: EntrySpec) => { opened.current += 1; setOpen({ spec, key: opened.current }) }, [])
  return (
    <AskContext.Provider value={ask}>
      {children}
      {open !== null && <EntryForm key={open.key} spec={open.spec} people={people} close={() => setOpen(null)} />}
    </AskContext.Provider>
  )
}

function EntryForm({ spec, people, close }: { spec: EntrySpec; people: readonly StaffPerson[]; close: () => void }) {
  const t = useT(deskMessages)
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const [form] = Form.useForm<Values>()
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const listOf = (values: Values): Field[] => (typeof spec.fields === 'function' ? spec.fields(values) : spec.fields).filter((f): f is Field => Boolean(f))
  const [values, setValues] = useState<Values>(() => {
    // Twice: a value filled in from the start (a service) can bring fields of its own (its material).
    const start = (so: Values): Values => ({ ...Object.fromEntries(listOf(so).filter(isInput).map((f) => [f.name, startValue(f, people)])), ...so })
    return start(start({}))
  })
  const fields = listOf(values)
  const set = (patch: Values) => {
    form.setFieldsValue(patch)
    setValues((was) => ({ ...was, ...patch }))
  }

  const save = async (entered: Values) => {
    if (spec.submit === undefined) return
    setSaving(true)
    setProblem(null)
    try {
      const result = await spec.submit(entered)
      for (const f of fields) {
        if (f.kind !== 'who') continue
        const person = people.find((p) => idOf(p, f) === entered[f.name])
        if (person !== undefined) lastUsed.set(f.role, person.userId)
      }
      await queryClient.invalidateQueries()
      close()
      if (spec.done !== undefined) void message.success(spec.done)
      spec.then?.(result)
    } catch (error) {
      const named = error instanceof ApiError ? fields.filter(isInput).find((f) => f.name === error.field) : undefined
      const words = refusalText(error)
      if (named === undefined) setProblem(words)
      else form.setFields([{ name: named.name, errors: [words] }])
      setSaving(false)
    }
  }

  const control = (f: Input): ReactNode => {
    switch (f.kind) {
      case 'area': return <Input.TextArea rows={2} />
      case 'number': return <InputNumber min={f.min ?? 1} precision={f.decimals ?? 0} style={{ width: '100%' }} />
      case 'money': return (
        <InputNumber<string | number>
          min={0} precision={0} style={{ width: '100%' }}
          formatter={(v) => (v === undefined || String(v) === '' ? '' : Number(v).toLocaleString('vi-VN'))}
          // An emptied box is no amount, not 0 đ.
          parser={(v) => (v ?? '').replace(/\D/g, '')}
        />
      )
      case 'date': return <DatePicker format="DD/MM/YYYY" allowClear={f.optional === true} style={{ width: '100%' }} onKeyDown={onlyTakeIt} {...(f.from === undefined ? {} : { minDate: dayjs(f.from) })} {...(f.to === undefined ? {} : { maxDate: dayjs(f.to) })} />
      case 'time': return <TimePicker format="HH:mm" minuteStep={5} needConfirm={false} allowClear={f.optional === true} style={{ width: '100%' }} onKeyDown={onlyTakeIt} />
      case 'select': return (
        <Select
          options={[...f.options]} placeholder={f.blank} allowClear={f.optional === true}
          showSearch={typedSearch}
        />
      )
      case 'many': return <Many options={[...f.options]} placeholder={f.blank} />
      case 'boxes': {
        const [Group, Box] = f.one === true ? [Radio.Group, Radio] : [Checkbox.Group, Checkbox]
        return (
          <Group className="k-boxes" aria-label={f.label}>
            {f.options.map((o) => <Box key={o.value} value={o.value} disabled={o.disabled === true}>{o.label}{o.note !== undefined && <small>{o.note}</small>}</Box>)}
          </Group>
        )
      }
      case 'who': return <Select options={choices(people, f, t('dialog.manager'))} allowClear placeholder={f.required === true ? undefined : t('dialog.none')} />
      case 'check': return <Checkbox>{f.label}</Checkbox>
      case 'own': return f.control
      case 'quick': return <Quick label={f.label} options={f.options} />
      case 'pick': return <Pick label={f.label} options={f.options} disabled={f.disabled === true} />
      default: return <Input autoComplete="off" />
    }
  }

  const item = (f: Input) => {
    const who = f.kind === 'who'
    const label = f.kind === 'check' || (f.kind === 'own' && f.label === undefined) ? undefined : (
      <span className={who ? 'k-who' : undefined}>
        {who && <Stamp role={f.role} />}
        {f.label ?? (who ? t.value('role', f.role) : t.value('dialog', f.name))}
        {f.optional === true && !who && <span className="k-opt">{t('dialog.optional')}</span>}
      </span>
    )
    const date = f.kind === 'date' ? 'YYYY-MM-DD' : f.kind === 'time' ? 'HH:mm' : undefined
    return (
      <Form.Item
        key={f.name} name={f.name} label={label} className={f.half === true || who ? undefined : 'k-wide'} extra={f.hint === undefined ? undefined : <span className={f.warns === true ? 'k-hint k-ask' : 'k-hint'}>{f.hint}</span>} initialValue={values[f.name] ?? startValue(f, people)}
        rules={f.optional === true || (f.kind === 'who' && f.required !== true) || f.kind === 'check' || f.kind === 'own' ? [] : [{ required: true, message: t('dialog.required'), ...(['text', 'area', 'quick'].includes(f.kind) ? { whitespace: true } : {}) }]}
        {...(f.kind === 'check' ? { valuePropName: 'checked' } : f.kind === 'quick' ? { validateTrigger: 'onBlur' } : {})}
        {...(f.kind === 'many' || (f.kind === 'boxes' && f.one !== true) ? { getValueProps: (v: Values[string]) => ({ value: list(v) }), normalize: (v: string[]) => v.join() } : {})}
        {...(date === undefined ? {} : {
          getValueProps: (v: string | undefined) => ({ value: v === undefined || v === '' ? null : date === 'HH:mm' ? dayjs(`2000-01-01T${v}`) : dayjs(v) }),
          normalize: (v: dayjs.Dayjs | null) => v?.format(date),
        })}
      >
        {control(f)}
      </Form.Item>
    )
  }

  const about = fields.filter((f) => f.kind !== 'who' && f.kind !== 'fixed')
  const names = fields.filter((f) => f.kind === 'who')
  const fixed = fields.filter((f) => f.kind === 'fixed')
  return (
    <Modal
      open title={spec.title} onCancel={close} width={520} className="k-dialog" destroyOnHidden
      footer={[
        <Button key="close" onClick={close}>{t('dialog.close')}</Button>,
        ...(spec.others ?? []).map((o) => <Button key={o.label} danger={o.danger !== false} onClick={() => { close(); o.run() }}>{o.label}</Button>),
        ...(spec.submit === undefined ? [] : [
          <Button key="ok" type="primary" danger={spec.danger === true} loading={saving} onClick={() => form.submit()}>{spec.ok ?? t('save')}</Button>,
        ]),
      ]}
    >
      {spec.intro !== undefined && <div className="k-intro">{spec.intro}</div>}
      <Form<Values>
        form={form} layout="vertical" requiredMark={false} onFinish={(v) => void save(v)}
        onValuesChange={(changed: Values, all: Values) => {
          setValues((was) => ({ ...was, ...all }))
          spec.onChange?.(changed, { ...values, ...all }, set)
        }}
      >
        <div className="k-grid2">
          {about.map((f, i) => (isInput(f) ? item(f) : <div key={`node-${String(i)}`} className="k-wide">{f.kind === 'node' ? f.node : null}</div>))}
        </div>
        {names.length + fixed.length > 0 && (
          <div className="k-credit">
            <h3>{t('dialog.recordFor')}</h3>
            <div className="k-grid2">{names.map((f) => (isInput(f) ? item(f) : null))}</div>
            {fixed.length > 0 && <Whos people={fixed.map((f) => ({ role: f.role, name: f.person }))} />}
          </div>
        )}
        {problem !== null && <Alert type="error" showIcon title={problem} style={{ marginBottom: 14 }} />}
        <button type="submit" hidden />
      </Form>
    </Modal>
  )
}

function Pick({ label, options, disabled, value, onChange }: { label: string; options: Extract<Field, { kind: 'pick' }>['options']; disabled: boolean; value?: string; onChange?: (value: string) => void }) {
  return (
    <div className="k-seg" role="group" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" disabled={disabled} aria-pressed={value === o.value} onClick={() => onChange?.(o.value)}>{o.role !== undefined && <Stamp role={o.role} />}{o.label}</button>)}
    </div>
  )
}

/** `id`, `value` and the rest come from the form item. It is checked once it says something, not when typing is only about to begin. */
function Quick({ label, options, id, value, onChange, onBlur }: { label: string; options: readonly string[]; id?: string; value?: string; onChange?: (value: string) => void; onBlur?: () => void }) {
  const t = useT(deskMessages)
  const [typing, setTyping] = useState(false)
  const say = (words: string) => { onChange?.(words); if (words !== '') onBlur?.() }
  return (
    <div className="k-seg" role="group" aria-label={label}>
      {options.map((o) => <button key={o} type="button" aria-pressed={!typing && value === o} onClick={() => { setTyping(false); say(o) }}>{o}</button>)}
      <button type="button" aria-pressed={typing} onClick={() => { setTyping(true); if (!typing) say('') }}>{t('dialog.other')}</button>
      {typing && <Input id={id} value={value} onChange={(e) => say(e.target.value)} placeholder={t('dialog.otherWhat')} aria-label={t('dialog.otherWhat')} autoComplete="off" autoFocus style={{ marginTop: 4 }} />}
    </div>
  )
}
