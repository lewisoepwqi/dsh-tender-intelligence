import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../src/plugin/index.mjs'
import { openStore } from '../src/core/store.mjs'

const root = new URL('../', import.meta.url).pathname

function assertLossless(value, path = '$') {
  assert.notEqual(value, undefined, `${path} contains undefined`)
  if (typeof value === 'number') assert.ok(Number.isFinite(value), `${path} contains non-finite number`)
  if (Array.isArray(value)) value.forEach((item, index) => assertLossless(item, `${path}[${index}]`))
  else if (value && typeof value === 'object') Object.entries(value).forEach(([key, item]) => assertLossless(item, `${path}.${key}`))
}

function pluginHarness(dataDir) {
  const tools = new Map()
  const skills = new Map()
  const ctx = {
    tools: { register: definition => { tools.set(definition.name, definition) } },
    skills: { register: definition => { skills.set(definition.name, definition) } },
    on: () => {},
  }
  apply(ctx, { configDir: `${root}config/examples`, dataDir })
  return { tools, skills }
}

test('DSH source and review tool outputs are lossless JSON when optional fields are absent', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ti-plugin-output-'))
  const { tools } = pluginHarness(dataDir)
  const exec = { signal: new AbortController().signal }
  const sources = await tools.get('tender_sources').execute({}, exec)
  assertLossless(sources)
  assert.ok(sources.sources.every(source => source.access !== undefined && source.historicalReferenceCount !== undefined))

  const store = openStore(join(dataDir, 'intelligence.sqlite'), join(dataDir, 'snapshots'))
  store.db.prepare(`INSERT INTO review_items(id,kind,entity_type,entity_id,reason,details_json,status,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run('review_test', 'test', 'lot', 'lot_test', 'test review', '{}', 'open', new Date().toISOString(), new Date().toISOString())
  store.close()

  const reviews = await tools.get('tender_review_list').execute({}, exec)
  assertLossless(reviews)
  assert.equal(reviews.items.length, 1)
  assert.equal(Object.hasOwn(reviews.items[0], 'details_json'), false)
  assert.deepEqual(reviews.items[0].details, {})
})
