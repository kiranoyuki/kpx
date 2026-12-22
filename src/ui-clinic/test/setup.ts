import '@testing-library/jest-dom/vitest'
import { setLanguage } from '../src/shared/i18n/language'

// The app opens in Vietnamese; the tests read the English wording unless they switch.
setLanguage('en')

// jsdom has neither; AntD's form grid and selects ask for both.
window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addListener: () => undefined, removeListener: () => undefined, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia
globalThis.ResizeObserver ??= class { observe() { /* nothing resizes in jsdom */ } unobserve() { /* same */ } disconnect() { /* same */ } }
