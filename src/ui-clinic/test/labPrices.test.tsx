import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'

import { PriceBoxes } from '../src/features/lab/PriceBoxes'
import { pricesOf, readChosen, writeChosen, type PriceLine } from '../src/features/lab/prices'

afterEach(cleanup)

const line = (id: string, more: Partial<PriceLine> = {}): PriceLine => ({ id, label: `Crown, #${id}`, service: 'Crown', place: `#${id}`, units: 1, per: 'tooth', ...more })
const last = { priceVnd: 800_000, sentOn: '2026-12-21' }

describe('what is kept of the boxes', () => {
  it('tells a price nobody touched from one typed and one emptied by hand', () => {
    const chosen = readChosen('11,12=500000,13=')
    expect([...chosen]).toEqual([['11', undefined], ['12', 500_000], ['13', null]])
    expect(writeChosen(chosen)).toBe('11,12=500000,13=')
    // Only the untouched one takes what this labo asked last time.
    expect(pricesOf(['11', '12', '13'].map((id) => line(id, { last })), chosen).map((p) => p.priceVnd)).toEqual([800_000, 500_000, null])
    expect([...readChosen(undefined)]).toEqual([])
  })
})

function Boxes({ lines, priced = true }: { lines: readonly PriceLine[]; priced?: boolean }) {
  const [value, setValue] = useState('')
  return <><PriceBoxes label="Services" lines={lines} pick priced={priced} value={value} onChange={setValue} /><output>{value}</output></>
}
const tick = (name: RegExp) => fireEvent.click(screen.getByRole('checkbox', { name }))
const box = (work: string) => screen.getByRole('spinbutton', { name: work })

describe('the price boxes', () => {
  it('fills in the last price of the labo chosen, and follows when another is chosen; a typed one stays', () => {
    const { rerender } = render(<Boxes lines={[line('11', { last }), line('12', { last })]} />)
    tick(/#11/)
    tick(/#12/)
    expect(box('Lab price: Crown, #11')).toHaveProperty('value', '800.000')
    fireEvent.change(box('Lab price: Crown, #12'), { target: { value: '900000' } })
    rerender(<Boxes lines={[line('11', { last: { ...last, priceVnd: 750_000 } }), line('12', { last: { ...last, priceVnd: 750_000 } })]} />)
    expect(box('Lab price: Crown, #11')).toHaveProperty('value', '750.000')
    expect(box('Lab price: Crown, #12')).toHaveProperty('value', '900.000')
    expect(screen.getByRole('group').textContent).toContain('1.650.000 đ')
  })

  it('multiplies the price of one tooth by the teeth of a bridge', () => {
    render(<Boxes lines={[line('24-26', { units: 3 })]} />)
    tick(/#24-26/)
    expect(screen.getByRole('group').textContent).toContain('1 without a price')
    fireEvent.change(box('Lab price of one tooth: Crown, #24-26'), { target: { value: '700000' } })
    expect(screen.getByRole('group').textContent).toContain('× 3 teeth = 2.100.000 đ')
  })

  it('copies a price to the same service on other teeth, and to nothing else', () => {
    render(<Boxes lines={[line('11'), line('12'), line('21', { service: 'Veneer' })]} />)
    for (const name of [/#11/, /#12/, /#21/]) tick(name)
    fireEvent.change(box('Lab price: Crown, #11'), { target: { value: '800000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Same for #12' }))
    expect(screen.getByRole('status').textContent).toBe('11=800000,12=800000,21')
  })

  it('asks the doctor for no price, and one already at a labo cannot be chosen', () => {
    render(<Boxes priced={false} lines={[line('11', { last }), line('12', { note: 'Already on an order' })]} />)
    tick(/#11/)
    expect(screen.queryByRole('spinbutton')).toBeNull()
    expect(screen.getByRole('group').textContent).not.toContain('đ')
    expect(screen.getByRole('checkbox', { name: /#12/ })).toHaveProperty('disabled', true)
  })
})
