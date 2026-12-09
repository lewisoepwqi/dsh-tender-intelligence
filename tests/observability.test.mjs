import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { loadConfig } from '../src/core/config.mjs'
import { openStore } from '../src/core/store.mjs'
import { runFixtureReplay } from '../src/core/runner.mjs'
import { exportRunObserved } from '../src/core/metrics.mjs'
import { classifyFailure } from '../src/core/metrics.mjs'
import { MIGRATIONS, SCHEMA_VERSION } from '../src/core/schema.mjs'

const root = new URL('../', import.meta.url).pathname

test('fixture replay records per-source counts, duration and unknown costs', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-observability-'))
  const config = await loadConfig(`${root}config/examples`)
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  try {
    const result = await runFixtureReplay({ store, config, task: config.tasks.get('public-fixture-smoke'), workspaceRoot: root })
    const run = store.get('collection_runs', 'run_id', result.runId)
    const metrics = JSON.parse(run.metrics_json)
    assert.ok(Number.isInteger(metrics.durationMs) && metrics.durationMs >= 0)
    assert.equal(metrics.sources.ccgp.fetchedCount, 1)
    assert.equal(metrics.sources.ccgp.parsedCount, 1)
    assert.equal(metrics.sources.ccgp.ingestedCount, 1)
    assert.equal(metrics.sources.csg.fetchedCount, 1)
    assert.equal(metrics.model.status, 'unknown')
    assert.equal(metrics.model.costCny, null)
    assert.equal(metrics.search.status, 'not_applicable')
    assert.equal(metrics.search.requests, 0)
    assert.equal(metrics.search.costCny, null)
    assert.equal(metrics.outputs.status, 'not_exported')
    const rows = store.db.prepare('SELECT * FROM collection_run_sources WHERE run_id=?').all(result.runId)
    assert.equal(rows.length, 2)
    assert.ok(rows.every(row => row.fetched_count === 1 && row.parsed_count === 1 && row.ingested_count === 1))
    assert.ok(rows.every(row => Number.isInteger(row.duration_ms) && row.duration_ms >= 0))
    const source = store.get('sources', 'id', 'ccgp')
    assert.equal(source.health_status, 'healthy')
    assert.ok(source.last_success_at)
  } finally {
    store.close()
  }
})

test('export metrics distinguish written and unchanged outputs', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-output-metrics-'))
  const config = await loadConfig(`${root}config/examples`)
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  try {
    const result = await runFixtureReplay({ store, config, task: config.tasks.get('public-fixture-smoke'), workspaceRoot: root })
    const first = exportRunObserved({ store, config, runId: result.runId, outputDir: join(dir, 'out') })
    assert.ok(first.some(operation => operation.status === 'written'))
    let metrics = JSON.parse(store.get('collection_runs', 'run_id', result.runId).metrics_json)
    assert.equal(metrics.outputs.status, 'completed')
    assert.ok(metrics.outputs.written > 0)
    const second = exportRunObserved({ store, config, runId: result.runId, outputDir: join(dir, 'out') })
    assert.ok(second.every(operation => operation.status === 'unchanged'))
    metrics = JSON.parse(store.get('collection_runs', 'run_id', result.runId).metrics_json)
    assert.ok(metrics.outputs.unchanged > 0)
  } finally {
    store.close()
  }
})

test('failed exports are recorded as failed output metrics', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-output-failure-'))
  const config = await loadConfig(`${root}config/examples`)
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  try {
    const result = await runFixtureReplay({ store, config, task: config.tasks.get('public-fixture-smoke'), workspaceRoot: root })
    const blocked = join(dir, 'blocked')
    await writeFile(blocked, 'not a directory')
    assert.throws(() => exportRunObserved({ store, config, runId: result.runId, outputDir: blocked }))
    const metrics = JSON.parse(store.get('collection_runs', 'run_id', result.runId).metrics_json)
    assert.equal(metrics.outputs.status, 'failed')
    assert.equal(metrics.outputs.failed, 1)
  } finally {
    store.close()
  }
})

test('failure classes separate fetch, parse, ingest, snapshot and config errors', () => {
  const error = (code, stage) => Object.assign(new Error(code), { code, stage })
  assert.equal(classifyFailure(error('HTTP_502', 'fetch')), 'fetch')
  assert.equal(classifyFailure(error('PARSE_FAILED', 'parse')), 'parse')
  assert.equal(classifyFailure(error('EVIDENCE_ENTITY_UNRESOLVED', 'ingest')), 'ingest')
  assert.equal(classifyFailure(error('SNAPSHOT_CORRUPT', 'ingest')), 'snapshot')
  assert.equal(classifyFailure(error('SOURCE_DISABLED', 'config')), 'config')
  assert.equal(classifyFailure(error('SOMETHING_NEW')), 'unknown')
})

test('a v2 database migrates to the current version without losing run or source rows', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-migrate-v4-'))
  const dbPath = join(dir, 'intelligence.sqlite')
  const v2 = new DatabaseSync(dbPath)
  v2.exec(MIGRATIONS[0].sql)
  v2.exec(MIGRATIONS[1].sql)
  v2.exec('PRAGMA user_version=2')
  v2.prepare("INSERT INTO collection_runs(run_id,task_id,config_hash,status,started_at,summary_json) VALUES ('run_v2','old-task','old-config','completed','2026-01-01','{}')").run()
  v2.prepare("INSERT INTO sources(id,config_json,enabled,updated_at) VALUES ('old-source','{}',0,'2026-01-01')").run()
  v2.close()
  const v4 = openStore(dbPath, join(dir, 'snapshots'))
  try {
    assert.equal(v4.db.prepare('PRAGMA user_version').get().user_version, SCHEMA_VERSION)
    assert.equal(v4.count('collection_runs'), 1)
    assert.equal(v4.count('sources'), 1)
    const run = v4.get('collection_runs', 'run_id', 'run_v2')
    assert.equal(run.status, 'completed')
    assert.ok('metrics_json' in run)
    const columns = v4.db.prepare('PRAGMA table_info(collection_run_sources)').all().map(row => row.name)
    assert.ok(columns.includes('ingested_count') && columns.includes('duration_ms') && columns.includes('failure_class'))
    assert.ok(v4.db.prepare("SELECT name FROM sqlite_master WHERE name='project_fts'").get())
    assert.ok(v4.db.prepare("SELECT name FROM sqlite_master WHERE name='agent_search_runs'").get())
    assert.ok(v4.db.prepare("SELECT name FROM sqlite_master WHERE name='agent_search_delegations'").get())
    const decisionColumns = v4.db.prepare('PRAGMA table_info(review_decisions)').all().map(row => row.name)
    assert.ok(decisionColumns.includes('channel') && decisionColumns.includes('identity_assurance'))
    const searchColumns = v4.db.prepare('PRAGMA table_info(agent_search_runs)').all().map(row => row.name)
    assert.ok(searchColumns.includes('request_key') && searchColumns.includes('receipt_json') && searchColumns.includes('session_id'))
    for (const table of ['deliverables', 'deliverable_versions', 'deliverable_refs']) {
      assert.ok(v4.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table), table)
    }
  } finally {
    v4.close()
  }
})
