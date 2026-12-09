import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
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
const source = '/home/lewis/coding/已解密/副本-副本-新-招标项目导入表格填写20261207-1909——.xlsx'
const python = process.env.TI_PYTHON ?? join(root, '.runtime/python-venv/bin/python')

test('legacy workbook imports all rows as idempotent unverified manual intelligence', async t => {
  if (!existsSync(source) || !existsSync(python) || !existsSync(join(root, 'config/business/target-profiles.yaml'))) {
    t.skip('Local user workbooks and openpyxl environment are required')
    return
  }
  const dir = await mkdtemp(join(tmpdir(), 'ti-manual-import-'))
  const canonicalPath = join(dir, 'canonical.json')
  await execute(python, [join(root, 'tools/legacy_excel.py'), 'import', source, canonicalPath], { cwd: root, maxBuffer: 20 * 1024 * 1024 })
  const config = await loadConfig(join(root, 'config/business'))
  const task = config.tasks.get('legacy-history-import')
  const store = openStore(join(dir, 'db.sqlite'), join(dir, 'snapshots'))
  try {
    const first = await runLegacyExcelImport({ store, config, task, canonicalPath })
    const second = await runLegacyExcelImport({ store, config, task, canonicalPath })
    assert.equal(first.summary.manualProjectsNew, 580)
    assert.equal(first.summary.manualBidsNew, 277)
    assert.equal(second.summary.manualProjectsNew, 0)
    assert.equal(second.summary.manualBidsNew, 0)
    assert.equal(store.count('manual_records'), 857)
    assert.equal(store.count('raw_documents'), 1)
    assert.equal(store.count('projects'), 0, 'Unverified history must not be auto-merged into canonical projects')
    assert.equal(store.count('notices'), 0)
    assert.ok(store.count('match_results') > 0)
    assert.ok(store.count('review_items') > 0)
    assert.ok(store.db.prepare("SELECT COUNT(*) AS count FROM review_items WHERE kind='legacy_money_unparsed'").get().count > 0)
    const firstExports = exportRun({ store, config, runId: first.runId, outputDir: join(dir, 'out-one') })
    const secondExports = exportRun({ store, config, runId: second.runId, outputDir: join(dir, 'out-two') })
    assert.ok(firstExports.some(operation => operation.status === 'written'))
    assert.ok(secondExports.every(operation => operation.status !== 'written' || operation.adapter === 'markdown_run_report'))
  } finally {
    store.close()
  }
})
