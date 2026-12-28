/** Where files can be let go, or pasted: a part of the page, or a window. */

import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'

const dialogOf = (at: EventTarget | null): Element | null => (at instanceof Element ? at.closest('[role=dialog]') : null)

/** `says`: shown over it while files are held above. Without `onFiles` nothing is taken, but a file let go still never replaces the page. */
export function DropArea({ says, onFiles, children }: { says?: string; onFiles: ((files: File[]) => void) | undefined; children: ReactNode }) {
  const area = useRef<HTMLDivElement>(null)
  const [over, setOver] = useState(false)
  const take = useEffectEvent((files: File[]) => { if (files.length > 0) onFiles?.(files) })

  useEffect(() => {
    const here = (e: Event): boolean => e.target instanceof Node && area.current?.contains(e.target) === true
    const hasFiles = (e: DragEvent): boolean => e.dataTransfer?.types.includes('Files') === true
    const drag = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      setOver(here(e))
    }
    const leave = (e: DragEvent) => { if (e.relatedTarget === null) setOver(false) }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      setOver(false)
      if (here(e)) take([...(e.dataTransfer?.files ?? [])])
    }
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])]
      const into = dialogOf(e.target)
      // Not into another window; and words copied from Word or Excel bring a picture of themselves along.
      if (files.length === 0 || (into !== null && into !== dialogOf(area.current)) || e.clipboardData?.types.includes('text/plain') === true) return
      e.preventDefault()
      take(files)
    }
    document.addEventListener('dragover', drag)
    document.addEventListener('dragleave', leave)
    document.addEventListener('drop', drop)
    document.addEventListener('paste', paste)
    return () => {
      document.removeEventListener('dragover', drag)
      document.removeEventListener('dragleave', leave)
      document.removeEventListener('drop', drop)
      document.removeEventListener('paste', paste)
    }
  }, [])

  const shown = over && onFiles !== undefined
  return (
    <div ref={area} className={`k-drop${shown ? ' k-over' : ''}`}>
      {children}
      {shown && says !== undefined && <div className="k-dropsays"><span>{says}</span></div>}
    </div>
  )
}
