import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'

import { piecesOf, type LabProduct } from '../src/features/lab/api'
import { ItemBoxes } from '../src/features/lab/ItemBoxes'
import { givenOf, linesOf, readChosen, unitsOf, writeChosen, type ItemLine, type ServiceLine } from '../src/features/lab/itemLines'
import { setViewRole } from '../src/shared/role/viewRole'

afterEach(() => { cleanup(); setViewRole('Manager') })

const service = (id: string, more: Partial<ServiceLine> = {}): ServiceLine => ({ id, label: `Crown, #${id}`, service: 'Crown', place: `#${id}`, units: 1, per: 'tooth', ...more })
const product = (name: string, unit: string | null, priceVnd: number | null): LabProduct => ({ id: `p-${name}`, name, unit, priceVnd, note: null })
const AN_PHU = { id: 'an-phu', name: 'Labo An Phú', products: [product('Khung liên kết', 'khung', 450_000), product('Attach đơn', 'attach', 250_000), product('Răng sứ Titan', 'răng', 240_000)] }
const BINH_MINH = { id: 'binh-minh', name: 'Labo Bình Minh', products: [product('Attach đơn', 'attach', 275_000)] }
const last = (...prices: Array<[string | null, string | null, number, number | null]>) => ({ sentOn: '2026-12-21', prices: prices.map(([item, unit, units, priceVnd]) => ({ item, unit, units, priceVnd })) })
const said = (s: ServiceLine, lines: ItemLine[], products = AN_PHU.products) => givenOf(s, lines, products).map((g) => [g.item, g.units, g.priceVnd])

describe('what a service is sent with', () => {
  const chosen = readChosen(writeChosen({ lab: 'an-phu', on: [['11', null]] }))
  const filled = (s: ServiceLine, products = AN_PHU.products) => said(s, linesOf(s, chosen, 'an-phu', products), products)

  it("takes last time's items at today's price; one not on the list any more keeps what it cost", () => {
    expect(filled(service('11', { last: last(['khung lien ket', 'khung', 1, 400_000], ['Attach đơn', 'attach', 2, 200_000], ['Ron Attach', 'cái', 2, 80_000]) }))).toEqual([['Khung liên kết', 1, 450_000], ['Attach đơn', 2, 250_000], ['Ron Attach', 2, 80_000]])
    // Older orders name no item: then the price is what there is.
    expect(filled(service('11', { last: last([null, null, 1, 800_000]) }))).toEqual([[null, 1, 800_000]])
    expect(filled(service('11'))).toEqual([[null, 1, null]])
  })

  it('counts the teeth of this bridge for an item by the tooth, and one of anything else', () => {
    const bridge = service('11', { units: 3, last: last(['Răng sứ Titan', 'răng', 5, 1], ['Attach đơn', 'attach', 2, 1]) })
    expect(filled(bridge).map(([, units]) => units)).toEqual([3, 2])
    expect(unitsOf(bridge, { item: 'Khung liên kết', unit: 'khung' })).toBe(1)
    const teeth = ['24', '25', '26'].map((toothCode) => ({ toothCode, role: null }))
    expect(['Bridge', 'MultiTooth', 'Quantity'].map((toothScope) => piecesOf({ toothScope, teeth, quantity: 2 }))).toEqual([3, 1, 2])
  })

  it('at another labo keeps the items that labo has too, at its price; with none of them, what that labo made last time', () => {
    const own: ItemLine[] = [{ item: 'Khung liên kết', unit: 'khung' }, { item: 'Attach đơn', unit: 'attach', units: 2, price: 1 }]
    const at = (lines: ItemLine[]) => said(service('11', { last: last(['Hàm khung', 'khung', 1, 700_000]) }), linesOf(service('11', { last: last(['Hàm khung', 'khung', 1, 700_000]) }), { lab: 'an-phu', on: [['11', lines]] }, 'binh-minh', BINH_MINH.products), BINH_MINH.products)
    expect(at(own)).toEqual([['Attach đơn', 2, 275_000]])
    expect(at(own.slice(0, 1))).toEqual([['Hàm khung', 1, 700_000]])
  })

  it('leaves out a line that says nothing, unless it is the only one', () => {
    expect(said(service('11'), [{ item: 'Khung liên kết', unit: 'khung', price: null }, { item: ' ', unit: null }])).toEqual([['Khung liên kết', 1, null]])
    expect(said(service('11', { units: 3 }), [])).toEqual([[null, 3, null]])
  })
})

