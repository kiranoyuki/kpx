/** Above a patient's clinical record: which one it is, the others to look at, and starting a new one (`decisions.md`, 2026-12-28). */

import { useState } from 'react'
import { Button, Dropdown, Modal } from 'antd'
import { Link, useNavigate } from 'react-router-dom'

import { clinicAt, fullDate } from '../../shared/desk/format'
import { useT } from '../../shared/i18n/messages'
import type { ChartRecord, PatientChart } from './api'
import { recordMessages } from './recordMessages'
import { recordName, recordPath } from './records'

export function RecordRow({ chart, onNew }: { chart: PatientChart; onNew: () => void }) {
  const t = useT(recordMessages)
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const older = chart.records.filter((r) => !r.inUse)
  const reading = older.find((r) => r.id === chart.record?.id)
  const nameOf = (r: ChartRecord) => <b>{t('recordOf', { name: recordName(r.openedAt, chart.records) })}</b>
  const dayOf = (r: ChartRecord) => <span>{t('openedOn', { date: fullDate(clinicAt(r.openedAt).date) })}</span>
  return (
    <div className="k-records">
      <nav aria-label={t('records')}>
        {chart.records.filter((r) => r.inUse).map((r) => (
          <Link key={r.id} to={recordPath(chart.personId)} aria-current={reading === undefined ? 'true' : undefined}>{nameOf(r)}<em>{t('inUse')}</em>{dayOf(r)}</Link>
        ))}
        {older.length > 0 && (
          <Dropdown
            trigger={['click']} autoFocus open={open} onOpenChange={setOpen} classNames={{ root: 'k-olders' }}
            menu={{
              items: older.map((r) => ({ key: r.id, label: <>{nameOf(r)}{dayOf(r)}</> })),
              selectedKeys: reading === undefined ? [] : [reading.id],
              onClick: ({ key }) => void navigate(recordPath(chart.personId, key)),
            }}
          >
            <button type="button" aria-haspopup="menu" aria-expanded={open} aria-current={reading === undefined ? undefined : 'true'}>
              {reading === undefined ? <><b>{t('olders')}</b><span>{t('oldersCount', { n: older.length })}</span></> : <>{nameOf(reading)}<em>{t('older')}</em>{dayOf(reading)}</>}
            </button>
          </Dropdown>
        )}
      </nav>
      <button type="button" className={chart.away === null ? undefined : 'k-due'} onClick={onNew}><span aria-hidden="true">+</span>{t('newRecord')}</button>
    </div>
  )
}

export function OnlyToRead({ personId }: { personId: string }) {
  const t = useT(recordMessages)
  return <div className="k-readonly"><span><b>{t('readingOld')}</b> {t('onlyRead')}</span><Link to={recordPath(personId)}>{t('toInUse')}</Link></div>
}

/** What a new record does to the one in use, said before it is started. With `years` it was asked for by writing on that one after so long. */
export function NewRecordDialog({ names, years, onWrite, onNew, onClose }: { names: { now: string; next: string }; years: number | undefined; onWrite: () => void; onNew: () => void; onClose: () => void }) {
  const t = useT(recordMessages)
  return (
    <Modal open title={years === undefined ? t('newTitle', { name: names.next }) : t('backAfter', { n: years })} onCancel={onClose} footer={null} width={540} className="k-dialog">
      {years !== undefined && <p className="k-intro">{t('newAdvice', { name: names.now })}</p>}
      <div className="k-notice" role="alert"><b>{t('newLocks', { name: names.now })}</b><ul><li>{t('newEmpty')}</li><li>{t('newKeeps')}</li></ul></div>
      <div className="k-row" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
        {years === undefined ? <Button onClick={onClose}>{t('goBack')}</Button> : <Button onClick={onWrite}>{t('writeOn', { name: names.now })}</Button>}
        <Button type="primary" onClick={onNew}>{t('newStart')}</Button>
      </div>
    </Modal>
  )
}
