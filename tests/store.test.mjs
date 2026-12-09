import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../src/core/config.mjs'
import { openStore } from '../src/core/store.mjs'
import { runFixtureReplay } from '../src/core/runner.mjs'
import { exportRun } from '../src/core/exporters.mjs'

const root = new URL('../', import.meta.url).pathname

test('fixture replay is idempotent, keeps lots and creates independent export states', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-store-'))
  const config = await loadConfig(`${root}config/examples`)
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  try {
    const first = await runFixtureReplay({ store, config, task: config.tasks.get('public-fixture-smoke'), workspaceRoot: root })
    const second = await runFixtureReplay({ store, config, task: config.tasks.get('public-fixture-smoke'), workspaceRoot: root })
    assert.equal(first.summary.documentsSucceeded, 2)
    assert.equal(second.summary.documentsSucceeded, 2)
    assert.equal(second.summary.rawDocumentsNew, 0)
    assert.equal(second.summary.projectsNew, 0)
    assert.equal(second.summary.noticesNew, 0)
    assert.equal(second.summary.lotsNew, 0)
    assert.equal(store.count('raw_documents'), 2)
    assert.equal(store.count('notices'), 2)
    assert.equal(store.count('lots'), 13)
    assert.ok(store.count('match_results') > 0)

    const exportFirst = exportRun({ store, config, runId: first.runId, outputDir: join(dir, 'out-one') })
    const exportSecond = exportRun({ store, config, runId: second.runId, outputDir: join(dir, 'out-two') })
    assert.ok(exportFirst.some(record => record.status === 'written'))
    assert.ok(exportSecond.every(record => record.status !== 'written' || record.adapter === 'markdown_run_report'), JSON.stringify(exportSecond.filter(record => record.status === 'written')))
    const targets = new Set(store.all('export_records').map(record => `${record.output_profile_id}:${record.entity_id}:${record.content_hash}`))
    assert.equal(targets.size, store.count('export_records'))

    const reports = store.all('collection_runs')
    assert.equal(reports.length, 2)
    assert.equal(reports[0].status, 'completed')
    assert.equal(reports[1].status, 'completed')
  } finally {
    store.close()
  }
})

test('missing fixture is a failed run, not zero opportunities', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-failure-'))
  const config = await loadConfig(`${root}config/examples`)
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  try {
    const task = { ...config.tasks.get('public-fixture-smoke'), fixtures: ['fixtures/public/DOES-NOT-EXIST.html'] }
    const result = await runFixtureReplay({ store, config, task, workspaceRoot: root })
    assert.equal(result.summary.status, 'failed')
    assert.equal(result.summary.documentsFailed, 1)
    assert.notEqual(result.summary.status, 'no_opportunities')
  } finally {
    store.close()
  }
})
