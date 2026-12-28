import { useEffect, useRef, type PointerEvent } from 'react'

import { useSay } from './words'

/** What is kept, whatever screen it was signed on: big enough to read, small enough to send. */
const WIDTH = 600

/** A box to sign in with a finger, a pen or the mouse. Gives a PNG, or nothing once cleared. */
export function SignaturePad({ clearedTimes, onChange }: { clearedTimes: number; onChange: (png: string) => void }) {
  const say = useSay()
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)

  useEffect(() => {
    const c = canvas.current
    if (c === null) return
    const { width, height } = c.getBoundingClientRect()
    // Setting the size also wipes it.
    c.width = WIDTH
    c.height = width === 0 ? 200 : Math.round((WIDTH * height) / width)
    const pen = c.getContext('2d')
    if (pen === null) return
    pen.lineWidth = Math.max(2.5, (2.5 * WIDTH) / (width || WIDTH))
    pen.lineCap = 'round'
    pen.lineJoin = 'round'
    pen.strokeStyle = '#1c2733'
  }, [clearedTimes])

  const at = (e: PointerEvent<HTMLCanvasElement>): [number, number] => {
    const box = e.currentTarget.getBoundingClientRect()
    return [((e.clientX - box.left) * e.currentTarget.width) / box.width, ((e.clientY - box.top) * e.currentTarget.height) / box.height]
  }
  const start = (e: PointerEvent<HTMLCanvasElement>) => {
    drawing.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    const pen = e.currentTarget.getContext('2d')
    pen?.beginPath()
    pen?.moveTo(...at(e))
  }
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return
    const pen = e.currentTarget.getContext('2d')
    pen?.lineTo(...at(e))
    pen?.stroke()
  }
  const end = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return
    drawing.current = false
    onChange(e.currentTarget.toDataURL('image/png'))
  }
  return <canvas ref={canvas} className="w-pad" role="img" aria-label={say.signBox} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />
}
