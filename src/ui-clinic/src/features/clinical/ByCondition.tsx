/** "Bệnh lý": the same lines read the other way round, each condition with the teeth that have it. */

import { useT } from '../../shared/i18n/messages'
import type { ChartFinding } from './api'
import { recordMessages } from './recordMessages'
import { byPlace } from './teeth'
import { Badge } from './ToothDrawing'
import { useConditionTypes } from './useConditionTypes'

export function ByCondition({ lines, onPick }: { lines: readonly ChartFinding[]; onPick?: ((toothCode: string) => void) | undefined }) {
  const t = useT(recordMessages)
  const types = useConditionTypes()
  const sorted = [...lines].sort(byPlace)
  return (
    <div className="k-scroll">
      <table className="k-lines">
        <thead><tr><th>{t('state')}</th><th>{t('col.tooth')}</th></tr></thead>
        <tbody>
          {[...types.values()].filter((type) => sorted.some((f) => f.conditionType === type.value)).map((type) => (
            <tr key={type.value} data-testid="by-condition">
              <td><Badge type={type} /> {type.name}</td>
              <td>
                <div className="k-chips">
                  {sorted.filter((f) => f.conditionType === type.value).map((f) => {
                    const said = [f.toothCode, f.decayLevel === null ? null : `S${String(f.decayLevel)}`, f.surfaces, f.grade === null ? null : `(${String(f.grade)})`].filter(Boolean).join(' ')
                    return onPick === undefined ? <span key={f.id}>{said}</span> : <button key={f.id} type="button" onClick={() => onPick(f.toothCode)}>{said}</button>
                  })}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function ByTabs({ by, onChange }: { by: 'tooth' | 'condition'; onChange: (by: 'tooth' | 'condition') => void }) {
  const t = useT(recordMessages)
  return (
    <div className="k-tabs" style={{ margin: 0 }}>
      {(['tooth', 'condition'] as const).map((x) => <button key={x} type="button" aria-pressed={by === x} onClick={() => onChange(x)}>{t(`by.${x}`)}</button>)}
    </div>
  )
}
