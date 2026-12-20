import '@testing-library/jest-dom/vitest'

// jsdom has no matchMedia; AntD's responsive menu asks for it on first render.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false, media: query, onchange: null,
    addListener: () => undefined, removeListener: () => undefined,
    addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => false,
  }),
})

// Nor ResizeObserver, which the horizontal menu uses to fold overflowing items.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
