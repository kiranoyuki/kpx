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
  selected: string | undefined
  milk: boolean
  onPick: (toothCode: string) => void
}) {
  const t = useT(recordMessages)
  const words = useFindingWords()
  const jaws = useRef<HTMLDivElement>(null)
  // On a phone the mouth is wider than the screen: bring the chosen tooth into view.
  useEffect(() => {
    const box = jaws.current
    const on = box?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (box && on) box.scrollLeft += on.getBoundingClientRect().left - box.getBoundingClientRect().left - (box.clientWidth - on.offsetWidth) / 2
  }, [selected, milk])

  const jaw = (codes: readonly string[]) => (
    <div key={codes[0]} className={codes.length === 10 ? 'k-jaw k-milk' : 'k-jaw'}>
      {codes.map((code) => {
        const here = chart.findings.filter((f) => f.toothCode === code && isCurrent(f))
        const mine = planned?.has(code) === true
        return (
          <button
            key={code} type="button" className={`${toothLook(chart, code)}${mine ? ' k-planned' : ''}`} aria-pressed={code === selected} onClick={() => onPick(code)}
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
      <div className="k-scroll k-jaws" ref={jaws} role="group" aria-label={t('chart')}>
        {[JAWS.upper, ...(milk ? [JAWS.upperMilk, JAWS.lowerMilk] : []), JAWS.lower].map(jaw)}
      </div>
      <p className="k-legend">
        {LOOKS.map((l) => <span key={l}><i className={`k-${l}`} />{t(`legend.${l}`)}</span>)}
        {planned !== undefined && <span><i className="k-planned" />{t('legend.planned')}</span>}
      </p>
    </div>
  )
}
