/** The windows behind "Bảng giá": add and change a service or a group, stop a service and use it again. */

import { App } from 'antd'
import { useQueryClient } from '@tanstack/react-query'

import { send } from '../../shared/desk/api'
import { text, useAsk, type Field, type Values } from '../../shared/desk/entry'
import { plain } from '../../shared/desk/format'
import { refusalText } from '../../shared/forms/fieldErrors'
import { useT } from '../../shared/i18n/messages'
import { priceMessages } from './messages'
import { changeDrafts, without, type PricedService, type PriceList, type ServiceGroup } from './prices'

const SCOPES = ['SingleTooth', 'Bridge', 'MultiTooth', 'Arch', 'Sextant', 'Area', 'FullMouth', 'Quantity'] as const
/** What work in one of the clinic's own groups usually leaves on the tooth. */
const USUAL: Readonly<Record<string, string>> = { Filling: 'FilledHere', Endodontic: 'RootCanalHere', Extraction: 'Extracted' }
const NEW_GROUP = '+'
const NOTHING = 'None'

/** Khám và tư vấn is counted on no teeth at all, which is once like the whole mouth. */
const scopeOf = (s: PricedService): string => (s.toothScope === 'None' ? 'FullMouth' : s.toothScope)

/** `onSaved` is told which service or group to show once the list has it. */
export function useServiceForms({ groups, services, nextCode, leaves }: PriceList, onSaved: (saved: { service: string; added: boolean } | { group: string }) => void) {
  const t = useT(priceMessages)
  const ask = useAsk()
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const nameOf = (s: PricedService) => [s.name, s.code].filter(Boolean).join(', ')

  const nameHint = (typed: string, s?: PricedService): string | undefined => {
    const same = services.filter((x) => x.isActive && x.id !== s?.id && plain(x.name.trim()) === plain(typed.trim()))
    if (same.length > 0) return t('form.same', { codes: same.map((x) => x.code ?? x.name).join(', ') })
    return s?.isUsed === true && typed.trim() !== s.name ? t('form.renames') : undefined
  }

  const fields = (v: Values, s?: PricedService, group?: string): Field[] => {
    const scope = text(v['toothScope']) ?? (s === undefined ? 'SingleTooth' : scopeOf(s))
    // Named as the API names them, so a refusal lands on its field.
    return ([
      { kind: 'text', name: 'name', label: t('form.name'), value: s?.name, hint: nameHint(text(v['name']) ?? s?.name ?? '', s), warns: true },
      { kind: 'select', name: 'groupId', label: t('form.group'), half: true, blank: t('form.chooseGroup'), value: s?.group ?? group, options: [{ value: NEW_GROUP, label: t('form.newGroup') }, ...groups.map((g) => ({ value: g.id, label: g.name }))] },
      { kind: 'text', name: 'code', label: t('form.code'), half: true, value: s === undefined ? nextCode : s.code, optional: s?.code === null, hint: s === undefined ? t('form.nextCode') : undefined },
      v['groupId'] === NEW_GROUP && { kind: 'text', name: 'newGroup', label: t('form.newGroupName') },
      {
        kind: 'pick', name: 'toothScope', label: t('col.per'), value: scope, disabled: s?.isUsed === true,
        options: SCOPES.map((value) => ({ value, label: t(`how.${value}`) })), hint: s?.isUsed === true ? t('form.locked') : t.value('howWhy', scope),
      },
      (scope === 'SingleTooth' || scope === 'MultiTooth') && {
        kind: 'select', name: 'leaves', label: t('form.leaves'), value: s === undefined ? (USUAL[group ?? ''] ?? NOTHING) : (s.leaves ?? NOTHING),
        options: [{ value: NOTHING, label: t('form.leavesNothing') }, ...leaves.map((c) => ({ value: c.code, label: c.name }))],
      },
      s === undefined && { kind: 'money', name: 'unitPriceVnd', label: t('col.price'), optional: true },
      { kind: 'check', name: 'isSpecial', label: t('form.special'), value: s?.isSpecial ?? false },
    ] satisfies Array<Field | false>).filter((f) => f !== false)
  }

  const facts = (v: Values) => ({
    name: v['name'], code: text(v['code']) ?? null, isSpecial: v['isSpecial'] === true,
    leaves: v['leaves'] === undefined || v['leaves'] === NOTHING ? null : v['leaves'],
    group: v['groupId'] === NEW_GROUP ? { newGroup: v['newGroup'] } : { groupId: v['groupId'] },
  })

  /** Presses that need no more than a yes, or not even that. */
  const act = async (path: string, done: string) => {
    try {
      await send(path)
      await queryClient.invalidateQueries()
      void message.success(done)
    } catch (error) {
      void message.error(refusalText(error))
    }
  }

  const stop = (s: PricedService) => ask({
    title: t('stop.title'), danger: true, ok: t('stop.ok'), done: t('stop.done'), fields: [],
    intro: <>{nameOf(s)}. {t('stop.why')}{s.onPatientSite && ` ${t('stop.site')}`} {t('stop.back')}</>,
    submit: async () => { await send(`/services/${s.id}/stop`); if (!s.isUsed) changeDrafts((was) => without(was, s.id)) },
  })
  const remove = (s: PricedService) => ask({
    title: t('remove.title'), danger: true, ok: t('remove.ok'), done: t('remove.done'), fields: [], intro: `${nameOf(s)}. ${t('remove.why')}`,
    submit: async () => { await send(`/services/${s.id}/remove`); changeDrafts((was) => without(was, s.id)) },
  })

  return {
    addService: (group?: string) => {
      // Filled in from the group, until somebody says otherwise.
      let chosen = false
      ask({
        title: t('add'), ok: t('add'), done: t('form.added'), intro: t('form.addIntro'), fields: (v) => fields(v, undefined, group),
        onChange: (changed, v, set) => {
          if ('leaves' in changed) chosen = true
          if ('groupId' in changed && !chosen) set({ leaves: USUAL[text(v['groupId']) ?? ''] ?? NOTHING })
        },
        submit: (v) => send('/services', { ...facts(v), toothScope: v['toothScope'], unitPriceVnd: typeof v['unitPriceVnd'] === 'number' ? v['unitPriceVnd'] : null }),
        then: (saved) => onSaved({ service: (saved as { id: string }).id, added: true }),
      })
    },
    editService: (s: PricedService) => ask({
      title: t('form.editTitle'), ok: t('form.save'), done: t('form.saved'), intro: t('form.editIntro'), fields: (v) => fields(v, s),
      submit: (v) => send(`/services/${s.id}`, { ...facts(v), toothScope: v['toothScope'] === scopeOf(s) ? null : v['toothScope'] }),
      then: () => onSaved({ service: s.id, added: false }),
      others: [
        !s.isActive ? { label: t('resume'), danger: false, run: () => void act(`/services/${s.id}/resume`, t('resumed')) }
          : s.isAdded && !s.isUsed ? { label: t('remove.ok'), run: () => remove(s) }
            : { label: t('stop.ok'), run: () => stop(s) },
      ],
    }),
    addGroup: () => ask({
      title: t('group.add'), ok: t('group.add'), done: t('group.added'), intro: t('group.addIntro'), fields: [{ kind: 'text', name: 'name', label: t('group.name') }],
      submit: (v) => send('/service-groups', { name: v['name'] }), then: (saved) => onSaved({ group: (saved as { id: string }).id }),
    }),
    editGroup: (g: ServiceGroup) => ask({
      title: t('group.edit'), ok: t('form.save'), done: t('group.saved'), intro: t('group.editIntro'), fields: [{ kind: 'text', name: 'name', label: t('group.name'), value: g.name }],
      submit: (v) => send(`/service-groups/${g.id}`, { name: v['name'] }),
      others: services.some((s) => s.group === g.id) ? [] : [{ label: t('group.remove'), run: () => void act(`/service-groups/${g.id}/remove`, t('group.removed')) }],
    }),
  }
}
