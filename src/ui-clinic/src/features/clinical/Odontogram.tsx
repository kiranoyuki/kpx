/** The teeth, whole mouth: each drawn with what is on it. A bar beside a tooth is work in the plan being read. */

import { useEffect, useRef } from 'react'

import { useT } from '../../shared/i18n/messages'
import type { PatientChart } from './api'
import { recordMessages } from './recordMessages'
import { drawnAs, isCurrent, JAWS, toothLook } from './teeth'
import { ToothArt, ToothBadges, ToothRing } from './ToothDrawing'
import { useConditionTypes } from './useConditionTypes'
import { useFindingWords } from './useFindingWords'

const LOOKS = ['care', 'watch', 'fixed', 'noted', 'gone'] as const

export function Odontogram({ chart, planned, anyPlan = false, selected, milk, onPick, onFace }: {
  chart: PatientChart
  /** Teeth the open plan works on; undefined when no plan is being read. */
  planned?: ReadonlySet<string> | undefined
  /** They are the teeth of every open plan, as on the patient's page, not of the one being read. */
  anyPlan?: boolean | undefined
  /** The tooth being read, or every tooth chosen to work on. */
  selected: string | readonly string[] | undefined
  milk: boolean
  /** Absent: the chart only shows. */
  onPick?: ((toothCode: string) => void) | undefined
  /** Given while a condition is put on surfaces: which part of the ring was pressed. */
  onFace?: ((toothCode: string, surface: string) => void) | undefined
}) {
  const t = useT(recordMessages)
  const words = useFindingWords()
  const types = useConditionTypes()
  const jaws = useRef<HTMLDivElement>(null)
  const many = typeof selected === 'object'
  // Where the mouth is wider than the screen: bring the tooth being read into view.
  useEffect(() => {
    if (many) return
    const box = jaws.current
    const on = box?.querySelector<HTMLElement>('.k-on')
    if (box && on) box.scrollLeft += on.getBoundingClientRect().left - box.getBoundingClientRect().left - (box.clientWidth - on.offsetWidth) / 2
  }, [selected, milk, many])

  const tooth = (code: string) => {
    const here = chart.findings.filter((f) => f.toothCode === code && isCurrent(f))
    const marks = here.map((f) => ({ ...f, layer: drawnAs(chart, f) }))
    const mine = planned?.has(code) === true
    const on = many ? selected.includes(code) : code === selected
    const look = ['k-t', '3478'.includes(code.charAt(0)) && 'k-lower', toothLook(chart, code), mine && 'k-planned', on && 'k-on'].filter(Boolean).join(' ')
    return (
      // The number is the button; the drawing around it only makes it easier to hit.
      <div key={code} className={look} onClick={onPick === undefined ? undefined : () => onPick(code)}>
        <ToothBadges marks={marks} types={types} />
        <ToothArt code={code} marks={marks} types={types} />
        <button
          type="button" aria-pressed={on} disabled={onPick === undefined}
          aria-label={[t('tooth', { code }), ...here.map((f) => words.state(f)), ...(mine ? [t(anyPlan ? 'served' : 'inPlan')] : [])].join(', ')}
        >
          {code}
        </button>
        <ToothRing code={code} marks={marks} types={types} onFace={onFace === undefined ? undefined : (surface) => onFace(code, surface)} />
      </div>
    )
  }
  return (
    <div className="k-pad k-stack">
      <div className={`k-scroll k-jaws${onPick === undefined ? '' : ' k-live'}${onFace === undefined ? '' : ' k-faces'}`} ref={jaws} role="group" aria-label={t('chart')}>
        {[JAWS.upper, ...(milk ? [JAWS.upperMilk, JAWS.lowerMilk] : []), JAWS.lower].map((codes) => (
          <div key={codes[0]} className={codes.length === 10 ? 'k-jaw k-milk' : 'k-jaw'}>{codes.map(tooth)}</div>
        ))}
      </div>
      <p className="k-legend">
        {LOOKS.map((l) => <span key={l}><i className={`k-${l}`} />{t(`legend.${l}`)}</span>)}
        {planned !== undefined && <span><i className="k-planned" />{t(anyPlan ? 'legend.served' : 'legend.planned')}</span>}
      </p>
    </div>
  )
}
