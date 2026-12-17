import { Segmented } from 'antd'

import { setLanguage, useLanguage, type Language } from '../i18n/language'
import { useT } from '../i18n/messages'
import { switcherMessages } from './messages'

/**
 * The English / Vietnamese toggle in the header.
 *
 * Each option names its language in that language, so someone who reads only
 * one of them can still find their way back.
 */
export function LanguageSwitcher() {
  const language = useLanguage()
  const t = useT(switcherMessages)

  return (
    <Segmented<Language>
      aria-label={t('language.label')}
      data-testid="language-switcher"
      size="small"
      value={language}
      onChange={setLanguage}
      options={[
        { value: 'en', label: 'English' },
        { value: 'vi', label: 'Tiếng Việt' },
      ]}
    />
  )
}
