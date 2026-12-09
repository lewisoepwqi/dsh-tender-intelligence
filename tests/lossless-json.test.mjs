import test from 'node:test'
import assert from 'node:assert/strict'
import { losslessParse, losslessStringify } from '../src/core/lossless-json.mjs'

test('lossless JSON round-trips values that JSON.stringify would drop or corrupt', () => {
  const value = {
    missing: undefined,
    nested: [undefined, 10n, NaN, Infinity, -Infinity],
    date: new Date('2026-12-09T00:00:00.000Z'),
    collision: { __ti_json_type__: 'undefined' },
  }
  const restored = losslessParse(losslessStringify(value))
  assert.deepEqual(restored, value)
})

test('lossless JSON leaves ordinary tool payloads unchanged', () => {
  const value = { sources: [{ id: 'ccgp', access: null }], count: 2, ok: true }
  assert.deepEqual(losslessParse(losslessStringify(value)), value)
  assert.equal(losslessStringify(value), JSON.stringify(value))
})
