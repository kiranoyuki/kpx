/** "Bảng giá": Quản lý types what each service costs, many at a time, and saves them from one day on. */

import { App, Button, DatePicker, Input, Modal, Select } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import dayjs from 'dayjs'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { send, useClinic } from '../../shared/desk/api'
import { dayMonth, fullDate } from '../../shared/desk/format'
import { useLeaveGuard } from '../../shared/desk/leaving'
import { Empty, PageHead, Waiting } from '../../shared/desk/parts'
import { refusalText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import { priceMessages } from './messages'
import { PriceHistory } from './PriceHistory'
import { PriceRow } from './PriceRow'
import { ALL, changeDrafts, countOf, sameNames, shownOf, useDrafts, waitingOf, type PricedService, type PriceList, type Show } from './prices'
import { useServiceForms } from './useServiceForms'

const SHOWS: readonly Show[] = ['all', 'none', 'has', 'off']

export function PricesPage() {
  const t = useT(priceMessages)
  const query = useClinic<PriceList>('/prices')
  return (
    <div className="k-prices">
      {query.data === undefined ? <><PageHead title={t('title')} sub={t('sub')} /><Waiting query={query} /></> : <Prices list={query.data} />}
    </div>
  )
}

function Prices({ list }: { list: PriceList }) {
  const { today, groups, services } = list
  const t = useT(priceMessages)
  const { message, modal } = App.useApp()
  const queryClient = useQueryClient()
  const [at, setAt] = useState<{ group: string; show: Show; typed: string }>({ group: ALL, show: 'all', typed: '' })
  const drafts = useDrafts()
  /** The first day the typed prices count; null is today. */
  const [from, setFrom] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [asked, setAsked] = useState<{ go: () => void } | null>(null)
  const [history, setHistory] = useState<PricedService | null>(null)
  /** The service just added or changed. It is shown until something else is looked at: a new one in its group, a changed one wherever it now is. */
  const [saved, setSaved] = useState<{ service: string; added: boolean } | null>(null)
  const fresh = saved?.service ?? null
  const look = (next: Partial<typeof at>) => { setSaved(null); setAt({ ...at, ...next }) }
  const forms = useServiceForms(list, (now) => { if ('service' in now) setSaved(now); else look({ group: now.group, show: 'all', typed: '' }) })
  // The rows are drawn once and kept: the window they open is this moment's.
  const edit = useRef(forms.editService)
  useEffect(() => { edit.current = forms.editService })
  const onEdit = useCallback((s: PricedService) => edit.current(s), [])

  const waiting = waitingOf(drafts, services)
  const n = waiting.length
  useLeaveGuard(n > 0, (go) => setAsked({ go }))

  const save = async (): Promise<boolean> => {
    setSaving(true)
    setProblem(null)
    try {
      await send('/prices', { effectiveFrom: from, prices: waiting })
      await queryClient.invalidateQueries()
      // Anything typed again meanwhile still waits.
      changeDrafts((was) => Object.fromEntries(Object.entries(was).filter(([id, typed]) => waiting.every((p) => p.serviceId !== id || p.unitPriceVnd !== typed))))
      setFrom(null)
      void message.success(from === null ? t('saved', { n }) : t('savedFrom', { n, day: fullDate(from) }))
      return true
    } catch (error) {
      setProblem(refusalText(error))
      return false
    } finally {
      setSaving(false)
    }
  }
  const drop = () => { changeDrafts(() => ({})); setProblem(null) }
  const leave = (go: () => void) => { setAsked(null); go() }

  const same = useMemo(() => sameNames(services), [services])
  const own = groups.find((g) => g.id === at.group)
  // A group taken off the list leaves all of them.
  if (at.group !== ALL && own === undefined) setAt({ ...at, group: ALL })
  const nameOf = (group: string) => groups.find((g) => g.id === group)?.name ?? ''
  const searching = at.typed.trim() !== ''
  const shown = shownOf(services, groups.map((g) => g.id), at)
  const counts = countOf(services)
  const moved = services.find((s) => s.id === fresh)
  if (moved !== undefined && (!shown.includes(moved) || (saved?.added === true && (searching || at.group !== moved.group)))) setAt({ group: moved.group, show: moved.isActive ? 'all' : 'off', typed: '' })
  // The last stopped one is in use again: there is no such list any more.
  if (at.show === 'off' && counts.off === 0) setAt({ ...at, show: 'all' })
  const many = searching || at.group === ALL
  const none = searching ? t('noMatch', { typed: at.typed.trim() }) : at.show === 'none' ? t('nothingNone') : at.show === 'has' ? t('nothingHas') : at.show === 'off' ? t('nothingOff') : t('nothing')
  const groupButton = (group: string, name: string, inGroup: readonly PricedService[]) => (
    <button key={group} type="button" aria-pressed={!searching && at.group === group} onClick={() => { look({ group, typed: '' }); window.scrollTo({ top: 0 }) }}>
      <span>{name}</span> <small>{countOf(inGroup).has}/{countOf(inGroup).all}</small>
    </button>
  )

  return (
    <>
      <PageHead title={t('title')} sub={t('sub')}><Button type="primary" onClick={() => forms.addService(searching || at.group === ALL ? undefined : at.group)}>{t('add')}</Button></PageHead>
      <div className="k-findrow">
        <Input type="search" className="k-search k-long" value={at.typed} onChange={(e) => look({ typed: e.target.value })} placeholder={t('find')} aria-label={t('find')} />
        <div className="k-whoshow" role="group" aria-label={t('filter')}>
          {SHOWS.filter((show) => show !== 'off' || counts.off > 0).map((show) => <button key={show} type="button" aria-pressed={at.show === show} onClick={() => look({ show })}>{t(`show.${show}`)} <span className="k-num">{counts[show]}</span></button>)}
        </div>
      </div>
      <div className="k-pricegrid">
        <div className="k-svcgroups" role="group" aria-label={t('groups')}>
          {groupButton(ALL, t('all'), services)}
          <hr />
          {groups.map(({ id, name }) => groupButton(id, name, services.filter((s) => s.group === id)))}
          <hr />
          <button type="button" className="k-plus" onClick={forms.addGroup}>+ {t('group.add')}</button>
        </div>
        <section className="k-sheet">
          {!many && own !== undefined && <header><h2>{own.name}</h2><button type="button" className="k-link k-sub" onClick={() => forms.editGroup(own)}>{t('group.edit')}</button></header>}
          {shown.length === 0 ? <Empty>{none}{!many && at.show === 'all' && <div style={{ marginTop: 12 }}><Button onClick={() => forms.addService(at.group)}>{t('addHere')}</Button></div>}</Empty> : (
            <table className="k-pricetable">
              <thead><tr><th>{t('col.service')}</th><th>{t('col.per')}</th><th className="k-r">{t('col.price')}</th><th className="k-r">{t('col.vat')}</th><th><span className="k-sr">{t('col.more')}</span></th></tr></thead>
              <tbody>
                {shown.map((s, i) => (
                  <Fragment key={s.id}>
                    {many && s.group !== shown[i - 1]?.group && <tr className="k-pricegroup"><th colSpan={5} scope="rowgroup">{nameOf(s.group)}</th></tr>}
                    <PriceRow service={s} typed={drafts[s.id]} sameAs={same.get(s.id)} fresh={s.id === fresh} onEdit={onEdit} onHistory={setHistory} />
                  </Fragment>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
      {n > 0 && (
        <div className="k-savebar" role="region" aria-label={t('waiting', { n })}>
          <b>{t('waiting', { n })}</b>
          {problem !== null && <span className="k-bad" role="alert">{problem}</span>}
          <label>
            {t('from')}
            <Select
              aria-label={t('from')} value={from === null ? 'today' : 'later'} style={{ minWidth: 150 }}
              onChange={(when) => setFrom(when === 'today' ? null : dayjs(today).add(1, 'month').startOf('month').format('YYYY-MM-DD'))}
              options={[{ value: 'today', label: t('today', { day: dayMonth(today) }) }, { value: 'later', label: t('later') }]}
            />
          </label>
          {from !== null && <DatePicker aria-label={t('firstDay')} format="DD/MM/YYYY" allowClear={false} minDate={dayjs(today)} value={dayjs(from)} onChange={(day) => setFrom(day?.format('YYYY-MM-DD') ?? null)} />}
          <Button onClick={() => modal.confirm({ title: t('dropTitle', { n }), content: t('dropWhy'), okText: t('drop'), cancelText: t('dropNo'), onOk: drop })}>{t('drop')}</Button>
          <Button type="primary" loading={saving} onClick={() => void save()}>{t('save', { n })}</Button>
        </div>
      )}
      {asked !== null && (
        <Modal
          open className="k k-dialog" title={t('leaveTitle', { n })} onCancel={() => setAsked(null)}
          footer={<>
            <Button onClick={() => setAsked(null)}>{t('stay')}</Button>
            <Button danger onClick={() => { drop(); leave(asked.go) }}>{t('leaveDrop')}</Button>
            <Button type="primary" loading={saving} onClick={() => void save().then((saved) => { if (saved) leave(asked.go); else setAsked(null) })}>{t('leaveSave')}</Button>
          </>}
        >
          <p>{t('leaveWhy')}</p>
        </Modal>
      )}
      {history !== null && <PriceHistory service={history} onClose={() => setHistory(null)} />}
    </>
  )
}
