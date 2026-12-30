/**
 * How a service is counted, and what it leaves on the tooth chart. Pure.
 *
 * The clinic chooses one thing, "Tính theo"; what the price is multiplied by
 * follows from it.
 *
 * | Tính theo          | tooth scope   | the price is for |
 * |--------------------|---------------|------------------|
 * | Mỗi răng           | `SingleTooth` | each tooth       |
 * | Cầu răng           | `Bridge`      | each tooth of it |
 * | Nhiều răng, một giá| `MultiTooth`  | the whole        |
 * | Mỗi hàm            | `Arch`        | each jaw, which is an item of its own |
 * | Mỗi vùng           | `Sextant`     | each sextant, likewise                |
 * | Mỗi vùng hoặc hàm  | `Area`        | each one chosen, likewise             |
 * | Một lần            | `FullMouth`   | the whole        |
 * | Mỗi cái            | `Quantity`    | each piece       |
 */

export const SCOPES = ['SingleTooth', 'Bridge', 'MultiTooth', 'Arch', 'Sextant', 'Area', 'FullMouth', 'Quantity'] as const
export type Scope = (typeof SCOPES)[number]

/** `service_category.pricing_basis`. */
export const PRICED_BY: Readonly<Record<Scope, 'PerTooth' | 'PerProcedure' | 'PerUnit'>> = {
  SingleTooth: 'PerTooth', Bridge: 'PerTooth', MultiTooth: 'PerProcedure', Arch: 'PerProcedure', Sextant: 'PerProcedure', Area: 'PerProcedure', FullMouth: 'PerProcedure', Quantity: 'PerUnit',
}

/** What finished work can leave on the teeth it was done on (`condition_type.code`). A bridge is not chosen: it is a kind of its own. */
export const LEAVES = ['FilledHere', 'RootCanalHere', 'PostHere', 'Restored', 'Crown', 'PorcelainCrown', 'Veneer', 'Implant', 'Extracted', 'Denture'] as const
export type Leaves = (typeof LEAVES)[number]

/**
 * What a service leaves. It is asked where teeth are chosen; a new bridge leaves
 * a bridge, and work on a jaw or by the piece nothing. A service still counted
 * the way it was keeps what it had: removing a bridge leaves none.
 */
export function leftBy(scope: string, asked: Leaves | null, was?: { scope: string; leaves: string | null }): string | null {
  if (scope === 'SingleTooth' || scope === 'MultiTooth') return asked
  if (was?.scope === scope) return was.leaves
  return scope === 'Bridge' ? 'Bridge' : null
}

/** The next number after the clinic's own last one: SV000350, then SV000351. */
export function nextCode(codes: readonly string[]): string {
  const last = Math.max(0, ...codes.map((code) => Number(/^SV(\d{1,9})$/.exec(code)?.[1] ?? 0)))
  return `SV${String(last + 1).padStart(6, '0')}`
}
