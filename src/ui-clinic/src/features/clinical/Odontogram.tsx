/** The teeth, whole mouth: colour is the tooth's condition, a bar underneath is work in the plan being read. */

import { useEffect, useRef } from 'react'

import { useT } from '../../shared/i18n/messages'
import type { PatientChart } from './api'
import { recordMessages } from './recordMessages'
import { isCurrent, JAWS, toothLook } from './teeth'
import { useFindingWords } from './useFindingWords'

const LOOKS = ['care', 'watch', 'fixed', 'gone'] as const

export function Odontogram({ chart, planned, selected, milk, onPick }: {
  chart: PatientChart
  /** Teeth the open plan works on; undefined when no plan is being read. */
  planned?: ReadonlySet<string> | undefined
  /** The tooth being read, or every tooth chosen to work on. */
  selected: string | readonly string[] | undefined
  milk: boolean
  /** Absent: the chart only shows. */
  onPick?: ((toothCode: string) => void) | undefined
}) {
  const t = useT(recordMessages)
  const words = useFindingWords()
  const jaws = useRef<HTMLDivElement>(null)
  const many = typeof selected === 'object'
  // On a phone the mouth is wider than the screen: bring the tooth being read into view.
  useEffect(() => {
    if (many) return
    const box = jaws.current
    const on = box?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (box && on) box.scrollLeft += on.getBoundingClientRect().left - box.getBoundingClientRect().left - (box.clientWidth - on.offsetWidth) / 2
  }, [selected, milk, many])

  const jaw = (codes: readonly string[]) => (
    <div key={codes[0]} className={codes.length === 10 ? 'k-jaw k-milk' : 'k-jaw'}>
      {codes.map((code) => {
        const here = chart.findings.filter((f) => f.toothCode === code && isCurrent(f))
        const mine = planned?.has(code) === true
        return (
          <button
            key={code} type="button" className={`${toothLook(chart, code)}${mine ? ' k-planned' : ''}`} aria-pressed={many ? selected.includes(code) : code === selected} disabled={onPick === undefined} onClick={() => onPick?.(code)}
            aria-label={[t('tooth', { code }), ...here.map((f) => words.state(f)), ...(mine ? [t('inPlan')] : [])].join(', ')}
          >
            {code}<small>{here.find((f) => f.surfaces !== null)?.surfaces}</small>
          </button>
        )
      })}
    </div>
  )
  return (
    <div className="k-pad k-stack">
      <div className={`k-scroll k-jaws${many ? ' k-many' : ''}`} ref={jaws} role="group" aria-label={t('chart')}>
        {[JAWS.upper, ...(milk ? [JAWS.upperMilk, JAWS.lowerMilk] : []), JAWS.lower].map(jaw)}
      </div>
      <p className="k-legend">
        {LOOKS.map((l) => <span key={l}><i className={`k-${l}`} />{t(`legend.${l}`)}</span>)}
        {planned !== undefined && <span><i className="k-planned" />{t('legend.planned')}</span>}
      </p>
    </div>
  )
}
