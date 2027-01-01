/** A box for each condition, ticked by the doctor: what a service is for, and what is over once it is done (`decisions.md`, 2027-01-01). */

import { Checkbox } from 'antd'

import { useT } from '../../shared/i18n/messages'
import type { ChartFinding } from './api'
import { recordMessages } from './recordMessages'
import { byName, type Choice, type Ending } from './teeth'
import { useFindingWords } from './useFindingWords'

interface ConditionTicksProps {
  legend: string
  choices: readonly Choice[]
  /** The ids of those ticked. */
  ticked: readonly string[]
  onTick: (ids: string[]) => void
  /** Each box says its tooth. */
  manyTeeth: boolean
  /** Said under the boxes. */
  hint: string | undefined
  testId: string
}

export function ConditionTicks({ legend, choices, ticked, onTick, manyTeeth, hint, testId }: ConditionTicksProps) {
  const t = useT(recordMessages)
  const words = useFindingWords()
  if (choices.length === 0) return null
  const teeth = (findings: readonly ChartFinding[]) => [...new Set(findings.map((f) => f.toothCode))].join(', ')
  const say = ({ findings }: Choice): string => {
    const what = findings.length === 1 ? findings.map(words.state).join() : findings[0]?.conditionName ?? ''
    return findings.length === 1 && !manyTeeth ? what : t('whatOn', { what, teeth: teeth(findings) })
  }
  return (
    <fieldset className="k-ticks" data-testid={testId}>
      <legend>{legend}</legend>
      <div className="k-row">
        {choices.map((c) => {
          const on = c.findings.filter((f) => ticked.includes(f.id))
          const all = on.length === c.findings.length
          const rest = ticked.filter((id) => !c.findings.some((f) => f.id === id))
          return (
            <Checkbox key={c.key} checked={all} indeterminate={on.length > 0 && !all} onChange={() => onTick(all ? rest : [...rest, ...c.findings.map((f) => f.id)])}>
              {say(c)}{on.length > 0 && !all && <span className="k-sub"> {t('onlyTeeth', { teeth: teeth(on) })}</span>}
            </Checkbox>
          )
        })}
      </div>
      {hint !== undefined && <p className="k-sub">{hint}</p>}
    </fieldset>
  )
}

/** More than these, and they are ticked by condition: the tartar of a whole mouth. */
const ONE_BY_ONE = 8

interface OverTicksProps {
  endings: readonly Ending[]
  /** The ids of those that are over, as one text: what a form keeps. */
  value?: string
  onChange?: (ids: string) => void
}

/** "Đã xử lý xong": when a service is finished, the doctor says which of its conditions are over. */
export function OverTicks({ endings, value = '', onChange }: OverTicksProps) {
  const t = useT(recordMessages)
  const findings = endings.map((e) => e.finding)
  const ticked = value.split(',').filter((id) => id !== '')
  return (
    <ConditionTicks
      legend={t('isOver')} testId="is-over" ticked={ticked} onTick={(ids) => onChange?.(ids.join())}
      choices={findings.length > ONE_BY_ONE ? byName(findings) : findings.map((f) => ({ key: f.id, findings: [f] }))} manyTeeth={new Set(findings.map((f) => f.toothCode)).size > 1}
      hint={findings.every((f) => ticked.includes(f.id)) ? undefined : t('notOver')}
    />
  )
}
