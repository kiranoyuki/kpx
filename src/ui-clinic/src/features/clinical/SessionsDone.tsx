/** Every session done, the latest first, with its note and what was used. */

import { Link } from 'react-router-dom'

import { clinicAt } from '../../shared/desk/format'
import { Empty, Sheet, When, Whos } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import type { PatientChart } from './api'
import { recordMessages } from './recordMessages'
import { useRecordForms } from './useRecordForms'

/** `planId`: the plan being looked at, whose name is not repeated. */
export function SessionsDone({ chart, planId }: { chart: PatientChart; planId?: string | undefined }) {
  const t = useT(recordMessages)
  const forms = useRecordForms(chart)
  const done = chart.procedures
    .flatMap((p) => p.sessions.flatMap((s) => (s.completedAt === null ? [] : [{ p, s, at: s.completedAt }])))
    .sort((a, b) => b.at.localeCompare(a.at) || b.s.sessionNumber - a.s.sessionNumber)
  return (
    <Sheet title={t('sessions')}>
      {done.length === 0 ? <Empty>{t('noSessions')}</Empty> : (
        <ul className="k-list">
          {done.map(({ p, s, at }) => (
            <li key={s.id} data-testid="session-done">
              <div>
                <b>{forms.fullName(p)}</b>{p.plannedSessions > 1 && <span className="k-dim">, {t('nth', { n: s.sessionNumber, total: p.plannedSessions })}</span>}
                <div className="k-row k-sub" style={{ gap: '4px 12px' }}>
                  <When {...clinicAt(at)} />
                  <Whos people={[{ role: 'Doctor', name: s.performedByName }, ...(s.assistantName === null ? [] : [{ role: 'Assistant' as const, name: s.assistantName }])]} />
                  {p.planId !== planId && <Link to={`/plans/${p.planId}`}>{p.planTitle}</Link>}
                </div>
                <p style={{ marginTop: 4 }}>{s.progressNote ?? <span className="k-dim">{t('noNote')}</span>} {s.lastEntry?.action === 'Corrected' && <span className="k-flag">{t('corrected')}</span>}</p>
                {/* Stock is drawn for the item, not one session: said once, on its latest. */}
                {p.materials.length > 0 && done.find((x) => x.p.id === p.id)?.s.id === s.id && <div className="k-sub">{t('materials', { list: p.materials.map((m) => `${String(m.quantity)} ${m.unit} ${m.item}`).join(', ') })}</div>}
              </div>
              <div className="k-row">
                <button type="button" className="k-link k-sub" onClick={() => forms.note(p, s)}>{t('editNote')}</button>
                <button type="button" className="k-link k-sub" onClick={() => void forms.material(p)}>{t('addMaterial')}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}
