/**
 * The odontogram: all 52 teeth (32 permanent, 20 primary) in FDI order, as the
 * clinician faces the patient — upper right at the top left.
 *
 * Three layers, as `v_tooth_chart` draws them: **findings** to treat (red),
 * **existing** work already in the mouth (blue), and **planned** work as a
 * dashed overlay — drawn, never charted. A finding marked EnteredInError is
 * off the chart (it stays in the record table).
 *
 * Presentational only: clicking a tooth selects it; the page decides the rest.
 */

import { Tooltip, Typography } from 'antd'

import { useT } from '../../shared/i18n/messages'
import type { ChartFinding, ChartProcedureTooth, ChartTooth } from './api'
import { clinicalMessages } from './messages'

const { Text } = Typography

/** FDI rows, each split at the midline: [right half (distal→mesial), left half]. */
const ROWS: Array<{ label: keyof typeof clinicalMessages.en; halves: [number[], number[]] }> = [
  { label: 'chart.upper', halves: [[18, 17, 16, 15, 14, 13, 12, 11], [21, 22, 23, 24, 25, 26, 27, 28]] },
  { label: 'chart.upperPrimary', halves: [[55, 54, 53, 52, 51], [61, 62, 63, 64, 65]] },
  { label: 'chart.lowerPrimary', halves: [[85, 84, 83, 82, 81], [71, 72, 73, 74, 75]] },
  { label: 'chart.lower', halves: [[48, 47, 46, 45, 44, 43, 42, 41], [31, 32, 33, 34, 35, 36, 37, 38]] },
]

const ON_CHART = new Set(['Active', 'Monitoring'])

const CHART_COLORS = {
  finding: { bg: '#fff1f0', border: '#ff4d4f', text: '#a8071a' },
  monitoring: { bg: '#fffbe6', border: '#faad14', text: '#874d00' },
  existing: { bg: '#e6f4ff', border: '#1677ff', text: '#003eb3' },
  missing: { bg: '#f0f0f0', border: '#8c8c8c', text: '#8c8c8c' },
  planned: '#fa8c16',
  plain: { bg: '#ffffff', border: '#d9d9d9', text: '#262626' },
}

export interface ToothChartProps {
  teeth: ChartTooth[]
  findings: ChartFinding[]
  procedureTeeth: ChartProcedureTooth[]
  selected: string | undefined
  onSelect: (code: string) => void
}

function styleFor(findings: ChartFinding[]) {
  if (findings.some((f) => f.conditionType === 'Missing')) return CHART_COLORS.missing
  if (findings.some((f) => f.layer === 'finding' && f.status === 'Active')) return CHART_COLORS.finding
  if (findings.some((f) => f.layer === 'finding')) return CHART_COLORS.monitoring
  if (findings.some((f) => f.layer === 'existing')) return CHART_COLORS.existing
  return CHART_COLORS.plain
}

