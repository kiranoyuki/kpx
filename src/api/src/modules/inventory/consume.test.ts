/**
 * Drawing material and writing lots off (slice S15) on the use cases: a
 * fresh seeded database, the test clock (2026-09-04). Codes only (§8).
 *
 * Seed facts (`0709`, `0409`): Composite A2 has `b-a2-old` (8 left, expires
 * 2026-11-30) and `b-a2-new` (20, 2027-06-30). Lidocaine's `b-lido-s`
 * expires 2026-09-20. `pr-07` (RCT #36) is Scheduled — started; `pr-04`
 * (crown) is only Proposed and `pr-08` only Accepted. `lg-01` is a seed log id.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds, type Ids } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { consumeStock, type ConsumeStockInput } from './consume-stock.js'
import { getMaterials } from './get-materials.js'
import { writeOffLot } from './write-off-lot.js'

const open: TestDatabase[] = []
function database(): TestDatabase {
  const db = createTestDatabase()
  open.push(db)
  return db
}
afterEach(() => {
  for (const db of open.splice(0)) db.close()
})

function refusal(fn: () => unknown): AppError {
  try {
    fn()
  } catch (error) {
    if (AppError.is(error)) return error
    throw error
  }
  throw new Error('expected a refusal, but the command succeeded')
}

const queuedIds = (...queue: string[]): Ids => ({ next: () => queue.shift() ?? 'exhausted' })
const draw = (db: TestDatabase, input: Partial<ConsumeStockInput> = {}, opts: { ids?: Ids; now?: string } = {}) =>
  consumeStock({
    input: { itemId: 'it-comp-a2', batchId: null, quantity: 1, procedureId: 'pr-07', notes: null, ...input },
    tx: db.tx, clock: FixedClock(opts.now ?? TEST_NOW), ids: opts.ids ?? SeqIds('n'), actingUserId: 'u-ast01',
  })
const remaining = (db: TestDatabase, id: string) =>
  (db.sqlite.prepare('SELECT quantity_remaining AS r FROM inventory_batch WHERE id = ?').get(id) as { r: number }).r
const onHand = (db: TestDatabase, id: string) =>
  (db.sqlite.prepare('SELECT quantity_on_hand AS q FROM inventory_item WHERE id = ?').get(id) as { q: number }).q
const logs = (db: TestDatabase) => (db.sqlite.prepare('SELECT count(*) AS n FROM inventory_log').get() as { n: number }).n

describe('draw at the chair', () => {
  it('with no lot named, FEFO picks the oldest usable lot; the procedure lists what it used', () => {
    const db = database()
    expect(draw(db, { quantity: 2, notes: 'Shade A2 on 36.' })).toEqual({ logId: 'n-1', batchId: 'b-a2-old', lotNumber: 'CA2-2405', onHand: 26 })
    expect([remaining(db, 'b-a2-old'), onHand(db, 'it-comp-a2')]).toEqual([6, 26])
    expect(getMaterials(db.tx, 'pr-07').materials).toEqual([
      expect.objectContaining({ item: 'Composite A2', lotNumber: 'CA2-2405', quantity: 2, by: 'Đỗ Văn Nam', notes: 'Shade A2 on 36.' }),
    ])
  })

  it('37: a lot of another item is refused', () => {
    const e = refusal(() => draw(database(), { batchId: 'b-a3' }))
    expect([e.code, e.field]).toEqual(['LOG_BATCH_WRONG_ITEM', 'batchId'])
  })

  it('39: the newer lot is refused while the older one still has stock', () => {
    const db = database()
    const e = refusal(() => draw(db, { batchId: 'b-a2-new' }))
    expect([e.code, e.field, remaining(db, 'b-a2-new')]).toEqual(['FEFO_OLDER_LOT_OPEN', 'batchId', 20])
  })

  it('39: once the older lot is used up, the newer one is next', () => {
    const db = database()
    const ids = SeqIds('n')
    draw(db, { quantity: 8 }, { ids })
    expect(draw(db, { batchId: 'b-a2-new' }, { ids }).batchId).toBe('b-a2-new')
  })

  it('40: an expired lot is refused — it is written off, never used', () => {
    const db = database()
    const e = refusal(() => draw(db, { batchId: 'b-a2-old' }, { now: '2026-12-01T03:00:00Z' }))
    expect([e.code, e.field]).toEqual(['LOT_EXPIRED', 'batchId'])
  })

  it('40: FEFO skips an expired lot rather than picking it', () => {
    expect(draw(database(), {}, { now: '2026-12-01T03:00:00Z' }).batchId).toBe('b-a2-new')
  })

  it.each([['pr-04', 'Proposed'], ['pr-08', 'Accepted']])('41: %s (%s) has not started, so it cannot have used anything', (procedureId) => {
    const db = database()
    const e = refusal(() => draw(db, { procedureId }))
    expect([e.code, e.field, logs(db)]).toEqual(['PROCEDURE_NOT_STARTED', 'procedureId', 19])
  })

  it('an unknown procedure, and more than the lot holds, are refused', () => {
    const db = database()
    expect([refusal(() => draw(db, { procedureId: 'pr-nope' })).field, refusal(() => draw(db, { quantity: 9 })).code]).toEqual(['procedureId', 'STOCK_INSUFFICIENT'])
  })

  it('nothing in date and in stock: NO_USABLE_LOT', () => {
    expect(refusal(() => draw(database(), { itemId: 'it-zir' })).code).toBe('NO_USABLE_LOT')
  })

  it('42: no code updates a movement, so its procedure link is set once, when it is recorded', () => {
    const src = join(import.meta.dirname, '../..')
    const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) return files(path)
      return path.endsWith('.ts') && !path.endsWith('.test.ts') ? [path] : []
    })
    const changes = files(src).filter((f) => /(updateTable|deleteFrom)\(\s*'inventory_log'|(UPDATE|DELETE FROM)\s+inventory_log\b/.test(readFileSync(f, 'utf8')))
    expect(changes).toEqual([])
  })

  it('rollback: a movement that cannot be written leaves the lot, the item and the procedure untouched', () => {
    const db = database()
    expect(() => draw(db, { quantity: 2 }, { ids: queuedIds('lg-01') })).toThrow()
    expect([remaining(db, 'b-a2-old'), onHand(db, 'it-comp-a2'), getMaterials(db.tx, 'pr-07').materials]).toEqual([8, 28, []])
  })
})

describe('write off an expired lot', () => {
  const writeOff = (db: TestDatabase, batchId: string, now = TEST_NOW) =>
    writeOffLot({ batchId, notes: null, tx: db.tx, clock: FixedClock(now), ids: SeqIds('w'), actingUserId: 'u-ast01' })

  it('takes out everything the lot holds, as one Expired movement', () => {
    const db = database()
    expect(writeOff(db, 'b-lido-s', '2026-09-21T03:00:00Z')).toEqual({ logId: 'w-1', writtenOff: 97, onHand: 100 })
    expect(db.sqlite.prepare('SELECT change_type, quantity_delta FROM inventory_log WHERE id = ?').get('w-1')).toEqual({ change_type: 'Expired', quantity_delta: -97 })
  })

  it('a lot still in date is used, not written off; an empty one has nothing to write off', () => {
    const db = database()
    expect(refusal(() => writeOff(db, 'b-lido-s')).code).toBe('LOT_NOT_EXPIRED')
    expect(refusal(() => writeOff(db, 'b-lido-x')).code).toBe('LOT_EMPTY')
  })
})
