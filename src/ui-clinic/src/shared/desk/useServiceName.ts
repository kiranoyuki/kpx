import { useLanguage } from '../i18n/language'

/** A service by the name the clinic uses in this language. */
export function useServiceName() {
  const language = useLanguage()
  return (en: string | null, vi: string | null): string => (language === 'vi' ? (vi ?? en) : en) ?? ''
}