export function ToothChart({ teeth, findings, procedureTeeth, selected, onSelect }: ToothChartProps) {
  const t = useT(clinicalMessages)
  const known = new Set(teeth.map((tooth) => tooth.code))
  const byTooth = new Map<string, ChartFinding[]>()
  for (const f of findings) {
    if (!ON_CHART.has(f.status)) continue
    byTooth.set(f.toothCode, [...(byTooth.get(f.toothCode) ?? []), f])
  }
  const plannedOn = new Map<string, ChartProcedureTooth[]>()
  for (const p of procedureTeeth) {
    if (!p.planned) continue
    plannedOn.set(p.toothCode, [...(plannedOn.get(p.toothCode) ?? []), p])
  }

  const renderTooth = (n: number) => {
    const code = String(n)
    if (!known.has(code)) return null
    const here = byTooth.get(code) ?? []
    const planned = plannedOn.get(code) ?? []
    const look = styleFor(here)
    const isSelected = selected === code
    const surfaces = here.find((f) => f.surfaces !== null)?.surfaces ?? planned.find((p) => p.surfaces !== null)?.surfaces
    const tip = [
      ...here.map(
        (f) => `${t.value('condition', f.conditionType)}${f.surfaces ? ` ${f.surfaces}` : ''} (${t.value('finding', f.status)})`,
      ),
      ...planned.map(
        (p) =>
          `${t('chart.planned', { service: p.service })}${p.surfaces ? ` ${p.surfaces}` : ''} (${t.value('procedure', p.procedureStatus)})`,
      ),
    ]
    return (
      <Tooltip key={code} title={tip.length === 0 ? t('chart.toothButton', { code }) : tip.join(' · ')}>
        <button
          type="button"
          aria-label={t('chart.toothButton', { code })}
          aria-pressed={isSelected}
          data-layer={here[0]?.layer ?? 'none'}
          data-planned={planned.length > 0}
          onClick={() => onSelect(code)}
          style={{
            width: 36,
            height: n >= 51 && n <= 85 ? 40 : 48,
            borderRadius: 8,
            cursor: 'pointer',
            background: look.bg,
            color: look.text,
            border: `2px ${planned.length > 0 ? 'dashed' : 'solid'} ${planned.length > 0 ? CHART_COLORS.planned : look.border}`,
            outline: isSelected ? '3px solid #722ed1' : 'none',
            outlineOffset: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 0,
            fontWeight: 600,
            fontSize: 13,
            lineHeight: 1.1,
            textDecoration: here.some((f) => f.conditionType === 'Missing') ? 'line-through' : 'none',
          }}
        >
          {code}
          <span style={{ fontSize: 9, fontWeight: 500, minHeight: 10 }}>{surfaces ?? ''}</span>
        </button>
      </Tooltip>
    )
  }

  return (
    <div role="group" aria-label={t('chart.group')} style={{ overflowX: 'auto' }}>
      {ROWS.map((row, i) => (
        <div
          key={row.label}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            marginTop: i === 2 ? 10 : 4,
            paddingTop: i === 2 ? 10 : 0,
            borderTop: i === 2 ? '1px dashed #d9d9d9' : 'none',
          }}
        >
          <Text type="secondary" style={{ width: 92, flexShrink: 0, whiteSpace: 'nowrap', fontSize: 12, textAlign: 'right', marginRight: 8 }}>
            {t(row.label)}
          </Text>
          <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end', width: 8 * 40 }}>
            {row.halves[0].map(renderTooth)}
          </div>
          <div style={{ width: 2, alignSelf: 'stretch', background: '#bfbfbf', margin: '0 6px' }} />
          <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-start', width: 8 * 40 }}>
            {row.halves[1].map(renderTooth)}
          </div>
        </div>
      ))}
    </div>
  )
}

export function ChartLegend() {
  const t = useT(clinicalMessages)
  const swatch = (bg: string, border: string, dashed = false) => (
    <span
      style={{
        display: 'inline-block',
        width: 14,
        height: 14,
        borderRadius: 3,
        background: bg,
        border: `2px ${dashed ? 'dashed' : 'solid'} ${border}`,
        verticalAlign: 'middle',
        marginRight: 6,
      }}
    />
  )
  return (
    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12 }}>
      <span>{swatch(CHART_COLORS.finding.bg, CHART_COLORS.finding.border)}{t('legend.finding')}</span>
      <span>{swatch(CHART_COLORS.monitoring.bg, CHART_COLORS.monitoring.border)}{t('legend.monitoring')}</span>
      <span>{swatch(CHART_COLORS.existing.bg, CHART_COLORS.existing.border)}{t('legend.existing')}</span>
      <span>{swatch(CHART_COLORS.missing.bg, CHART_COLORS.missing.border)}{t('legend.missing')}</span>
      <span>{swatch('#fff', CHART_COLORS.planned, true)}{t('legend.planned')}</span>
    </div>
  )
}
