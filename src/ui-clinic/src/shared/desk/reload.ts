/**
 * After something is saved: everything is read again, and the page behind the window
 * shows it at the moment the window closes, all at once. Shown as each answer came in,
 * the page would change piece by piece under a window that is still open.
 */

import { notifyManager, type QueryClient } from '@tanstack/react-query'
import { flushSync } from 'react-dom'

type Show = () => void
let held: Show[] | null = null
notifyManager.setScheduler((show) => { if (held === null) setTimeout(show, 0); else held.push(show) })

export async function reloadThen(queryClient: QueryClient, close: () => void): Promise<void> {
  held ??= []
  try {
    await queryClient.invalidateQueries()
  } finally {
    const all = held ?? []
    held = null
    flushSync(() => {
      close()
      for (const show of all) show()
    })
  }
}
