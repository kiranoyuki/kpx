/**
 * One tooth as the chart draws it: the letters of what is on it, the tooth
 * itself, and the ring of its five surfaces. What to draw for a condition is
 * `condition_type.drawing`; its colour is what it means for the tooth.
 */

import type { ReactNode } from 'react'

import { useT } from '../../shared/i18n/messages'
import type { ChartFinding, ConditionType, Layer } from './api'
import { DECAY } from './conditions'
import { recordMessages } from './recordMessages'
import { isMilk } from './teeth'

export type Mark = Pick<ChartFinding, 'conditionType' | 'surfaces' | 'decayLevel' | 'grade' | 'layer'>

const isLower = (code: string): boolean => '3478'.includes(code.charAt(0))
/** On the reader's left: the patient's right side. */
const isLeft = (code: string): boolean => '1458'.includes(code.charAt(0))

/* Drawn once, for an upper tooth of the patient's right side with its root up;
 * the others are that one mirrored, so mesial stays towards the midline. */
interface Shape { root: string; crown: string; canals: string; apex: [number, number] }
const MOLAR = 'M7 36C12 31 28 31 33 36C37 43 36 53 33 57C29 60 26 56 23 57C21 58 19 58 17 57C14 56 11 60 7 57C4 53 3 43 7 36Z'
const INCISOR: Shape = { root: 'M14 35C14 18 17 4 20 4C23 4 26 18 26 35Z', crown: 'M12 34C16 31 24 31 28 34C30 42 31 52 30 58C27 60 13 60 10 58C9 52 10 42 12 34Z', canals: 'M20 34V10', apex: [20, 5] }
const CANINE: Shape = { root: 'M14 35C14 16 17 1 20 1C23 1 26 16 26 35Z', crown: 'M12 34C16 31 24 31 28 34C31 42 31 49 29 52L21 59.5Q20 60.4 19 59.5L11 52C9 49 9 42 12 34Z', canals: 'M20 34V8', apex: [20, 3] }
const PREMOLAR: Shape = { root: 'M13 35C12 20 14 6 17.5 6C20 6 20 14 20 18C20 14 21 6 23 6C26 6 28 20 27 35Z', crown: 'M11 35C15 31 25 31 29 35C32 43 31 52 28 56C25 59 22 56 20 56C18 56 15 59 12 56C9 52 8 43 11 35Z', canals: 'M17.5 34V12M23 34V12', apex: [17.5, 7] }
const UPPER_MOLAR: Shape = { root: 'M8 36C5 22 6 8 9 6C12 5 13 18 15 26C16 16 18 4 20 4C22 4 24 16 25 26C27 18 28 5 31 6C34 8 35 22 32 36Z', crown: MOLAR, canals: 'M10 34V12M20 34V10M30 34V12', apex: [9, 7] }
const LOWER_MOLAR: Shape = { root: 'M8 36C5 20 7 5 11 5C16 5 16 20 20 24C24 20 24 5 29 5C33 5 35 20 32 36Z', crown: MOLAR, canals: 'M11 34V11M29 34V11', apex: [11, 6] }

function shapeOf(code: string): Shape {
  const position = Number(code.charAt(1))
  if (position < 3) return INCISOR
  if (position === 3) return CANINE
  // A milk tooth in fourth or fifth place is a molar.
  if (position < 6 && !isMilk(code)) return PREMOLAR
  return isLower(code) ? LOWER_MOLAR : UPPER_MOLAR
}

const LINES: Readonly<Record<string, string>> = {
  Screw: 'M20 34V10M14 30H26M14 25H26M15 20H25M16 15H24', Gum: 'M5 24Q20 16 35 24', Pocket: 'M3 30L9 20L14 31M26 31L31 20L37 30',
  Crack: 'M7 44L16 41L19 48L27 45L34 51', Split: 'M21 58L18 51L23 46L19 39L21 34',
}
const HEAVY: Readonly<Record<string, string>> = {
  Post: 'M20 42V20', Neck: 'M12 38Q20 33 28 38', Wear: 'M10 50H30M20 48V36', Bridge: 'M0 47H40', GapOne: 'M38 34V58', GapBoth: 'M2 34V58M38 34V58',
  Cross: 'M9 14L31 52M31 14L9 52', Slash: 'M33 8L7 56',
}
const ARROWS: Readonly<Record<string, string>> = {
  ArrowBuccal: 'M12 36V15M6 21L12 14L18 21', ArrowLingual: 'M12 15V36M6 30L12 37L18 30', ArrowMesial: 'M8 45H31M25 39L32 45L25 51', ArrowDistal: 'M32 45H9M15 39L8 45L15 51',
  TurnMesial: 'M20 21C27 16 34 19 34 28M29.5 24L34 29.5L38 24', TurnDistal: 'M36 22C30 16 22 18 22 28M17.8 24L22 29.5L26.5 24',
}

