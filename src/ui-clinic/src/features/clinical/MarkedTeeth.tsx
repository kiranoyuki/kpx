/**
 * "Răng đã ghi": every tooth with something on it, the chosen one first. Beside
 * its picture each condition is a row, on record or not saved yet, that is
 * changed, saved and given a service where it stands.
 */

import { Button, Checkbox, Input, Select } from 'antd'
import { useRef, useState, type ReactNode } from 'react'

import type { PlanPageData } from '../../shared/desk/api'
import { clinicAt } from '../../shared/desk/format'
import { Empty, When } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { ItemActions } from '../planning/ItemActions'
import type { ChartFinding, ChartProcedure, PatientChart } from './api'
import { ByCondition, ByTabs } from './ByCondition'
import type { ExamRow } from './exam'
import { ItemLine, SeenBy } from './RecordParts'
import { recordMessages } from './recordMessages'
import { byPlace, drawnAs, earlier, isCurrent, isTreated, itemsFor, itemsOn, lacks, toothLook, unplanned } from './teeth'
import { Badge, ToothArt, ToothRing } from './ToothDrawing'
import { useConditionTypes } from './useConditionTypes'
import { useFindingWords } from './useFindingWords'
import { useRecordForms } from './useRecordForms'

interface MarkedTeethProps {
  chart: PatientChart
  /** The chart as it will be once everything here is saved. */
  drawn: PatientChart
  rows: readonly ExamRow[]
  at: string | undefined
  plan: PlanPageData | undefined
  /** The line being saved, or 'all'. */
  saving: string | null
  /** Why a line was not saved. */
  refused: ReadonlyMap<ChartFinding, string>
  /** A new clinical record is saved whole: no line by itself, and services come after. */
  whole: boolean
  onTooth: (toothCode: string) => void
  onChange: (row: ExamRow, patch: Partial<ChartFinding>) => void
  onDrop: (line: ChartFinding) => void
  onSave: (line: ChartFinding) => void
  onAdd: (toothCode: string, finding?: ChartFinding) => void
  onEdit: (finding: ChartFinding) => void
}

