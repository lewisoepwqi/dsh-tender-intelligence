import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { loadConfig } from '../../src/core/config.mjs'
import { openStore } from '../../src/core/store.mjs'
import { runLegacyExcelImport } from '../../src/core/manual-import.mjs'
import { exportRun } from '../../src/core/exporters.mjs'

const execute = promisify(execFile)
const root = new URL('../../', import.meta.url).pathname
const source = process.env.TI_LEGACY_MANUAL_WORKBOOK
const python = process.env.TI_PYTHON ?? join(root, '.runtime/python-venv/bin/python')

test('legacy workbook imports all rows as idempotent unverified manual intelligence', async t => {
  if (!source || !existsSync(source) || !existsSync(python)) {
    t.skip('Set TI_LEGACY_MANUAL_WORKBOOK and TI_PYTHON to run the optional workbook integration test')
    return
  }
  const dir = await mkdtemp(join(tmpdir(), 'ti-manual-import-'))
  const canonicalPath = join(dir, 'canonical.json')
  await execute(python, [join(root, 'tools/legacy_excel.py'), 'import', source, canonicalPath], { cwd: root, maxBuffer: 20 * 1024 * 1024 })
  const canonical = JSON.parse(await readFile(canonicalPath, 'utf8'))
  const config = await loadConfig(join(root, 'config/examples'))
  const task = { id: 'legacy-test', type: 'legacy_excel_import', enabled: true, sourceWorkbook: source, historyIsUnverifiedBusinessData: true, outputProfiles: ['generic-jsonl', 'collection-report-md'] }
  config.tasks.set(task.id, task)
  const store = openStore(join(dir, 'db.sqlite'), join(dir, 'snapshots'))
  try {
    const first = await runLegacyExcelImport({ store, config, task, canonicalPath })
    const second = await runLegacyExcelImport({ store, config, task, canonicalPath })
    assert.equal(first.summary.manualProjectsNew, canonical.projects.length)
    assert.equal(first.summary.manualBidsNew, canonical.bids.length)
    assert.equal(second.summary.manualProjectsNew, 0)
    assert.equal(second.summary.manualBidsNew, 0)
    assert.equal(store.count('manual_records'), canonical.projects.length + canonical.bids.length)
    assert.equal(store.count('raw_documents'), 1)
    assert.equal(store.count('projects'), 0, 'Unverified history must not be auto-merged into canonical projects')
    assert.equal(store.count('notices'), 0)
    assert.ok(store.count('match_results') > 0)
    assert.ok(store.count('review_items') > 0)
    const firstExports = exportRun({ store, config, runId: first.runId, outputDir: join(dir, 'out-one') })
    const secondExports = exportRun({ store, config, runId: second.runId, outputDir: join(dir, 'out-two') })
    assert.ok(firstExports.some(operation => operation.status === 'written'))
    assert.ok(secondExports.every(operation => operation.status !== 'written' || operation.adapter === 'markdown_run_report'))
  } finally {
    store.close()
  }
})
