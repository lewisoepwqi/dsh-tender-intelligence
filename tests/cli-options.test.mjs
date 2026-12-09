import test from 'node:test'
import assert from 'node:assert/strict'
import { parseOptions } from '../src/cli/options.mjs'

test('online boolean does not consume the following config option', () => {
  const args = parseOptions(['run', '--task', 'live', '--online', '--config-dir', '/tmp/config', '--data-dir=/tmp/data'])
  assert.deepEqual(args._, ['run'])
  assert.equal(args.task, 'live')
  assert.equal(args.online, true)
  assert.equal(args['config-dir'], '/tmp/config')
  assert.equal(args['data-dir'], '/tmp/data')
})
