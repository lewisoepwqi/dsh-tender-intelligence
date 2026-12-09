import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { loadConfig } from '../src/core/config.mjs'
import { getCurrentConfigVersion, initializeConfigStore } from '../src/core/config-proposals.mjs'
import { applyConfigImport, previewConfigImport, previewExcelImport, confirmExcelImport } from '../src/core/config-import.mjs'
import { openStore } from '../src/core/store.mjs'

const root = new URL('../', import.meta.url).pathname
const python = process.env.TI_PYTHON

async function storeHarness() {
  const dir = await mkdtemp(join(tmpdir(), 'ti-config-import-'))
  const storeDir = join(dir, 'config-store')
  await initializeConfigStore({ sourceConfigDir: join(root, 'config/examples'), storeDir, createdBy: 'test-admin' })
  const current = await getCurrentConfigVersion(storeDir)
  return { dir, storeDir, current }
}

async function sourcesDocumentWith(extra) {
  const document = parse(await readFile(join(root, 'config/examples/sources.yaml'), 'utf8'))
  document.sources.push(extra)
  return stringify(document)
}

const syntheticSource = {
  id: 'synthetic-import', name: '人工导入来源', type: 'government_procurement', adapter: 'static-html',
  baseUrl: 'https://example.com', allowedHosts: ['example.com'], originalPublisher: true,
  enabled: false, accessReview: { status: 'pending_review', robots: 'not_checked', reviewedBy: '', note: '' },
  request: { intervalMs: 2000, timeoutMs: 30000, maxBytes: 1000000 },
}

test('yaml preview reports additions and validation issues without writing', async () => {
  const { storeDir, current } = await storeHarness()
  const preview = await previewConfigImport({ configDir: current.configDir, kind: 'sources', document: await sourcesDocumentWith(syntheticSource) })
  assert.equal(preview.hasErrors, false)
  assert.deepEqual(preview.diff.added, ['synthetic-import'])
  const after = await getCurrentConfigVersion(storeDir)
  assert.equal(after.versionId, current.versionId)
  const broken = await previewConfigImport({ configDir: current.configDir, kind: 'sources', document: 'sources:\n  - id: broken\n' })
  assert.equal(broken.hasErrors, true)
})

test('yaml apply creates a new version and is guarded by the expected revision', async () => {
  const { storeDir, current } = await storeHarness()
  const applied = await applyConfigImport({ storeDir, configDir: current.configDir, kind: 'sources', document: await sourcesDocumentWith(syntheticSource), actor: 'importer', expectedCurrentVersionId: current.versionId })
  assert.ok(applied.currentVersionId)
  assert.ok(applied.summary.includes('新增 1'))
  const next = await getCurrentConfigVersion(storeDir)
  assert.equal(next.versionId, applied.currentVersionId)
  const config = await loadConfig(next.configDir)
  assert.ok(config.sources.get('synthetic-import'))
  await assert.rejects(
    applyConfigImport({ storeDir, configDir: current.configDir, kind: 'sources', document: await sourcesDocumentWith(syntheticSource), actor: 'importer', expectedCurrentVersionId: current.versionId }),
    error => error.code === 'CONFIG_REVISION_CONFLICT',
  )
})

test('yaml import rejects unknown kinds and invalid yaml', async () => {
  const { current } = await storeHarness()
  await assert.rejects(previewConfigImport({ configDir: current.configDir, kind: 'tasks', document: 'a: 1' }), error => error.code === 'CONFIG_IMPORT_KIND_INVALID')
  await assert.rejects(previewConfigImport({ configDir: current.configDir, kind: 'sources', document: 'sources: [unclosed' }), error => error.code === 'CONFIG_IMPORT_YAML_INVALID')
  await assert.rejects(previewConfigImport({ configDir: current.configDir, kind: 'sources', document: '' }), error => error.code === 'CONFIG_IMPORT_DOCUMENT_REQUIRED')
})

test('excel preview rejects missing content and non-workbook files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-excel-'))
  await assert.rejects(previewExcelImport({ dataDir: dir, packageRoot: root, fileName: 'a.xlsx', base64: '' }), error => error.code === 'EXCEL_FILE_REQUIRED')
  await assert.rejects(previewExcelImport({ dataDir: dir, packageRoot: root, fileName: 'a.csv', base64: 'Zm9v' }), error => error.code === 'EXCEL_FILE_TYPE_INVALID')
})

test('excel preview and confirm import a synthetic workbook', { skip: !python }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-excel-run-'))
  const workbookPath = join(dir, 'synthetic.xlsx')
  const projectHeaders = ['负责人（必填）', '项目招标名称（必填）', '客户', '录入方式', '标包号', '标包名称\n(如有标包和标的2个名称，则\n都填上，“-”隔开)', '省份', '城市', '招标各阶段', '招标公告类型', '项目中标类型', '信息发布日期', '限价（该标包限价，万元）', '限价（项目总价，万元）', '招标公告网址', '中标候选人公告网址', '中标结果公告网址', '项目中标金额(万元)', '项目中标人1', '项目中标人2（联合体及多家中标时填写）', '项目中标人３（联合体及多家中标时填写）']
  const bidHeaders = ['负责人（必填）', '项目招标名称（必填）', '客户（关联）（必填）', '省份', '城市', '投标结果', '开标日期', '项目报价（万元）', '竞争对手（必填）', '候选人排名']
  const script = `
import json, sys
from openpyxl import Workbook
project_headers = json.loads(sys.argv[1])
bid_headers = json.loads(sys.argv[2])
wb = Workbook()
ws = wb.active
ws.title = '招投标项目'
ws.append(project_headers)
ws.append(['测试负责人', '测试项目', '测试客户', '手工录入', '1', '标包一', '北京', '北京', '招标公告', '公开招标', '中标', '2026-12-01', 100, 100, 'https://example.com/a', '', '', 95, '测试中标人', '', ''])
bid = wb.create_sheet('竞对及报价')
bid.append(bid_headers)
bid.append(['测试负责人', '测试项目', '测试客户', '北京', '北京', '中标', '2026-12-01', 95, '测试对手', 1])
dictionary = wb.create_sheet('下拉关键词')
dictionary.append(['负责人', '项目招标名称', '客户', '录入方式', '省份', '城市', '招标各阶段', '招标公告类型', '项目中标类型', '投标结果'])
dictionary.append(['测试负责人', '测试项目', '测试客户', '手工录入', '北京', '北京', '招标公告', '公开招标', '中标', '中标'])
wb.save(sys.argv[3])
`
  const generated = spawnSync(python, ['-c', script, JSON.stringify(projectHeaders), JSON.stringify(bidHeaders), workbookPath], { encoding: 'utf8' })
  assert.equal(generated.status, 0, generated.stderr)
  const base64 = (await readFile(workbookPath)).toString('base64')
  const preview = await previewExcelImport({ dataDir: dir, packageRoot: root, fileName: 'synthetic.xlsx', base64, python })
  assert.equal(preview.counts.projects, 1)
  assert.equal(preview.counts.bids, 1)
  const config = await loadConfig(join(root, 'config/examples'))
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  try {
    const result = await confirmExcelImport({ store, config, dataDir: dir, previewId: preview.previewId, actor: 'importer' })
    assert.equal(store.count('manual_records') > 0, true)
    assert.ok(result.runId)
  } finally { store.close() }
})
