/** What a service is for: a box for each condition, ticked by the doctor and by nobody else (`decisions.md`, 2027-01-01). */

import { Checkbox } from 'antd'

import { useT } from '../../shared/i18n/messages'
import type { ChartFinding } from '../clinical/api'
import { useFindingWords } from '../clinical/useFindingWords'
import { planMessages } from './messages'
import type { Choice } from './pick'

interface ForWhatProps {
  choices: readonly Choice[]
  /** The ids of those ticked. */
  asked: readonly string[]
  onAsk: (ids: string[]) => void
  /** The service is for teeth chosen one by one, and there are several. */
  manyTeeth: boolean
}

export function ForWhat({ choices, asked, onAsk, manyTeeth }: ForWhatProps) {
  const t = useT(planMessages)
  const words = useFindingWords()
  if (choices.length === 0) return null
  const teeth = (findings: readonly ChartFinding[]) => [...new Set(findings.map((f) => f.toothCode))].join(', ')
  const say = ({ findings }: Choice): string => {
    const what = findings.length === 1 ? findings.map(words.state).join() : findings[0]?.conditionName ?? ''
    return findings.length === 1 && !manyTeeth ? what : t('whatOn', { what, teeth: teeth(findings) })
  }
  const none = !choices.some((c) => c.findings.some((f) => asked.includes(f.id)))
  return (
    <fieldset className="k-forwhat" data-testid="for-what">
      <legend>{t('forWhat')}</legend>
      <div className="k-row">
        {choices.map((c) => {
          const on = c.findings.filter((f) => asked.includes(f.id))
          const all = on.length === c.findings.length
          const rest = asked.filter((id) => !c.findings.some((f) => f.id === id))
          return (
            <Checkbox key={c.key} checked={all} indeterminate={on.length > 0 && !all} onChange={() => onAsk(all ? rest : [...rest, ...c.findings.map((f) => f.id)])}>
              {say(c)}{on.length > 0 && !all && <span className="k-sub"> {t('onlyTeeth', { teeth: teeth(on) })}</span>}
            </Checkbox>
          )
        })}
      </div>
      {none && <p className="k-sub">{t('forNone')}</p>}
    </fieldset>
  )
}
