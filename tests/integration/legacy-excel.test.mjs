import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execute = promisify(execFile)
const root = new URL('../../', import.meta.url).pathname
const source = '/home/lewis/coding/已解密/副本-副本-新-招标项目导入表格填写20261207-1909——.xlsx'
const python = process.env.TI_PYTHON ?? join(root, '.runtime/python-venv/bin/python')

async function available(t) {
  if (!existsSync(source) || !existsSync(python)) {
    t.skip('User workbook and local openpyxl environment are required for this integration test')
    return false
  }
  return true
}

async function importCanonical(dir) {
  const canonical = join(dir, 'canonical.json')
  await execute(python, [join(root, 'tools/legacy_excel.py'), 'import', source, canonical], { cwd: root, maxBuffer: 20 * 1024 * 1024 })
  return JSON.parse(await readFile(canonical, 'utf8'))
}

test('legacy Excel real roundtrip preserves row values and workbook contract', async t => {
  if (!await available(t)) return
  const dir = await mkdtemp(join(tmpdir(), 'ti-excel-roundtrip-'))
  const canonical = await importCanonical(dir)
  const payload = join(dir, 'payload.json')
  const output = join(dir, 'output.xlsx')
  const review = join(dir, 'review.json')
  await writeFile(payload, JSON.stringify({ dictionary: canonical.dictionary, projects: [canonical.projects[0]], bids: [canonical.bids[0]] }))
  const { stdout } = await execute(python, [join(root, 'tools/legacy_excel.py'), 'export', source, payload, output, review], { cwd: root })
  const result = JSON.parse(stdout)
  assert.equal(result.projectsWritten, 1)
  assert.equal(result.bidsWritten, 1)
  assert.equal(result.reviewItems, 0)
  assert.equal(result.sourceOverwritten, false)
  assert.ok(existsSync(output))
  const verification = await execute(python, ['-c', `import sys,json; from pathlib import Path; sys.path.insert(0,${JSON.stringify(join(root, 'tools'))}); from legacy_excel import load; a=load(Path(${JSON.stringify(source)}),Path(${JSON.stringify(dir)})); b=load(Path(${JSON.stringify(output)}),Path(${JSON.stringify(dir)})); print(json.dumps({'projectRowEqual':[c.value for c in a['招投标项目'][2][:21]]==[c.value for c in b['招投标项目'][2][:21]],'bidRowEqual':[c.value for c in a['竞对及报价'][2][:10]]==[c.value for c in b['竞对及报价'][2][:10]],'dictionaryEqual':[list(r) for r in a['下拉关键词'].iter_rows(values_only=True)]==[list(r) for r in b['下拉关键词'].iter_rows(values_only=True)],'sheets':b.sheetnames},ensure_ascii=False))`], { cwd: root })
  const compared = JSON.parse(verification.stdout)
  assert.equal(compared.projectRowEqual, true)
  assert.equal(compared.bidRowEqual, true)
  assert.equal(compared.dictionaryEqual, true)
  assert.deepEqual(compared.sheets, ['招投标项目', '竞对及报价', '下拉关键词', '填写检查的方法'])
})

test('legacy Excel blocks winner overflow and missing required facts without fabrication', async t => {
  if (!await available(t)) return
  const dir = await mkdtemp(join(tmpdir(), 'ti-excel-review-'))
  const canonical = await importCanonical(dir)
  const project = structuredClone(canonical.projects[0])
  project.stageRaw = '中标结果公告'
  project.awardTypeRaw = '一家中标'
  project.awardAmount = { raw: null, status: 'unknown', normalizedWan: null }
  project.winners = ['测试供应商A', '测试供应商B', '测试供应商C', '测试供应商D']
  const bid = structuredClone(canonical.bids[0])
  bid.resultRaw = '中标候选人'
  bid.rank = null
  delete bid.singleCandidateEvidence
  const payload = join(dir, 'payload.json')
  const output = join(dir, 'output.xlsx')
  const review = join(dir, 'review.json')
  await writeFile(payload, JSON.stringify({ dictionary: canonical.dictionary, projects: [project], bids: [bid] }))
  const { stdout } = await execute(python, [join(root, 'tools/legacy_excel.py'), 'export', source, payload, output, review], { cwd: root })
  const result = JSON.parse(stdout)
  assert.equal(result.projectsWritten, 0)
  assert.equal(result.bidsWritten, 0)
  assert.equal(result.reviewItems, 2)
  const items = JSON.parse(await readFile(review, 'utf8')).items
  const codes = items.flatMap(item => item.errors.map(error => error.code))
  assert.ok(codes.includes('WINNER_OVERFLOW'))
  assert.ok(codes.includes('AWARD_AMOUNT_MISSING'))
  assert.ok(codes.includes('CANDIDATE_RANK_MISSING'))
})
