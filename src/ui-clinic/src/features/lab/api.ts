/** Work made by an outside labo: what the API says of it, and what follows from that alone. */

import { useClinic } from '../../shared/desk/api'

export interface Lab {
  id: string
  name: string
  phone: string | null
}

/** A line of a labo's own price list. `priceVnd` null: not written down yet. */
export interface LabProduct {
  id: string
  name: string
  unit: string | null
  priceVnd: number | null
  note: string | null
}

/** `open`: its orders still to be finished. Until then the labo cannot be deleted. */
export interface LabPriceList extends Lab {
  open: number
  products: LabProduct[]
}

export interface LabOrderItem {
  id: string
  service: string
  serviceVi: string | null
  material: string | null
  toothScope: string
  area: string | null
  quantity: number
  teeth: Array<{ toothCode: string; role: string | null }>
}

/** One item for one service, with its number and the price of one. Null: not known yet. */
export interface TripPrice {
  procedureId: string
  item: string | null
  unit: string | null
  units: number
  priceVnd: number | null
}

/** `addToList`: put it on the labo's own list as well. */
export interface GivenPrice extends TripPrice {
  addToList: boolean
}

/** What a service was sent with the last time. */
export interface LastLines {
  sentOn: string
  prices: Array<Omit<TripPrice, 'procedureId'>>
}

/** For each service of a plan, the last time at each labo; `units` are the teeth of a bridge. */
export interface LastPrices {
  services: Array<{ procedureId: string; units: number; last: Array<LastLines & { labId: string }> }>
}

export interface LabTrip {
  number: number
  reason: string
  instructions: string | null
  sentOn: string
  dueOn: string
  returnedOn: string | null
  prices: TripPrice[]
  /** What is written down so far; `notWritten` counts the items still without a price. */
  costVnd: number
  notWritten: number
}

export interface LabOrder {
  id: string
  planId: string
  plan: string
  planStatus: string
  personId: string
  patient: string
  /** Who leads the plan: the likeliest one to have fitted it. */
  doctorUserId: string
  lab: Lab
  shade: string | null
  items: LabOrderItem[]
  /** Late is still at the labo, past the day it named. */
  state: 'Late' | 'Out' | 'Back' | 'Fitted' | 'Cancelled'
  daysLate: number
  trips: LabTrip[]
  costVnd: number
  notWritten: number
  fittedOn: string | null
  cancelReason: string | null
  /** While it is open: when the patient comes next, clinic time. */
  nextVisit: string | null
  nextVisitId: string | null
  /** They come before the labo delivers. */
  missesVisit: boolean
}

export interface LabOrderList {
  orders: LabOrder[]
  page: number
  perPage: number
  total: number
  /** What the search leaves in each; `open` and `late` are of all orders. */
  counts: { open: number; done: number }
  open: number
  late: number
}

export interface LabCosts extends Lab {
  /** Deleted since; it is here for what was sent there in the span. */
  removed: boolean
  /** Orders there now, whatever the span; `late` is part of `held`. */
  held: number
  late: number
  /** Trips in the span that were its own mistake. */
  redone: number
  costVnd: number
  notWritten: number
  trips: Array<{ orderId: string; planId: string; personId: string; patient: string; items: LabOrderItem[]; number: number; reason: string; sentOn: string; prices: TripPrice[]; costVnd: number; notWritten: number }>
}

/** A visit ahead, clinic time, and the service it was booked for, when it was booked for one. */
export interface VisitAhead {
  at: string
  procedureId: string | null
}

/** One plan's, or one patient's. */
export const useLabOrders = (of: { planId: string } | { personId: string }) =>
  useClinic<{ orders: LabOrder[] }>('planId' in of ? `/plans/${of.planId}/lab-orders` : `/patients/${of.personId}/lab-orders`)
/** Everything not fitted yet, whoever's it is. */
export const useOpenOrders = () => useClinic<LabOrderList>('/lab-orders')
export const useLabs = () => useClinic<{ labs: Lab[] }>('/labs')

export const isOpenOrder = (o: LabOrder): boolean => ['Late', 'Out', 'Back'].includes(o.state)
/** Worth a line for each item: one is named, there is more than one, or its price is multiplied. */
export const inLines = (t: Pick<LabTrip, 'prices' | 'costVnd' | 'notWritten'>): boolean =>
  t.costVnd + t.notWritten > 0 && (t.prices.length > 1 || t.prices.some((p) => p.units > 1 || p.item !== null))
/** Going on after a try-in is part of the first cost, and a labo mends its own mistake for nothing. */
export const mayCost = (t: LabTrip): boolean => t.reason === 'First' || t.reason === 'ClinicFault'
/** What an item by the tooth is counted by the first time: the teeth of a bridge. Work by the piece counts its pieces. */
export const piecesOf = (i: Pick<LabOrderItem, 'toothScope' | 'quantity' | 'teeth'>): number =>
  Math.max(1, i.toothScope === 'Bridge' ? i.teeth.length : i.toothScope === 'Quantity' ? i.quantity : 1)
/** Every order has a first trip. */
export const lastTrip = (o: LabOrder): LabTrip => o.trips.at(-1) as LabTrip