export function MarkedTeeth({ chart, drawn, rows, at, plan, saving, refused, whole, onTooth, onChange, onDrop, onSave, onAdd, onEdit }: MarkedTeethProps) {
  const t = useT(recordMessages)
  const words = useFindingWords()
  const types = useConditionTypes()
  const forms = useRecordForms(chart)
  const [by, setBy] = useState<'tooth' | 'condition'>('tooth')
  const head = useRef<HTMLDivElement>(null)

  const waiting = new Set(unplanned(chart).map((f) => f.id))
  const marked = new Set(rows.map((r) => r.now.toothCode))
  const teeth = [...new Set([...marked, ...(at === undefined ? [] : [at])])].map((toothCode) => ({ toothCode }))
    .sort((a, b) => Number(b.toothCode === at) - Number(a.toothCode === at) || byPlace(a, b)).map((x) => x.toothCode)
  // It becomes the first row, which may be above what is on the screen.
  const pick = (code: string) => {
    onTooth(code)
    head.current?.scrollIntoView({ block: 'nearest' })
  }

  /** The services of each row; those on the tooth for no condition in particular go with the first one on record. */
  const servicesOf = (code: string, here: readonly ExamRow[]): ChartProcedure[][] => {
    const lists = here.map((r) => (r.was === undefined ? [] : itemsFor(chart, r.was)))
    const rest = itemsOn(chart, code).filter((p) => !lists.some((list) => list.includes(p)))
    const first = Math.max(0, here.findIndex((r) => r.was !== undefined))
    return (lists.length === 0 ? [[]] : lists).map((list, i) => (i === first ? [...list, ...rest] : list))
  }

  const service = (p: ChartProcedure, code: string, again: boolean) => {
    const here = chart.procedureTeeth.some((x) => x.procedureId === p.id && x.toothCode === code)
    const item = plan?.procedures.find((i) => i.id === p.id)
    return (
      <div key={p.id} data-testid="tooth-item">
        {/* Planned on another tooth, for a condition that turned out to be on this one: said with its tooth, and worked on there. */}
        <ItemLine item={p} name={here ? forms.itemName(p) : forms.fullName(p)} chart={chart} planId={plan?.id} />
        {code === at && here && !again && plan !== undefined && item !== undefined && <ItemActions plan={plan} item={item} chart={chart} />}
      </div>
    )
  }

  const work = (code: string, finding: ChartFinding | undefined, services: ChartProcedure[][], i: number) => {
    const items = services[i] ?? []
    const open = finding !== undefined && waiting.has(finding.id)
    const add = <Button size="small" onClick={() => onAdd(code, finding)}>{open ? t('addToPlan') : t('addItem')}</Button>
    const flag = open && <span className="k-flag k-red">{t(lacks(items))}</span>
    if (items.length === 0) return <div className="k-row" style={{ gap: '4px 8px' }}>{flag || <span className="k-dim">{t('noItem')}</span>}{add}</div>
    return <>{flag}{items.map((p) => service(p, code, services.slice(0, i).some((list) => list.includes(p))))}{code === at && add}</>
  }

  /** What the line said before, each with when it was changed. */
  const before = (f: ChartFinding) => earlier(chart, f).map((w, i, all) => (
    <div key={w.id} className="k-sub" data-testid="earlier"><When {...clinicAt((all[i - 1] ?? f).observedAt)} />, {t('was', { what: (w.toothCode === f.toothCode ? words.state(w) : words.onTooth(w)) + (w.note === null || w.note === f.note ? '' : `, “${w.note}”`) })}</div>
  ))

  const row = (r: ExamRow, i: number, code: string, services: ChartProcedure[][], picture: ReactNode) => {
    const { now, was, line } = r
    const type = types.get(now.conditionType)
    const treated = was !== undefined && line === undefined && isTreated(was)
    const why = line === undefined ? undefined : refused.get(line)
    const locked = treated || saving !== null
    const label = (what: string) => t('ofTooth', { what, code })
    return (
      <tr key={now.id} data-testid={line === undefined ? 'recorded-line' : 'exam-line'} className={line === undefined ? undefined : 'k-unsaved'}>
        {i === 0 && picture}
        <td>
          <div className="k-what">{type !== undefined && <Badge type={type} layer={drawnAs(now)}>{now.decayLevel === null ? type.badge : `S${String(now.decayLevel)}`}</Badge>}<b>{words.state({ ...now, grade: null })}</b></div>
          {line !== undefined ? <span className="k-flag">{line.replacesId === null ? t('isNew') : t('isChanged')}</span> : (
            <>
              {treated && <span className="k-flag">{t('resolved')}</span>}
              <div className="k-whos k-sub"><SeenBy finding={was} /></div>
              {before(was)}
            </>
          )}
          {why !== undefined && <div className="k-why">{why}</div>}
        </td>
        <td>
          <Select
            aria-label={label(t('grade'))} value={now.grade ?? undefined} allowClear placeholder={t('notStated')} style={{ width: 114 }} disabled={locked}
            onChange={(n: number | undefined) => onChange(r, { grade: n ?? null })} options={[0, 1, 2, 3, 4].map((n) => ({ value: n, label: String(n) }))}
          />
        </td>
        <td className="k-notes"><Input.TextArea autoSize={{ minRows: 1, maxRows: 6 }} maxLength={1000} aria-label={label(t('note'))} value={now.note ?? ''} disabled={locked} onChange={(e) => onChange(r, { note: e.target.value === '' ? null : e.target.value })} /></td>
        <td className="k-mid"><Checkbox aria-label={label(t('watchShort'))} checked={now.status === 'Monitoring'} disabled={locked} onChange={(e) => onChange(r, { status: e.target.checked ? 'Monitoring' : 'Active' })} /></td>
        <td className="k-does">{was === undefined && services[i]?.length === 0 ? <span className="k-dim">{t(whole ? 'saveRecordFirst' : 'saveFirst')}</span> : work(code, was, services, i)}</td>
        <td className="k-act">
          <div className="k-row">
            {line !== undefined ? (
              <>
                {!whole && <Button size="small" type="primary" loading={saving === line.id} disabled={saving !== null} onClick={() => onSave(line)}>{line.replacesId === null ? t('saveRow') : t('updateRow')}</Button>}
                <button type="button" className="k-link k-sub" disabled={saving !== null} aria-label={was === undefined ? t('dropOf', { what: words.onTooth(now) }) : undefined} onClick={() => onDrop(line)}>{was === undefined ? t('drop') : t('undo')}</button>
              </>
            ) : (
              <>
                {!treated && <button type="button" className="k-link k-sub" onClick={() => onEdit(was)}>{t('edit')}</button>}
                <button type="button" className="k-link k-sub" onClick={() => forms.mistake(was)}>{t('mistake')}</button>
              </>
            )}
          </div>
        </td>
      </tr>
    )
  }

  return (
    <div className="k-examlines">
      <div className="k-row" ref={head}><div className="k-row"><h2>{t('marked')}</h2><span className="k-sub">{t('markedCount', { teeth: marked.size, n: rows.length })}</span></div><ByTabs by={by} onChange={setBy} /></div>
      {teeth.length === 0 || (by === 'condition' && rows.length === 0) ? <Empty>{t('none')}</Empty> : by === 'condition' ? <ByCondition lines={rows.map((r) => r.now)} onPick={pick} /> : (
        <div className="k-scroll">
          <table className="k-lines k-marked">
            <thead><tr><th>{t('col.tooth')}</th><th>{t('state')}</th><th>{t('grade')}</th><th>{t('note')}</th><th>{t('watchShort')}</th><th>{t('work')}</th><th><span className="k-sr">{t('saveRow')}</span></th></tr></thead>
            {teeth.map((code) => {
              const here = rows.filter((r) => r.now.toothCode === code).sort((a, b) => a.now.conditionName.localeCompare(b.now.conditionName, 'vi'))
              const services = servicesOf(code, here)
              const marks = drawn.findings.filter((f) => f.toothCode === code && isCurrent(f)).map((f) => ({ ...f, layer: drawnAs(f) }))
              const picture = (
                <td rowSpan={Math.max(1, here.length)} className="k-pic">
                  <button type="button" className={`k-mini ${toothLook(drawn, code)}`} aria-pressed={code === at} aria-label={t('tooth', { code })} onClick={() => pick(code)}>
                    <b>{code}</b><ToothArt code={code} marks={marks} types={types} /><ToothRing code={code} marks={marks} types={types} />
                  </button>
                </td>
              )
              return (
                <tbody key={code} data-testid="marked-tooth" data-tooth={code} className={code === at ? 'k-on' : undefined}>
                  {here.length === 0 && <tr>{picture}<td colSpan={4} className="k-dim">{t('nothingHere')} {t('chooseAbove')}</td><td className="k-does">{!whole && work(code, undefined, services, 0)}</td><td /></tr>}
                  {here.map((r, i) => row(r, i, code, services, picture))}
                </tbody>
              )
            })}
          </table>
        </div>
      )}
    </div>
  )
}
