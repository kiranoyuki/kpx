/**
 * Receiving stock and the movement path (slice S15) on the use cases: no
 * HTTP, a fresh seeded database, the test clock (2026-09-04 in the clinic).
 * Codes only (`conventions.md` §8).
 *
 * Seed facts (`0709`): Composite A2 (`it-comp-a2`) holds 28 — 8 left in
 * `b-a2-old` (expires 2026-11-30) and 20 in `b-a2-new` (2027-06-30).
 * Composite A3 (`it-comp-a3`) holds 12 in `b-a3`. `lg-01` is a seed log id,
 * used to force a collision.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds, type Ids } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { addItem } from './add-item.js'
import { openBatch } from './inventory.repository.js'
import { receiveStock, type ReceiveStockInput } from './receive-stock.js'
import { recordMovement } from './record-movement.js'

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
const delivery: ReceiveStockInput = {
  itemId: 'it-comp-a2', lotNumber: 'CA2-2609', expiryDate: '2027-03-31', quantity: 10, unitCostVnd: 205000, vendorId: 'v-03', notes: 'Third delivery.',
}
const receive = (db: TestDatabase, input: Partial<ReceiveStockInput> = {}, ids: Ids = SeqIds('n')) =>
  receiveStock({ input: { ...delivery, ...input }, tx: db.tx, clock: FixedClock(TEST_NOW), ids, actingUserId: 'u-ast01' })

const item = (db: TestDatabase, id: string) =>
  db.sqlite.prepare('SELECT quantity_on_hand AS onHand, last_restocked_at AS restocked FROM inventory_item WHERE id = ?').get(id)
const lot = (db: TestDatabase, id: string) =>
  db.sqlite.prepare('SELECT quantity_received AS received, quantity_remaining AS remaining FROM inventory_batch WHERE id = ?').get(id)
const count = (db: TestDatabase, table: string) =>
  (db.sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n

describe('receive a delivery — rules 35, 36, 38', () => {
  it('opens the lot empty, fills it with one Restocked movement, and the item follows', () => {
    const db = database()
    const received = receive(db)

    expect(received).toEqual({ batchId: 'n-1', logId: 'n-2', onHand: 38 })
    expect(lot(db, 'n-1')).toEqual({ received: 10, remaining: 10 })
    expect(item(db, 'it-comp-a2')).toEqual({ onHand: 38, restocked: FixedClock(TEST_NOW).now() })
    expect(db.sqlite.prepare('SELECT change_type, quantity_delta, quantity_after, logged_by FROM inventory_log WHERE id = ?').get('n-2'))
      .toEqual({ change_type: 'Restocked', quantity_delta: 10, quantity_after: 38, logged_by: 'u-ast01' })
  })

  it('35: the one batch writer refuses a batch that does not start empty', () => {
    const db = database()
    const error = refusal(() => db.tx.write((t) => openBatch(t, {
      id: 'b-x', itemId: 'it-comp-a2', lotNumber: 'X', expiryDate: '2027-01-01', vendorId: null, quantityReceived: 5, quantityRemaining: 5, unitCost: 1, receivedAt: TEST_NOW,
    })))
    expect(error.code).toBe('BATCH_STARTS_EMPTY')
    expect(count(db, 'inventory_batch')).toBe(10)
  })

  it('35: openBatch is the only code that inserts a batch', () => {
    const src = join(import.meta.dirname, '../..')
    const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) return files(path)
      return path.endsWith('.ts') && !path.endsWith('.test.ts') ? [path] : []
    })
    const writers = files(src).filter((f) => /insertInto\(\s*'inventory_batch'|INSERT INTO\s+inventory_batch\b/.test(readFileSync(f, 'utf8')))
    expect(writers.map((f) => f.slice(src.length + 1))).toEqual(['modules/inventory/inventory.repository.ts'])
  })

  it.each([
    ['an expiry on the day it arrives', { expiryDate: '2026-09-04' }, 'BATCH_ALREADY_EXPIRED', 'expiryDate'],
    ['a lot number already received', { lotNumber: 'CA2-2405' }, 'BATCH_LOT_DUPLICATE', 'lotNumber'],
    ['an unknown vendor', { vendorId: 'v-nope' }, 'REFERENCED_ROW_MISSING', 'vendorId'],
    ['an unknown item', { itemId: 'it-nope' }, 'NOT_FOUND', undefined],
  ] as const)('refuses %s, and writes nothing', (_name, input, code, field) => {
    const db = database()
    const error = refusal(() => receive(db, input))
    expect([error.code, error.field]).toEqual([code, field])
    expect([count(db, 'inventory_batch'), count(db, 'inventory_log')]).toEqual([10, 19])
  })

  it('38: an on-hand that has drifted from its lots is refused, not extended', () => {
    const db = database()
    db.sqlite.prepare("UPDATE inventory_item SET quantity_on_hand = quantity_on_hand + 1 WHERE id = 'it-comp-a2'").run()
    expect(refusal(() => receive(db)).code).toBe('LOG_QUANTITY_CHAIN')
    expect(count(db, 'inventory_batch')).toBe(10)
  })

  it('rollback: a movement that cannot be written takes the new lot with it', () => {
    const db = database()
    expect(() => receive(db, {}, queuedIds('n-b', 'lg-01'))).toThrow()
    expect(lot(db, 'n-b')).toBeUndefined()
    expect(item(db, 'it-comp-a2')).toMatchObject({ onHand: 28 })
  })
})

describe('add an item', () => {
  it('rollback: a first lot whose movement cannot be written takes the new item with it', () => {
    const db = database()
    const before = [count(db, 'inventory_item'), count(db, 'inventory_batch'), count(db, 'inventory_log')]
    const firstLot = { lotNumber: 'GZ-1', expiryDate: '2028-01-31', quantity: 5, unitCostVnd: 20000, vendorId: null, notes: null }
    expect(() => addItem({
      input: { name: 'Gauze', unit: 'pack', category: 'Consumable', reorderAt: 2, firstLot }, tx: db.tx, clock: FixedClock(TEST_NOW), ids: queuedIds('n-i', 'n-b', 'lg-01'), actingUserId: 'u-ast01',
    })).toThrow()
    expect([count(db, 'inventory_item'), count(db, 'inventory_batch'), count(db, 'inventory_log')]).toEqual(before)
  })
})

describe('the movement path — rules 37, 36', () => {
  const move = (db: TestDatabase, over: Partial<Parameters<typeof recordMovement>[1]>) =>
    db.tx.write((t) => recordMovement(t, {
      id: 'm-1', itemId: 'it-comp-a2', batchId: 'b-a2-old', changeType: 'Adjusted', delta: -1, procedureId: null, by: 'u-ast01', at: TEST_NOW, notes: null, ...over,
    }))

  it('37: a lot of another item is refused', () => {
    const db = database()
    expect([refusal(() => move(db, { batchId: 'b-a3' })).code, refusal(() => move(db, { batchId: 'b-a3' })).field]).toEqual(['LOG_BATCH_WRONG_ITEM', 'batchId'])
  })

  it('a lot cannot give more than it holds', () => {
    const db = database()
    expect([refusal(() => move(db, { delta: -9 })).code, lot(db, 'b-a2-old')]).toEqual(['STOCK_INSUFFICIENT', { received: 10, remaining: 8 }])
  })

  it('36: out of a lot, the lot and the item both drop; the snapshot is the new on-hand', () => {
    const db = database()
    expect(move(db, { delta: -2 })).toEqual({ quantityAfter: 26 })
    expect([lot(db, 'b-a2-old'), item(db, 'it-comp-a2')]).toEqual([{ received: 10, remaining: 6 }, expect.objectContaining({ onHand: 26 })])
  })
})