export function ToothArt({ code, marks, types }: { code: string; marks: readonly Mark[]; types: ReadonlyMap<string, ConditionType> }) {
  const shape = shapeOf(code)
  const drawn = marks.flatMap((m) => { const d = types.get(m.conditionType)?.drawing ?? null; return d === null ? [] : [{ drawing: d, tone: `k-l-${m.layer}` }] })
  const toneOf = (...drawings: string[]) => drawn.find((d) => drawings.includes(d.drawing))?.tone
  const root = toneOf('Root')
  const faded = marks.some((m) => m.layer === 'Gone') && !marks.some((m) => m.layer === 'Fixed')
  const flips = [isLower(code) && 'translate(0 62) scale(1 -1)', !isLeft(code) && 'translate(40 0) scale(-1 1)'].filter(Boolean).join(' ')
  return (
    <svg className={`k-art${faded ? ' k-faded' : ''}`} viewBox="0 0 40 62" aria-hidden="true">
      <g {...(flips === '' ? {} : { transform: flips })}>
        <path className={`k-root ${root ?? ''}`} d={shape.root} />
        {/* A tooth that is only a root has its crown sketched where it was. */}
        <path className={`k-crown ${root !== undefined ? 'k-lost' : (toneOf('Crown', 'Bridge') ?? '')}`} d={shape.crown} />
        {drawn.map(({ drawing, tone }, i) => {
          const line = drawing === 'Canal' ? shape.canals : LINES[drawing]
          if (line !== undefined) return <path key={i} className={`k-line ${tone}`} d={line} />
          if (HEAVY[drawing] !== undefined) return <path key={i} className={`k-line k-heavy ${tone}`} d={HEAVY[drawing]} />
          if (ARROWS[drawing] !== undefined) return <g key={i}><path className="k-halo" d={ARROWS[drawing]} /><path className={`k-line k-arrow ${tone}`} d={ARROWS[drawing]} /></g>
          if (drawing === 'Calculus') return <path key={i} className={`k-line k-dots ${tone}`} d="M9 37Q20 31 31 37" />
          if (drawing === 'Apex') return <circle key={i} className={`k-line ${tone}`} cx={shape.apex[0]} cy={shape.apex[1]} r="4" />
          if (drawing === 'Cusp') return <circle key={i} className="k-cusp" cx="26" cy="51" r="4" />
          return null
        })}
      </g>
    </svg>
  )
}

type Side = 'top' | 'right' | 'bottom' | 'left'
const SIDES: Readonly<Record<Side, string>> = {
  top: 'M6.6 6.6A19 19 0 0 1 33.4 6.6L26.4 13.6A9 9 0 0 0 13.6 13.6Z', right: 'M33.4 6.6A19 19 0 0 1 33.4 33.4L26.4 26.4A9 9 0 0 0 26.4 13.6Z',
  bottom: 'M33.4 33.4A19 19 0 0 1 6.6 33.4L13.6 26.4A9 9 0 0 0 26.4 26.4Z', left: 'M6.6 33.4A19 19 0 0 1 6.6 6.6L13.6 13.6A9 9 0 0 0 13.6 26.4Z',
}
/** Outside faces away from the bite line, mesial towards the midline. The biting surface is O at the back and I in front. */
const surfaceAt = (code: string): Record<Side | 'middle', string> => ({
  top: isLower(code) ? 'L' : 'B', bottom: isLower(code) ? 'B' : 'L', left: isLeft(code) ? 'D' : 'M', right: isLeft(code) ? 'M' : 'D', middle: Number(code.charAt(1)) < 4 ? 'I' : 'O',
})
const RANK: Readonly<Record<Layer, number>> = { Care: 4, Watch: 3, Fixed: 2, Note: 1, Gone: 0 }

