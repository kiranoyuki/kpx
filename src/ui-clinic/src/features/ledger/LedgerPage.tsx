/** "Sổ ghi nhận": everything done in the clinic and who it is recorded for. */

import { Button, Select } from 'antd'
import { useState } from 'react'

import { useClinic, usePeople, type LedgerEntry, type Role } from '../../shared/desk/api'
import { plain } from '../../shared/desk/format'
import { deskMessages } from '../../shared/desk/messages'
import { PageHead, Sheet, Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { useSeesMoney } from '../../shared/role/viewRole'
import { LedgerList } from './LedgerList'
import { ledgerMessages } from './messages'

const ROLES: readonly Role[] = ['Doctor', 'Assistant', 'Receptionist', 'Accountant', 'Patient', 'Manager']
const PAGE = 40

export function LedgerPage() {
  const t = useT(ledgerMessages)
  const d = useT(deskMessages)
  const people = usePeople()
  const seesMoney = useSeesMoney()
  const [role, setRole] = useState<Role | ''>('')
  const [person, setPerson] = useState<string>()
  const [limit, setLimit] = useState(PAGE)
  const filter = new URLSearchParams({ limit: String(limit), ...(role === '' ? {} : { role }), ...(person === undefined ? {} : { byUserId: person }) })
  const query = useClinic<{ entries: LedgerEntry[]; total: number }>(`/ledger?${filter.toString()}`)
  const left = (query.data?.total ?? 0) - (query.data?.entries.length ?? 0)
  return (
    <>
      <PageHead title={t('title')} sub={t('sub')} />
      <div className="k-tabs">
        {(['', ...ROLES] as const).map((r) => (
          <button key={r} type="button" aria-pressed={role === r} onClick={() => { setRole(r); setLimit(PAGE) }}>{r === '' ? t('everything') : d.value('role', r)}</button>
        ))}
      </div>
      <div style={{ marginBottom: 14 }}>
        <Select
          className="k-search" aria-label={t('byPerson')} placeholder={t('everyone')} allowClear value={person ?? null} onChange={(v: string | null) => { setPerson(v ?? undefined); setLimit(PAGE) }}
          showSearch={{ filterOption: (typed, o) => plain(String(o?.label ?? '')).includes(plain(typed)) }}
          options={people.map((p) => ({ value: p.userId, label: `${p.name}, ${d.value('role', p.role)}` }))}
        />
      </div>
      {query.data === undefined ? <Waiting query={query} /> : <Sheet><LedgerList entries={query.data.entries} none={t('noMatch')} /></Sheet>}
      {left > 0 && <p style={{ marginTop: 12 }}><Button onClick={() => setLimit((n) => Math.min(n + PAGE, 1000))}>{seesMoney ? t('more', { n: left }) : t('older')}</Button></p>}
    </>
  )
}
