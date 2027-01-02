/** "Các labo và chi phí": what each labo has, how often it had to redo work, and what it costs over any span of days. */

import { Button, DatePicker } from 'antd'
import dayjs from 'dayjs'
import { Fragment, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { useClinic } from '../../shared/desk/api'
import { dayOf, money, phoneOf, todayHere } from '../../shared/desk/format'
import { Empty, PatientLink, Sheet, Waiting } from '../../shared/desk/parts'
import { useT } from '../../shared/i18n/messages'
import { inLines, type LabCosts } from './api'
import { Cost, PriceLine } from './Cost'
import { labMessages } from './messages'
import { isReversed, shortcuts, spanAt, spanWords, type Span } from './span'
import { useLabForms } from './useLabForms'
import { useLabWords } from './useLabWords'

export function LabCostsView() {
  const t = useT(labMessages)
  const [params, setParams] = useSearchParams()
  const span = spanAt(params, todayHere())
  const show = (next: Span) => setParams({ from: next.from, to: next.to }, { replace: true })
  const known = Object.entries(shortcuts(todayHere())) as Array<[keyof ReturnType<typeof shortcuts>, Span]>
  const side = (which: 'from' | 'to') => (
    <label>
      {t(which)}
      <DatePicker
        aria-label={t(which)} format="DD/MM/YYYY" allowClear value={span[which] === '' ? null : dayjs(span[which])} style={{ width: 150 }}
        onChange={(d: dayjs.Dayjs | null) => show({ ...span, [which]: d === null ? '' : d.format('YYYY-MM-DD') })}
      />
    </label>
  )
  return (
    <>
      <div className="k-findrow">
        <div className="k-whoshow" role="group" aria-label={t('spans')}>
          {known.map(([key, s]) => <button key={key} type="button" aria-pressed={span.from === s.from && span.to === s.to} onClick={() => show(s)}>{t(`span.${key}`)}</button>)}
        </div>
        <div className="k-range">{side('from')}{side('to')}</div>
      </div>
      {isReversed(span) ? <p className="k-notice">{t('reversed')}</p> : <LabList span={span} />}
    </>
  )
}

function LabList({ span }: { span: Span }) {
  const t = useT(labMessages)
  const forms = useLabForms()
  const words = useLabWords()
  const [opened, setOpened] = useState<readonly string[]>([])
  const query = useClinic<{ labs: LabCosts[]; totalVnd: number; notWritten: number }>(`/labs/costs?${new URLSearchParams({ from: span.from, to: span.to }).toString()}`)
  if (query.data === undefined) return <Waiting query={query} />
  const { labs, totalVnd, notWritten } = query.data
  const { key, ...days } = spanWords(span)
  const when = t(key, days)
  const toggle = (id: string) => setOpened((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
  const cost = (vnd: number, blank: number) => <><b className="k-num">{money(vnd)}</b>{blank > 0 && <div><span className="k-flag">{t('notWritten', { n: blank })}</span></div>}</>
  return (
    <Sheet title={<>{t('labs')} <span className="k-dim">{labs.length}</span></>} extra={<Button onClick={() => forms.saveLab()}>{t('addLab')}</Button>}>
      {labs.length === 0 ? <Empty>{t('noLabs')}</Empty> : (
        <>
          <p className="k-sub" style={{ padding: '12px 16px 0' }}>{t('costsSub', { when })}</p>
          <div className="k-scroll">
            <table className="k-labcosts">
              <thead><tr><th>{t('lab')}</th><th className="k-r">{t('held')}</th><th className="k-r">{t('lateCol')}</th><th className="k-r">{t('redone')}</th><th className="k-r">{t('cost')}</th><th><span className="k-sr">{t('change')}</span></th></tr></thead>
              <tbody>
                {labs.map((lab) => (
                  <Fragment key={lab.id}>
                    {/* The arrow is the button; the rest of the row is a larger place to press, except its other button. */}
                    <tr data-testid="lab-costs" className="k-opens" onClick={(e) => { if ((e.target as Element).closest('.k-link') === null) toggle(lab.id) }}>
                      <td>
                        <button type="button" className="k-arrow" aria-expanded={opened.includes(lab.id)} aria-label={t('tripsOf', { lab: lab.name })} />
                        <b>{lab.name}</b>{lab.removed && <span className="k-dim"> {t('labDeleted')}</span>}{lab.phone !== null && <div className="k-sub k-num">{phoneOf(lab.phone)}</div>}
                      </td>
                      <td className="k-r k-num" data-label={t('held')}>{lab.held}</td>
                      <td className={`k-r k-num${lab.late > 0 ? ' k-bad' : ''}`} data-label={t('lateCol')}>{lab.late}</td>
                      <td className="k-r k-num" data-label={t('redone')}>{lab.redone}</td>
                      <td className="k-r" data-label={t('cost')}>{cost(lab.costVnd, lab.notWritten)}</td>
                      <td className="k-r">{!lab.removed && <button type="button" className="k-link k-sub" aria-label={t('editLabOf', { lab: lab.name })} onClick={() => forms.saveLab(lab)}>{t('change')}</button>}</td>
                    </tr>
                    {opened.includes(lab.id) && (
                      <tr className="k-under">
                        <td colSpan={6}>
                          {lab.trips.length === 0 ? <Empty>{t('nothingSent', { when })}</Empty> : (
                            <ul className="k-list">
                              {lab.trips.map((x) => (
                                <li key={`${x.orderId}-${String(x.number)}`}>
                                  <div>
                                    <b><PatientLink id={x.personId} name={x.patient} /></b> <Link to={`/plans/${x.planId}`}>{words.itemsWords(x.items)}</Link>
                                    <div className="k-sub">{t('sentAt', { date: dayOf(x.sentOn) })}{x.number > 1 && `. ${t('trip', { n: x.number, why: t.value('why', x.reason) })}`}</div>
                                  </div>
                                  <Cost of={x} />
                                  {inLines(x) && <div className="k-eachprices">{x.prices.map((p) => <PriceLine key={p.procedureId} price={p} items={x.items} />)}</div>}
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
                <tr className="k-labtotal"><td colSpan={4}><b>{t('total', { when })}</b></td><td className="k-r">{cost(totalVnd, notWritten)}</td><td /></tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </Sheet>
  )
}
