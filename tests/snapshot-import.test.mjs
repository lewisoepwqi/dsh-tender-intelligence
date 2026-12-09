import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../src/core/config.mjs'
import { openStore } from '../src/core/store.mjs'
import { importVerifiedSnapshot } from '../src/core/snapshot-import.mjs'
import { registerCompanionApi } from '../src/plugin/companion-api.mjs'

const root = new URL('../', import.meta.url).pathname
const url = 'https://www.ccgp.gov.cn/cggg/dfgg/cjgg/202612/t20261209_27842628.htm'

async function harness() {
  const dir = await mkdtemp(join(tmpdir(), 'ti-snapshot-import-'))
  const config = await loadConfig(join(root, 'config/examples'))
  const source = config.sources.get('ccgp')
  source.enabled = true
  source.accessReview = { status: 'approved_for_conservative_public_poc', robots: 'allowed', reviewedBy: 'test-admin' }
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  store.db.prepare('INSERT INTO sources(id,config_json,enabled,updated_at) VALUES (?,?,?,?)').run(source.id, JSON.stringify(source), 1, new Date().toISOString())
  const html = await readFile(join(root, 'fixtures/public/ccgp-award-example.html'), 'utf8')
  return { dir, config, source, store, html }
}

test('a verified snapshot import stores evidence, ingests and exports', async () => {
  const { dir, config, store, html } = await harness()
  try {
    const result = importVerifiedSnapshot({ store, config, dataDir: dir, sourceId: 'ccgp', url, html })
    assert.equal(result.summary.status, 'completed')
    assert.equal(result.summary.documentsSucceeded, 1)
    assert.equal(store.count('raw_documents'), 1)
    assert.equal(store.count('notices'), 1)
    assert.ok(result.exports)
    const run = store.db.prepare('SELECT task_id,status,summary_json FROM collection_runs WHERE run_id=?').get(result.runId)
    assert.equal(run.task_id, 'agent_snapshot_import')
    assert.equal(run.status, 'completed')
    assert.equal(JSON.parse(run.summary_json).mode, 'snapshot_import')
  } finally { store.close() }
})

test('a page upload is recorded as a human snapshot import with its actor', async () => {
  const { dir, config, store, html } = await harness()
  try {
    const result = importVerifiedSnapshot({ store, config, dataDir: dir, sourceId: 'ccgp', url, html, actor: 'human-reviewer', mode: 'human_upload' })
    const run = store.db.prepare('SELECT task_id,summary_json FROM collection_runs WHERE run_id=?').get(result.runId)
    assert.equal(run.task_id, 'human_snapshot_import')
    const summary = JSON.parse(run.summary_json)
    assert.equal(summary.actor, 'human-reviewer')
    assert.equal(summary.mode, 'human_upload')
  } finally { store.close() }
})

test('snapshot imports reject disabled sources, foreign hosts, oversized bodies and empty input', async () => {
  const { dir, config, store, source, html } = await harness()
  try {
    assert.throws(() => importVerifiedSnapshot({ store, config, dataDir: dir, sourceId: 'csg', url, html }), error => error.code === 'SOURCE_NOT_ENABLED_FOR_VERIFIED_IMPORT')
    assert.throws(() => importVerifiedSnapshot({ store, config, dataDir: dir, sourceId: 'ccgp', url: 'https://evil.example/x.html', html }), /HOST_NOT_ALLOWED/)
    source.request = { ...(source.request ?? {}), maxBytes: 10 }
    assert.throws(() => importVerifiedSnapshot({ store, config, dataDir: dir, sourceId: 'ccgp', url, html }), error => error.code === 'RESPONSE_TOO_LARGE')
    assert.throws(() => importVerifiedSnapshot({ store, config, dataDir: dir, sourceId: 'ccgp', url, html: '   ' }), error => error.code === 'SOURCE_URL_AND_HTML_REQUIRED')
  } finally { store.close() }
})

test('re-importing the same bytes is idempotent', async () => {
  const { dir, config, store, html } = await harness()
  try {
    importVerifiedSnapshot({ store, config, dataDir: dir, sourceId: 'ccgp', url, html })
    importVerifiedSnapshot({ store, config, dataDir: dir, sourceId: 'ccgp', url, html })
    assert.equal(store.count('raw_documents'), 1)
    assert.equal(store.count('notices'), 1)
    assert.equal(store.count('collection_runs'), 2)
  } finally { store.close() }
})

function responseRecorder() { return { status: null, body: null, writeHead(status) { this.status = status }, end(text) { this.body = text ? JSON.parse(text) : null } } }

test('the page import route requires an actor and imports through the shared path', async () => {
  const { dir, config, store, html } = await harness()
  try {
    const routes = new Map()
    const ctx = {
      webServer: { register: route => { routes.set(route.path, route); return () => routes.delete(route.path) } },
      connection: { requestRejection: () => null },
      effect: factory => factory(),
    }
    registerCompanionApi(ctx, { getRuntime: async () => ({ store, config, dataDir: dir }), getConfigStoreDir: () => join(dir, 'config-store'), getSessionController: () => null, packageRoot: root })
    const route = routes.get('/api/tender/companion/sources/import-snapshot')
    const post = async body => {
      const req = { method: 'POST', headers: { 'content-type': 'application/json', 'x-dsh-tender-request': '1' }, async *[Symbol.asyncIterator]() { yield JSON.stringify(body) } }
      const res = responseRecorder()
      await route.handler(req, res)
      return { status: res.status, body: res.body }
    }
    const missingActor = await post({ sourceId: 'ccgp', url, html })
    assert.equal(missingActor.status, 400)
    assert.equal(missingActor.body.error.code, 'actor_required')
    const imported = await post({ sourceId: 'ccgp', url, html, actor: 'page-reviewer' })
    assert.equal(imported.status, 200)
    assert.ok(imported.body.value.runId)
    assert.equal(store.count('notices'), 1)
    const run = store.db.prepare('SELECT task_id FROM collection_runs WHERE run_id=?').get(imported.body.value.runId)
    assert.equal(run.task_id, 'human_snapshot_import')
  } finally { store.close() }
})
