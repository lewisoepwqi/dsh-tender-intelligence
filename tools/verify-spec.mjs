#!/usr/bin/env node
// Deterministic spec checks: no model, no network, no third-party schema validator.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { apply } from '../src/plugin/index.mjs'
import { loadConfig } from '../src/core/config.mjs'
import { MIGRATIONS, SCHEMA_VERSION } from '../src/core/schema.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const readJson = path => JSON.parse(readFileSync(join(root, path), 'utf8'))
const sha256 = value => createHash('sha256').update(value).digest('hex')

const domain = readJson('spec/v1/domain.schema.json')
assert.equal(domain.$schema, 'https://json-schema.org/draft/2020-12/schema')
assert.match(domain.$id, /^urn:dsh-tender-intelligence:spec:v1:/)
assert.ok(domain.$defs && typeof domain.$defs === 'object')
const defs = Object.entries(domain.$defs)
assert.ok(defs.length >= 10, `expected at least 10 domain definitions, got ${defs.length}`)
for (const [name, definition] of defs) {
  assert.equal(definition.type, 'object', `${name} must be an object schema`)
  assert.ok(Array.isArray(definition.required) && definition.required.length > 0, `${name} must declare required fields`)
  assert.ok(definition.required.every(field => typeof field === 'string' && field.length > 0), `${name} has an invalid required field`)
}

const toolSpec = readJson('spec/v1/tools.json')
assert.equal(toolSpec.schemaVersion, 1)
assert.ok(Array.isArray(toolSpec.tools) && toolSpec.tools.length > 0)
const specNames = new Set()
for (const tool of toolSpec.tools) {
  assert.match(tool.name, /^tender_[a-z_]+$/)
  assert.equal(specNames.has(tool.name), false, `duplicate tool spec: ${tool.name}`)
  specNames.add(tool.name)
  assert.ok(Array.isArray(tool.required), `${tool.name}.required must be an array`)
  assert.ok(tool.required.every(field => typeof field === 'string' && field.length > 0), `${tool.name} has an invalid required field`)
  assert.equal(typeof tool.writes, 'boolean', `${tool.name}.writes must be boolean`)
  assert.ok(typeof tool.category === 'string' && tool.category.length > 0, `${tool.name}.category is required`)
}

const registered = new Map()
const ctx = {
  tools: { register: definition => { registered.set(definition.name, definition) } },
  skills: { register: () => {} },
  on: () => {},
  inject: () => {},
}
apply(ctx, { configDir: join(root, 'config/examples'), dataDir: join(root, '.runtime', 'spec-check') })
const actualNames = [...registered.keys()].sort()
const declaredNames = [...specNames].sort()
assert.deepEqual(actualNames, declaredNames, `tool drift:\nactual=${actualNames.join(',')}\nspec=${declaredNames.join(',')}`)
for (const tool of toolSpec.tools) {
  const definition = registered.get(tool.name)
  const actualRequired = [...(definition.parameters?.required ?? [])].sort()
  const expectedRequired = [...tool.required].sort()
  assert.deepEqual(actualRequired, expectedRequired, `${tool.name} required parameters drifted`)
}

assert.equal(SCHEMA_VERSION, MIGRATIONS.at(-1).version, 'SCHEMA_VERSION must equal the last migration')
assert.equal(new Set(MIGRATIONS.map(migration => migration.version)).size, MIGRATIONS.length, 'migration versions must be unique')
MIGRATIONS.forEach((migration, index) => {
  assert.equal(migration.version, index + 1, `migration ${index + 1} is missing or out of order`)
  assert.ok(typeof migration.name === 'string' && migration.name.length > 0, `migration ${migration.version} needs a name`)
  assert.ok(typeof migration.sql === 'string' && migration.sql.trim().length > 0, `migration ${migration.version} needs SQL`)
})

const config = await loadConfig(join(root, 'config/examples'))
assert.ok(config.sources.size > 0, 'config examples must include sources')
assert.ok(config.tasks.size > 0, 'config examples must include tasks')
assert.equal(config.validation.status, 'valid')
assert.ok(Array.isArray(config.warnings))

const fixtureManifest = readJson('fixtures/public/manifest.json')
assert.equal(fixtureManifest.schemaVersion, 1)
let hashedFixtures = 0
for (const item of fixtureManifest.items ?? []) {
  if (!item.snapshotPath || !item.sha256) continue
  assert.ok(existsSync(join(root, item.snapshotPath)), `missing fixture: ${item.snapshotPath}`)
  assert.equal(sha256(readFileSync(join(root, item.snapshotPath))), item.sha256, `fixture hash mismatch: ${item.snapshotPath}`)
  hashedFixtures += 1
}
assert.ok(hashedFixtures >= 4, 'expected at least four hashed public fixtures')

const evalManifest = readJson('eval/datasets/tender-eval-v1/manifest.json')
assert.equal(evalManifest.schemaVersion, 1)
let hashedSamples = 0
for (const sample of evalManifest.samples ?? []) {
  if (!sample.snapshotPath || !sample.sha256) continue
  assert.ok(existsSync(join(root, sample.snapshotPath)), `missing eval sample: ${sample.snapshotPath}`)
  assert.equal(sha256(readFileSync(join(root, sample.snapshotPath))), sample.sha256, `eval sample hash mismatch: ${sample.snapshotPath}`)
  hashedSamples += 1
}

console.log(JSON.stringify({
  status: 'valid',
  schemaVersion: SCHEMA_VERSION,
  migrations: MIGRATIONS.length,
  domainDefinitions: defs.length,
  tools: specNames.size,
  hashedFixtures,
  hashedSamples,
}))
