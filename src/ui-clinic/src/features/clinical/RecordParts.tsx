/** What the clinical record and the exam both say about a condition and its treatment. */

import { Link } from 'react-router-dom'

import { clinicAt } from '../../shared/desk/format'
import { Status, When, Who } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import type { ChartFinding, ChartProcedure, PatientChart } from './api'
import { recordMessages } from './recordMessages'
import { toCheck } from './teeth'

export const SeenBy = ({ finding: f }: { finding: ChartFinding }) => <><When {...clinicAt(f.observedAt)} /><Who role={f.observedByRole} name={f.observedByName} /></>

export function ItemLine({ item, name, chart, planId }: { item: ChartProcedure; name: string; chart: PatientChart; planId: string | undefined }) {
  const t = useT(recordMessages)
  return (
    <>
      <div className={item.status === 'Skipped' ? 'k-strike' : undefined}>{name}</div>
      <div className="k-row k-sub" style={{ gap: '2px 14px' }}>
        <Status of="proc" value={item.status} />
        {item.planId !== planId && <Link to={`/plans/${item.planId}`}>{item.planTitle}</Link>}
        {toCheck(chart, item.id) !== undefined && <Link className="k-flag" to={`/plans/${item.planId}`}>{t('checkService')}</Link>}
      </div>
    </>
  )
}