function Boxes({ services, lab, ...more }: { services: readonly ServiceLine[]; lab?: typeof AN_PHU | undefined; bare?: boolean; pick?: boolean }) {
  const [value, setValue] = useState('')
  return <><ItemBoxes label="Services" services={services} lab={lab} pick {...more} value={value} onChange={setValue} /><output data-testid="value">{value}</output></>
}
const tick = (name: RegExp) => fireEvent.click(screen.getByRole('checkbox', { name }))
const box = (name: RegExp) => screen.getByRole('spinbutton', { name })
const shown = () => screen.getByRole('group').textContent
const choose = async (of: RegExp, name: string) => {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: of }))
  const found = await screen.findAllByText(name)
  fireEvent.click(found.at(-1) as HTMLElement)
}

describe('the items beside each service', () => {
  it('waits for the labo, then fills in the price from its list; a typed one stays', async () => {
    const { rerender } = render(<Boxes services={[service('11')]} />)
    tick(/#11/)
    expect(shown()).toContain('Choose a lab to write its items and prices')
    rerender(<Boxes services={[service('11')]} lab={AN_PHU} />)
    expect(shown()).toContain('1 without a price')
    await choose(/Lab item for Crown, #11/, 'Attach đơn')
    expect(box(/^Lab price: Crown, #11, Attach đơn/)).toHaveProperty('value', '250.000')
    fireEvent.change(box(/^How many: /), { target: { value: '2' } })
    expect(shown()).toContain('500.000 đ')
    fireEvent.change(box(/^Lab price: /), { target: { value: '200000' } })
    fireEvent.click(screen.getByRole('button', { name: '+ Add an item for this service' }))
    expect(screen.getAllByRole('spinbutton', { name: /^Lab price: / })).toHaveLength(2)
    expect(shown()).toContain('400.000 đ')
    fireEvent.click(screen.getByRole('button', { name: 'Take off: Crown, #11' }))
    expect(screen.getAllByRole('spinbutton', { name: /^Lab price: / })).toHaveLength(1)
  })

  it('an item that is not on the list is typed, and can be added to it; the reception is not asked that', async () => {
    const { rerender } = render(<Boxes services={[service('11')]} lab={AN_PHU} />)
    tick(/#11/)
    await choose(/Lab item for/, 'Something else, not on the price list…')
    fireEvent.change(screen.getByRole('textbox', { name: /^Name of the item for/ }), { target: { value: 'Ron Attach' } })
    tick(/Add to the price list of Labo An Phú/)
    expect(screen.getByTestId('value').textContent).toContain('"item":"Ron Attach"')
    expect(screen.getByTestId('value').textContent).toContain('"keep":true')
    setViewRole('Receptionist')
    rerender(<Boxes services={[service('11')]} lab={AN_PHU} />)
    expect(screen.queryByRole('checkbox', { name: /price list/ })).toBeNull()
  })

  it('a labo without a list has the name typed at once', () => {
    render(<Boxes services={[service('11')]} lab={{ id: 'new', name: 'Labo mới', products: [] }} />)
    tick(/#11/)
    expect(screen.queryByRole('combobox')).toBeNull()
    fireEvent.change(box(/^Lab price: /), { target: { value: '800000' } })
    expect(shown()).toContain('800.000 đ')
  })

  it('copies the items to the same service on other teeth, and to nothing else', () => {
    render(<Boxes services={[service('11'), service('12'), service('21', { service: 'Veneer' })]} lab={{ ...AN_PHU, products: [] }} />)
    for (const name of [/#11/, /#12/, /#21/]) tick(name)
    fireEvent.change(box(/^Lab price: Crown, #11/), { target: { value: '800000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Same for #12' }))
    expect(within(screen.getByRole('group')).getAllByRole('spinbutton', { name: /^Lab price/ }).map((b) => (b as HTMLInputElement).value)).toEqual(['800.000', '800.000', ''])
  })

  it('work made again has one amount for each service, and no items; one already at a labo cannot be chosen', () => {
    const { unmount } = render(<Boxes services={[service('11'), service('12')]} bare pick={false} />)
    fireEvent.change(box(/^Lab price: Crown, #11/), { target: { value: '500000' } })
    expect(screen.queryByRole('spinbutton', { name: /^How many/ })).toBeNull()
    expect(shown()).toContain('1 without a price')
    unmount()
    render(<Boxes services={[service('12', { note: 'Already on an order' })]} lab={AN_PHU} />)
    expect(screen.getByRole('checkbox', { name: /#12/ })).toHaveProperty('disabled', true)
  })
})
