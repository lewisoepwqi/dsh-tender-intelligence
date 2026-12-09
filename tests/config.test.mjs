import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../src/core/config.mjs'
import { makeLegacyConfig } from './helpers/config-fixture.mjs'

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

test('legacy standalone modules normalize into a versioned synthetic profile', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-config-legacy-'))
  const config = await loadConfig(await makeLegacyConfig(dir))
  assert.equal(config.targetProfiles.version, 'legacy-profile-v1')
  assert.equal(config.targetProfiles.modules.length, 3)
  assert.equal(config.targetProfiles.profiles[0].id, 'legacy-profile-v1')
})
