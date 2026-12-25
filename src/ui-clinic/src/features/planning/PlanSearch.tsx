import { Input } from 'antd'
import { useEffect, useState } from 'react'

const PAUSE_MS = 250

/** The search box: asks once the typing pauses, and follows the address when that changes by itself. */
export function PlanSearch({ value, label, onSearch }: { value: string; label: string; onSearch: (text: string) => void }) {
  const [typed, setTyped] = useState(value)
  /** What this box last asked for, so its own answer coming back never overwrites newer typing. */
  const [asked, setAsked] = useState(value)
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    setSeen(value)
    if (value !== asked) {
      setAsked(value)
      setTyped(value)
    }
  }
  useEffect(() => {
    const text = typed.trim()
    if (text === asked) return
    const pause = setTimeout(() => { setAsked(text); onSearch(text) }, PAUSE_MS)
    return () => clearTimeout(pause)
  }, [typed, asked, onSearch])
  return <Input className="k-search k-long" type="search" maxLength={100} aria-label={label} placeholder={label} value={typed} onChange={(e) => setTyped(e.target.value)} />
}
