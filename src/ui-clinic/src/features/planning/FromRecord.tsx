/**
 * What the record has and no plan covers, under the tooth chart: choose a
 * service for each and add them all at once.
 */

import { Alert, Button, Select } from 'antd'
import { useState } from 'react'

import type { PlanPageData } from '../../shared/desk/api'
import { useServiceName } from '../../shared/desk/useServiceName'
import { typedSearch } from '../../shared/desk/format'
import { useT } from '../../shared/i18n/messages'
import type { ChartFinding } from '../clinical/api'
import { useFindingWords } from '../clinical/useFindingWords'
import { alike, itemsFrom, rowsOf, type Chosen, type Row } from './fromRecord'
import { planMessages } from './messages'
import type { Service } from './suggest'
import { useAddBatch } from './useAddBatch'

const OTHER = 'other'

export function FromRecord({ plan, services, open, onChooseTooth, onAdded }: { plan: PlanPageData; services: readonly Service[]; open: readonly ChartFinding[]; onChooseTooth: (code: string) => void; onAdded: (ids: string[]) => void }) {
  const t = useT(planMessages)
  const words = useFindingWords()
  const nameOf = useServiceName()
  const [chosen, setChosen] = useState<Chosen>({})
  /** The line chosen for last: only there is it offered for the others like it. */
  const [last, setLast] = useState<string | null>(null)
  const { add, saving, problem } = useAddBatch(`/plans/${plan.id}`, (ids) => { setChosen({}); onAdded(ids) })

  const rows = rowsOf(services, open)
  const items = itemsFrom(rows, chosen)
  const choose = (row: Row, id: string | undefined) => {
    if (id === OTHER) return onChooseTooth(row.teeth[0] ?? '')
    setChosen({ ...chosen, [row.key]: id })
    setLast(row.key)
  }
  if (rows.length === 0) return null

  return (
    <section className="k-from" data-testid="unplanned" aria-label={t('unplannedCount')}>
      <p>{open.length > 1 ? t('manyUnplanned', { n: open.length }) : t('oneUnplanned')}</p>
      <ul>
        {rows.map((row) => {
          const codes = row.teeth.join(', ')
          const same = row.key === last ? alike(rows, row, chosen) : []
          return (
            <li key={row.key} data-testid="unplanned-row">
              <div>
                {row.teeth.map((code) => <button key={code} type="button" className="k-link k-num" aria-label={t('chooseTooth', { code })} onClick={() => onChooseTooth(code)}><b>{code}</b></button>)}
                <span>{[...new Set(row.findings.map((f) => words.state(f)))].join('; ')}</span>
              </div>
              {row.services.length === 0 ? <Button onClick={() => onChooseTooth(row.teeth[0] ?? '')}>{t('findServiceLabel')}</Button> : (
                <div>
                  <Select
                    aria-label={t('serviceFor', { codes })} value={chosen[row.key]} onChange={(id: string | undefined) => choose(row, id)} allowClear showSearch={typedSearch} style={{ width: '100%' }}
                    placeholder={t('chooseService', { n: row.services.length })} popupMatchSelectWidth={false}
                    options={[...row.services.map((s) => ({ value: s.id, label: nameOf(s.name, s.nameVi), search: s.code ?? '' })), { value: OTHER, label: t('otherService') }]}
                  />
                  {same.length > 0 && (
                    <button type="button" className="k-link k-sub" onClick={() => setChosen({ ...chosen, ...Object.fromEntries(same.map((x) => [x.key, chosen[row.key]])) })}>
                      {t('sameFor', { codes: same.flatMap((x) => x.teeth).join(', ') })}
                    </button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {problem !== null && <Alert type="error" showIcon title={problem} />}
      <footer><Button type="primary" disabled={items.length === 0} loading={saving} onClick={() => void add(items, plan.doctorUserId)}>{items.length > 1 ? t('addMany', { n: items.length }) : t('addOne')}</Button></footer>
    </section>
  )
}
