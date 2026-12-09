import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFile, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { apply } from '../src/plugin/index.mjs'
import { openStore } from '../src/core/store.mjs'
import { losslessParse } from '../src/core/lossless-json.mjs'

const root = new URL('../', import.meta.url).pathname

function assertLossless(value, path = '$') {
  assert.notEqual(value, undefined, `${path} contains undefined`)
  if (typeof value === 'number') assert.ok(Number.isFinite(value), `${path} contains non-finite number`)
  if (Array.isArray(value)) value.forEach((item, index) => assertLossless(item, `${path}[${index}]`))
  else if (value && typeof value === 'object') Object.entries(value).forEach(([key, item]) => assertLossless(item, `${path}.${key}`))
}

function pluginHarness(dataDir, configDir = `${root}config/examples`) {
  const tools = new Map()
  const skills = new Map()
  const ctx = {
    tools: { register: definition => { tools.set(definition.name, definition) } },
    skills: { register: definition => { skills.set(definition.name, definition) } },
    on: () => {},
    inject: () => () => {},
  }
  apply(ctx, { configDir, dataDir })
  return { tools, skills }
}

test('DSH tools observe human source saves immediately through the active config version', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-plugin-active-config-'))
  const dataDir = join(dir, 'data')
  const configStoreDir = join(dataDir, 'config-store')
  const { tools } = pluginHarness(dataDir)
  const exec = { signal: new AbortController().signal }
  await tools.get('tender_sources').execute({}, exec)
  const { initializeConfigStore, getCurrentConfigVersion } = await import('../src/core/config-proposals.mjs')
  const { saveManagedSource } = await import('../src/core/source-admin.mjs')
  await initializeConfigStore({ sourceConfigDir: join(root, 'config/examples'), storeDir: configStoreDir, createdBy: 'test-admin' })
  const current = await getCurrentConfigVersion(configStoreDir)
  await saveManagedSource({
    sourceConfigDir: join(root, 'config/examples'), storeDir: configStoreDir, actor: 'admin', expectedCurrentVersionId: current.versionId,
    source: { id: 'runtime-new', name: '运行时新来源', adapter: 'static-html', role: 'original_publisher', baseUrl: 'https://example.com', allowedHosts: ['example.com'], enabled: false, accessReview: { status: 'pending_review' } },
  })
  const sources = await tools.get('tender_sources').execute({}, exec)
  assert.ok(sources.sources.some(source => source.id === 'runtime-new'))
})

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

test('all DSH tools render lossless JSON and no tool can write human decisions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-plugin-all-output-'))
  const configDir = join(dir, 'config')
  const dataDir = join(dir, 'data')
  const { mkdir } = await import('node:fs/promises')
  await mkdir(configDir, { recursive: true })
  for (const name of ['sources.yaml', 'target-profiles.yaml', 'output-profiles.yaml', 'tasks.yaml', 'rule-pack.yaml']) {
    await copyFile(join(root, 'config/examples', name), join(configDir, name))
  }
  const sourcesPath = join(configDir, 'sources.yaml')
  const sourcesDoc = parse(await readFile(sourcesPath, 'utf8'))
  sourcesDoc.sources.find(source => source.id === 'ccgp').enabled = true
  await writeFile(sourcesPath, stringify(sourcesDoc))

  const { tools } = pluginHarness(dataDir, configDir)
  assert.deepEqual([...tools.keys()].sort(), [
    'tender_coverage', 'tender_deliverable_get', 'tender_deliverable_list', 'tender_deliverable_save',
    'tender_fetch_page', 'tender_import_snapshot', 'tender_propose_profile', 'tender_propose_source',
    'tender_review_list', 'tender_run', 'tender_run_query', 'tender_search_finish', 'tender_search_source',
    'tender_search_start', 'tender_search_status', 'tender_semantic_review', 'tender_sources',
    'tender_status', 'tender_submit_extraction', 'tender_track_queue',
  ])
  assert.equal(tools.get('tender_fetch_page').parameters.required.includes('searchId'), true)
  assert.equal(tools.get('tender_submit_extraction').parameters.required.includes('rawDocumentId'), true)
  const exec = { signal: new AbortController().signal }
  const verify = async (name, args) => {
    const tool = tools.get(name)
    const result = await tool.execute(args, exec)
    assertLossless(result, name)
    const rendered = tool.output.render(args, result)
    assert.equal(rendered[0].type, 'text')
    assert.deepEqual(losslessParse(rendered[0].text), result, name)
    return result
  }

  await verify('tender_sources', {})
  await verify('tender_status', {})
  await verify('tender_run', { taskId: 'public-fixture-smoke' })
  await verify('tender_coverage', {})
  await verify('tender_deliverable_list', {})

  const manifest = JSON.parse(await readFile(join(root, 'fixtures/public/manifest.json'), 'utf8'))
  const item = manifest.items.find(entry => entry.snapshotPath?.endsWith('ccgp-award-example.html'))
  await verify('tender_import_snapshot', {
    sourceId: 'ccgp', url: item.finalUrl ?? item.url,
    html: await readFile(join(root, item.snapshotPath), 'utf8'),
    retrievedAt: item.retrievedAt, contentType: item.contentType, httpStatus: item.status,
  })
  await verify('tender_review_list', { limit: 5 })

  const store = openStore(join(dataDir, 'intelligence.sqlite'), join(dataDir, 'snapshots'))
  let lot
  let project
  try {
    lot = store.db.prepare("SELECT * FROM lots WHERE lot_name='钳工实训基地建设(二次)'").get()
    project = store.db.prepare('SELECT id FROM projects LIMIT 1').get()
  } finally {
    store.close()
  }
  assert.ok(lot)
  const saved = await verify('tender_deliverable_save', {
    title: '工具输出验收简报',
    kind: 'brief',
    contentMd: '# 验收\n\n正文。',
    refs: [`project:${project.id}`],
  })
  await verify('tender_deliverable_get', { deliverableId: saved.deliverableId })
  await verify('tender_semantic_review', {
    entityType: 'lot', entityId: lot.id, relevant: false,
    matchedModuleIds: ['professional-services'], matchDegree: 'high',
    reason: 'Synthetic tool-output test; not a business decision.',
    evidenceQuotes: ['钳工实训基地建设(二次)'], confidence: 0.9,
    uncertainty: 'test only', needsHumanReview: true,
  })
})
