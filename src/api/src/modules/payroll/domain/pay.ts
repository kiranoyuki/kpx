/**
 * What a pay run adds up to (slice S20), from the rows settled into it. Pure.
 *
 * Base pay follows the wage in force on the period's last day: a monthly
 * salary is paid whole, and an hourly wage is paid shift by shift, each at the
 * rate in force on its own day (the seed's mid-August raise), rounded to the
 * đồng per shift. Hours are the shifts' minutes, to two decimals.
 */

export interface Wage {
  wage_type: string
  rate: number
}

export interface PricedShift {
  minutes: number
  /** The hourly rate in force on the shift's day. */
  rate: number
}

export interface Totals {
  hoursWorked: number
  basePayVnd: number
  commissionVnd: number
  creditsVnd: number
  debitsVnd: number
}

export const hoursOf = (shifts: readonly PricedShift[]): number => Math.round((shifts.reduce((s, x) => s + x.minutes, 0) / 60) * 100) / 100

export function basePayOf(wage: Wage | undefined, shifts: readonly PricedShift[]): number {
  if (wage === undefined) return 0
  if (wage.wage_type === 'Monthly') return Number(wage.rate)
  return shifts.reduce((s, x) => s + Math.round((x.minutes / 60) * Number(x.rate)), 0)
}

export const netOf = (t: Totals): number => t.basePayVnd + t.commissionVnd + t.creditsVnd - t.debitsVnd
