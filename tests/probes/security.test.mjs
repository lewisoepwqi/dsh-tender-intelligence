import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../../src/core/config.mjs'
import { openStore } from '../../src/core/store.mjs'
import { previewConfigImport, previewExcelImport, confirmExcelImport } from '../../src/core/config-import.mjs'
import { importVerifiedSnapshot } from '../../src/core/snapshot-import.mjs'
import { recordHumanDecision } from '../../src/core/review-decisions.mjs'
import { sanitizeSpreadsheetText } from '../../src/core/project-export.mjs'

const root = new URL('../../', import.meta.url).pathname
const configDir = join(root, 'config/examples')

test('probe: YAML alias bombs are rejected as invalid imports', async () => {
  const lines = ['a: &a [x,x,x,x,x,x,x,x,x,x]']
  let previous = 'a'
  for (let index = 0; index < 12; index += 1) {
    const key = `b${index}`
    lines.push(`${key}: &${key} [${Array(10).fill(`*${previous}`).join(',')}]`)
    previous = key
  }
  await assert.rejects(
    previewConfigImport({ configDir, kind: 'sources', document: lines.join('\n') }),
    error => error.code === 'CONFIG_IMPORT_YAML_INVALID' && /alias/i.test(error.message),
  )
})

test('probe: oversized YAML and Excel imports are refused before parsing', async () => {
  const oversizedYaml = 'sources: []\n' + '#'.repeat(5 * 1024 * 1024)
  await assert.rejects(
    previewConfigImport({ configDir, kind: 'sources', document: oversizedYaml }),
    error => error.code === 'CONFIG_IMPORT_TOO_LARGE',
  )
  const oversizedExcel = Buffer.alloc(5 * 1024 * 1024 + 1, 0x61).toString('base64')
  await assert.rejects(
    previewExcelImport({ dataDir: await mkdtemp(join(tmpdir(), 'ti-probe-excel-')), packageRoot: root, fileName: 'oversized.xlsx', base64: oversizedExcel }),
    error => error.code === 'EXCEL_FILE_TOO_LARGE',
  )
})

test('probe: Excel confirmation rejects traversal-shaped preview ids', async () => {
  await assert.rejects(
    confirmExcelImport({ store: null, config: null, dataDir: '/tmp', previewId: '../../etc/passwd', actor: 'probe' }),
    error => error.code === 'EXCEL_PREVIEW_ID_INVALID',
  )
})

test('probe: spreadsheet cells beginning with formula characters are neutralized', () => {
  for (const value of ['=1+1', '+1+1', '-1+1', '@SUM(A1)']) {
    assert.equal(sanitizeSpreadsheetText(value), `'${value}`)
  }
  assert.equal(sanitizeSpreadsheetText('  =HYPERLINK("https://evil.example")'), `'  =HYPERLINK("https://evil.example")`)
  assert.equal(sanitizeSpreadsheetText('普通文本'), '普通文本')
  assert.equal(sanitizeSpreadsheetText(42), 42)
})

test('probe: snapshot import rejects foreign hosts and oversized bodies before starting a run', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-probe-snapshot-'))
  const config = await loadConfig(configDir)
  const source = config.sources.get('ccgp')
  source.enabled = true
  source.accessReview = { status: 'approved_for_conservative_public_poc', robots: 'allowed', reviewedBy: 'probe' }
  source.request = { ...source.request, maxBytes: 16 }
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  try {
    assert.throws(
      () => importVerifiedSnapshot({ store, config, dataDir: dir, sourceId: source.id, url: 'https://evil.example/notice', html: '<html></html>' }),
      /HOST_NOT_ALLOWED/,
    )
    assert.throws(
      () => importVerifiedSnapshot({ store, config, dataDir: dir, sourceId: source.id, url: 'https://www.ccgp.gov.cn/notice', html: 'x'.repeat(32) }),
      /RESPONSE_TOO_LARGE/,
    )
    assert.equal(store.count('collection_runs'), 0)
  } finally {
    store.close()
  }
})

test('probe: human decision text is parameterized and cannot alter review tables', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-probe-decision-'))
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  try {
    const now = new Date().toISOString()
    store.db.prepare(`INSERT INTO review_items(id,kind,entity_type,entity_id,reason,details_json,status,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).run('review_probe', 'test', 'lot', 'lot_probe', 'probe', '{}', 'open', now, now)
    const result = recordHumanDecision({
      store,
      reviewItemId: 'review_probe',
      decision: 'resolve',
      decidedBy: "x'); DROP TABLE review_items;--",
      rationale: "x'); DROP TABLE review_decisions;--",
    })
    assert.equal(result.decidedBy, "x'); DROP TABLE review_items;--")
    assert.ok(store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='review_items'").get())
    assert.ok(store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='review_decisions'").get())
    assert.equal(store.count('review_decisions'), 1)
  } finally {
    store.close()
  }
})
