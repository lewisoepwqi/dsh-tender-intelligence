import test from 'node:test'
import assert from 'node:assert/strict'
import { parseMoney, moneyToWan } from '../src/core/money.mjs'

test('money preserves kind, raw expression and exact CNY normalization', () => {
  const value = parseMoney('157.4916', { unit: '万元', kind: 'lot_budget', currency: 'CNY' })
  assert.equal(value.normalizedCny, '1574916.00')
  assert.equal(value.kind, 'lot_budget')
  assert.equal(value.raw, '157.4916')
  assert.equal(value.status, 'reported')
  assert.equal(moneyToWan(value), '157.4916')
})

test('money supports yuan commas and 万元 without floating point drift', () => {
  assert.equal(parseMoney('1,099,269.00元', { kind: 'award_amount' }).normalizedCny, '1099269.00')
  assert.equal(parseMoney('￥109.926900 万元（人民币）', { kind: 'award_amount' }).normalizedCny, '1099269.00')
})

test('missing slash and empty values are unknown, never zero', () => {
  for (const raw of ['/', '', null, undefined, '未公开']) {
    const value = parseMoney(raw, { kind: 'lot_ceiling' })
    assert.equal(value.status, 'unknown')
    assert.equal(value.normalizedCny, null)
    assert.notEqual(value.normalizedCny, 0)
  }
})

test('numeric zero is reported zero and remains distinct from unknown', () => {
  const zero = parseMoney(0, { kind: 'bid_price' })
  assert.equal(zero.status, 'reported')
  assert.equal(zero.normalizedCny, '0.00')
  assert.equal(moneyToWan(zero), '0')
})

test('money rejects invalid numeric text and unsupported units', () => {
  assert.throws(() => parseMoney('about 100', { kind: 'lot_budget' }), /INVALID_MONEY/)
  assert.throws(() => parseMoney('100', { unit: '美元', kind: 'lot_budget' }), /UNSUPPORTED_UNIT/)
})
