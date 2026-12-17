import enUS from 'antd/locale/en_US'
import viVN from 'antd/locale/vi_VN'

import type { Language } from '../shared/i18n/language'

/** AntD's own text (empty states, pickers, pagination) for each app language. */
export const ANTD_LOCALES = { en: enUS, vi: viVN } as const satisfies Record<Language, unknown>