export function ToothRing({ code, marks, types, onFace, alone = false }: {
  code: string
  marks: readonly Mark[]
  types: ReadonlyMap<string, ConditionType>
  /** Absent: the ring only shows. */
  onFace?: ((surface: string) => void) | undefined
  /** In a form rather than on the chart: each surface is reached and ticked by keyboard too. */
  alone?: boolean
}) {
  const t = useT(recordMessages)
  const at = surfaceAt(code)
  const whole = marks.find((m) => types.get(m.conditionType)?.drawing === 'Ring')
  const face = (where: Side | 'middle') => {
    const surface = at[where]
    const on = marks.filter((m) => m.surfaces?.includes(surface) === true).sort((a, b) => RANK[b.layer] - RANK[a.layer])[0]
    const tone = on ?? whole
    const props = {
      className: tone === undefined ? undefined : `k-l-${tone.layer}`, 'data-surface': surface,
      ...(onFace === undefined ? {} : {
        onClick: (e: { stopPropagation: () => void }) => { e.stopPropagation(); onFace(surface) },
        role: alone ? 'checkbox' : 'button', 'aria-label': t('surfaceOf', { code, surface: t.value('surface', surface).toLowerCase() }),
        ...(alone ? {
          'aria-checked': on !== undefined, tabIndex: 0,
          onKeyDown: (e: { key: string; preventDefault: () => void }) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onFace(surface) } },
        } : {}),
      }),
    }
    const said = <title>{t('surfaceOf', { code, surface: t.value('surface', surface).toLowerCase() })}</title>
    return where === 'middle' ? <circle key={where} cx="20" cy="20" r="9" {...props}>{said}</circle> : <path key={where} d={SIDES[where]} {...props}>{said}</path>
  }
  return (
    <svg className="k-ring" viewBox="0 0 40 40" {...(onFace === undefined ? { 'aria-hidden': true } : { role: 'group', 'aria-label': t('surfacesOf', { code }) })}>
      {(['top', 'right', 'bottom', 'left', 'middle'] as const).map(face)}
    </svg>
  )
}

const SMALL_ARROWS: Readonly<Record<string, string>> = {
  ArrowBuccal: 'M8 13V3M4 7L8 3L12 7', ArrowLingual: 'M8 3V13M4 9L8 13L12 9', ArrowMesial: 'M3 8H13M9 4L13 8L9 12', ArrowDistal: 'M13 8H3M7 4L3 8L7 12',
  TurnMesial: 'M3 11C3 5 9 3 12 7M12 3V7.5H7.5', TurnDistal: 'M13 11C13 5 7 3 4 7M4 3V7.5H8.5',
}
/** A condition's letters, or its arrow, in the colour of what it means. */
export function Badge({ type, layer = type.layer, children }: { type: ConditionType; layer?: Layer; children?: ReactNode }) {
  const arrow = SMALL_ARROWS[type.drawing ?? '']
  return <i className={`k-badge k-l-${layer}`}>{arrow === undefined ? (children ?? type.badge) : <svg viewBox="0 0 16 16" aria-hidden="true"><path d={arrow} /></svg>}</i>
}

const SHOWN = 2
/** The first few, beside the tooth. An arrow is drawn on the tooth itself, and plain decay shows on the ring. */
export function ToothBadges({ marks, types }: { marks: readonly Mark[]; types: ReadonlyMap<string, ConditionType> }) {
  const list = marks.flatMap((m) => {
    const type = types.get(m.conditionType)
    if (type === undefined || type.badge === null || (m.conditionType === DECAY && m.decayLevel === null)) return []
    return [{ type, layer: m.layer, text: m.conditionType === DECAY ? `S${String(m.decayLevel)}` : `${type.badge}${String(m.grade ?? '')}` }]
  })
  return (
    <span className="k-badges" aria-hidden="true">
      {list.slice(0, SHOWN).map((b, i) => <Badge key={i} type={b.type} layer={b.layer}>{b.text}</Badge>)}
      {list.length > SHOWN && <span>+{list.length - SHOWN}</span>}
    </span>
  )
}
