/** The exam of one tooth, beside the list of teeth: its ring, what it has, and the conditions to choose from. Its services are on its row of the list. */

import { Checkbox, Input } from 'antd'
import { useEffect, useRef, type ReactNode } from 'react'

import { useT } from '../../shared/i18n/messages'
import type { ChartFinding, PatientChart } from './api'
import type { ExamRow } from './exam'
import { recordMessages } from './recordMessages'
import { isTreated } from './teeth'
import { useFindingWords } from './useFindingWords'
import { useRecordForms } from './useRecordForms'

/** Under this width the panel stands above the chart, which may be off the screen (`clinic.css`). */
const NARROW = '(max-width: 1120px)'

interface ToothPanelProps {
  at: string
  chart: PatientChart
  rows: readonly ExamRow[]
  busy: boolean
  onChange: (row: ExamRow, patch: Partial<ChartFinding>) => void
  onDrop: (line: ChartFinding) => void
  onEdit: (finding: ChartFinding) => void
  inHand: ReactNode
  conditions: ReactNode
}

export function ToothPanel({ at, chart, rows, busy, onChange, onDrop, onEdit, inHand, conditions }: ToothPanelProps) {
  const t = useT(recordMessages)
  const words = useFindingWords()
  const forms = useRecordForms(chart)
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => { if (window.matchMedia(NARROW).matches) top.current?.scrollIntoView({ block: 'center' }) }, [at])

  const others = [...new Set(rows.filter((r) => r.line !== undefined && r.now.toothCode !== at).map((r) => r.now.toothCode))]
  const label = (what: string) => t('ofTooth', { what, code: at })
  return (
    <div className="k-beside" ref={top}>
      {inHand}
      <ul className="k-toothlines">
        {rows.filter((r) => r.now.toothCode === at).map((r) => {
          const { now, was, line } = r
          return (
            <li key={now.id} data-testid={line === undefined ? 'recorded-line' : 'exam-line'} className={line === undefined ? undefined : 'k-unsaved'}>
              <div className="k-row"><b>{words.state(now)}</b>{line !== undefined ? <span className="k-flag">{line.replacesId === null ? t('isNew') : t('isChanged')}</span> : isTreated(chart, was) && <span className="k-flag">{t('resolved')}</span>}</div>
              {line !== undefined ? (
                <div className="k-row">
                  <Input size="small" maxLength={1000} placeholder={t('note')} aria-label={label(t('note'))} value={now.note ?? ''} disabled={busy} onChange={(e) => onChange(r, { note: e.target.value === '' ? null : e.target.value })} />
                  <Checkbox checked={now.status === 'Monitoring'} disabled={busy} onChange={(e) => onChange(r, { status: e.target.checked ? 'Monitoring' : 'Active' })}>{t('watchShort')}</Checkbox>
                  <button type="button" className="k-link k-sub" disabled={busy} aria-label={was === undefined ? t('dropOf', { what: words.onTooth(now) }) : undefined} onClick={() => onDrop(line)}>{was === undefined ? t('drop') : t('undo')}</button>
                </div>
              ) : (
                <div className="k-row">
                  {now.note !== null && <span className="k-sub">{now.note}</span>}
                  {!isTreated(chart, was) && <button type="button" className="k-link k-sub" disabled={busy} onClick={() => onEdit(was)}>{t('edit')}</button>}
                  <button type="button" className="k-link k-sub" disabled={busy} onClick={() => forms.mistake(was)}>{t('mistake')}</button>
                </div>
              )}
            </li>
          )
        })}
        {others.length > 0 && <li className="k-sub">{t('otherTeeth', { teeth: others.join(', ') })}</li>}
      </ul>
      {conditions}
    </div>
  )
}
