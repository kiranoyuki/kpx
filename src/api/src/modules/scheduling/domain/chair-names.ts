/** What a chair's name says: the order chairs are listed in, and when two names are the same one. */

import { plain } from '../../../shared/text.js'

const inOrder = new Intl.Collator('vi', { numeric: true })

/** By name, with numbers as they are counted: Ghế 2 comes before Ghế 10. */
export const byChairName = (a: { code: string }, b: { code: string }): number => inOrder.compare(a.code, b.code)

/** However it is typed: "ghe 1" is Ghế 1. */
export const sameChairName = (a: string, b: string): boolean => plain(a) === plain(b)

/** What a removed chair is called once another chair takes its name: names are never shared, and old visits still say one. */
export function nameAfterRemoval(name: string, taken: readonly string[]): string {
  for (let n = 1; ; n += 1) {
    const left = `${name} (đã xoá${n === 1 ? '' : ` ${String(n)}`})`
    if (!taken.some((t) => sameChairName(t, left))) return left
  }
}
