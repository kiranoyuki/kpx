/**
 * Asking before something typed and not saved is left behind: by a link, by
 * changing the role or signing out, or by closing the tab, where the browser
 * asks in its own words. Its Back button cannot be held up, so what is typed has
 * to live outside the page that is left.
 */

import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'

type Ask = (go: () => void) => void
let ask: Ask | null = null

/** Goes, or lets the open page ask first and go then. */
export function leaving(go: () => void): void {
  if (ask === null) go()
  else ask(go)
}

/** A click that would open another page of the app in this tab, and where to. */
function placeOf(e: MouseEvent): string | null {
  const link = e.target instanceof Element ? e.target.closest('a') : null
  if (link === null || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null
  if (link.origin !== window.location.origin || link.pathname === window.location.pathname || !['', '_self'].includes(link.target)) return null
  return link.pathname + link.search + link.hash
}

export function useLeaveGuard(waiting: boolean, onLeave: Ask): void {
  const navigate = useNavigate()
  const latest = useRef(onLeave)
  useEffect(() => { latest.current = onLeave })
  useEffect(() => {
    if (!waiting) return
    const mine: Ask = (go) => latest.current(go)
    const closing = (e: BeforeUnloadEvent) => e.preventDefault()
    const pressed = (e: MouseEvent) => {
      const to = placeOf(e)
      if (to === null) return
      e.preventDefault()
      e.stopPropagation()
      mine(() => void navigate(to))
    }
    ask = mine
    window.addEventListener('beforeunload', closing)
    document.addEventListener('click', pressed, true)
    return () => {
      if (ask === mine) ask = null
      window.removeEventListener('beforeunload', closing)
      document.removeEventListener('click', pressed, true)
    }
  }, [waiting, navigate])
}
