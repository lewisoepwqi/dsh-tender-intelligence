import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { loadConfig } from '../src/core/config.mjs'

const root = new URL('../', import.meta.url).pathname

test('example config loads, resolves references and has deterministic hash', async () => {
  const first = await loadConfig(`${root}config/examples`)
  const second = await loadConfig(`${root}config/examples`)
  assert.equal(first.configHash, second.configHash)
  assert.equal(first.sources.get('ccgp').adapter, 'ccgp')
  assert.equal(first.tasks.get('public-fixture-smoke').type, 'fixture_replay')
  assert.equal(first.outputs.get('legacy-business-excel').enabled, false)
  assert.ok(first.targetProfiles.modules.length > 0)
})

test('actual business config is multi-module and versioned when available', async (t) => {
  if (!existsSync(`${root}config/business/target-profiles.yaml`)) {
    t.skip('Local user-owned business config is not installed')
    return
  }
  const config = await loadConfig(`${root}config/business`)
  assert.equal(config.targetProfiles.version, 'business-profile-20261120')
  assert.ok(config.targetProfiles.modules.length >= 113)
  assert.ok(config.targetProfiles.customerDimensions.industries.length >= 199)
  assert.ok(config.sources.size >= 30)
  assert.equal(config.sources.get('history-001').enabled, false)
})
