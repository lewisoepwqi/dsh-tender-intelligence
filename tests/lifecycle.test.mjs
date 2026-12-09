import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../src/core/config.mjs'
import { openStore } from '../src/core/store.mjs'
import { ingestParsedDocument } from '../src/core/ingest.mjs'
import { findProjectIdentityCandidates, mergeProjects, splitProject, syncProjectLifecycle } from '../src/core/lifecycle.mjs'
import { listProjects, getProjectDetail } from '../src/core/project-query.mjs'
import { exportProjects } from '../src/core/project-export.mjs'

const root = new URL('../', import.meta.url).pathname

async function harness() {
  const dir = await mkdtemp(join(tmpdir(), 'ti-lifecycle-'))
  const config = await loadConfig(join(root, 'config/examples'))
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  const source = config.sources.get('ccgp')
  store.db.prepare('INSERT INTO sources(id,config_json,enabled,updated_at) VALUES (?,?,?,?)').run(source.id, JSON.stringify(source), 0, new Date().toISOString())
  store.db.prepare("INSERT INTO collection_runs(run_id,task_id,config_hash,status,started_at,summary_json,metrics_json) VALUES ('run-test','test','hash','completed',?,'{}','{}')").run(new Date().toISOString())
  return { store, config, source }
}

function parsed({ title, number = 'P-1', name = '测试采购项目', stage = '招标公告', url = 'https://www.ccgp.gov.cn/test.htm', lot = true, roundHint = 'initial' }) {
  return {
    kind: 'notice',
    notice: {
      sourceNoticeId: new URL(url).pathname, canonicalUrl: url, url, title, noticeType: title, noticeTypeRaw: title,
      procurementMethodRaw: '公开招标', stageRaw: stage, projectNumber: number, projectName: name, buyerName: '测试采购单位', regionRaw: '天津市',
      publishedAt: '2026-12-01T10:00:00+08:00', publishedRaw: '2026年12月01日', roundHint, contentText: `${title} ${name} 采购内容`, overviewText: `${title} ${name}`,
      projectAmounts: [], evidence: [],
      lots: lot ? [{ lotKey: 'lot-1', subjectRaw: '服务', lotNumberRaw: '1', lotName: '一包', contentText: '服务内容', budget: null, ceiling: null, bids: [] }] : [],
    },
  }
}

function ingest(store, source, value, runId = 'run-test') {
  return ingestParsedDocument({ store, config: { targetProfiles: { version: 'test', profiles: [], modules: [] } }, source, input: { url: value.notice.url, finalUrl: value.notice.url, html: `<html>${value.notice.contentText}</html>`, retrievedAt: '2026-12-01T00:00:00Z', contentType: 'text/html', httpStatus: 200 }, parsed: value, runId })
}

test('cross-stage notices update one project and lot without regression', async () => {
  const { store, source } = await harness()
  try {
    ingest(store, source, parsed({ title: '测试项目采购意向公开', stage: '采购意向公开', url: 'https://www.ccgp.gov.cn/intention.htm' }))
    ingest(store, source, parsed({ title: '测试项目招标公告', url: 'https://www.ccgp.gov.cn/tender.htm' }))
    ingest(store, source, parsed({ title: '测试项目中标结果公告', stage: '中标结果公告', url: 'https://www.ccgp.gov.cn/award.htm' }))
    ingest(store, source, parsed({ title: '测试项目采购意向公开', stage: '采购意向公开', url: 'https://www.ccgp.gov.cn/intention-late.htm' }))
    assert.equal(store.count('projects'), 1)
    assert.equal(store.count('notices'), 4)
    assert.equal(store.db.prepare('SELECT current_stage FROM lots').get().current_stage, 'award_result')
    const list = listProjects({ store })
    assert.equal(list.items[0].stageCode, 'award_result')
    assert.equal(list.items[0].noticeCount, 4)
  } finally { store.close() }
})

test('duplicate notice URL is idempotent and does not create another project', async () => {
  const { store, source } = await harness()
  try {
    const value = parsed({ title: '测试项目招标公告' })
    ingest(store, source, value)
    ingest(store, source, value)
    assert.equal(store.count('projects'), 1)
    assert.equal(store.count('notices'), 1)
  } finally { store.close() }
})

test('different project numbers with similar names stay separate and produce merge candidates', async () => {
  const { store, source } = await harness()
  try {
    ingest(store, source, parsed({ title: '测试项目招标公告', number: 'P-1', url: 'https://www.ccgp.gov.cn/a.htm' }))
    ingest(store, source, parsed({ title: '测试项目中标结果公告', number: 'P-2', stage: '中标结果公告', url: 'https://www.ccgp.gov.cn/b.htm' }))
    assert.equal(store.count('projects'), 2)
    const first = store.db.prepare('SELECT * FROM projects LIMIT 1').get()
    const candidates = findProjectIdentityCandidates({ store, projectId: first.id })
    assert.equal(candidates.length, 1)
    assert.equal(candidates[0].autoMerge, false)
  } finally { store.close() }
})

test('retender after failure creates a new round in the same project', async () => {
  const { store, source } = await harness()
  try {
    ingest(store, source, parsed({ title: '测试项目流标公告', stage: '流标公告', url: 'https://www.ccgp.gov.cn/failed.htm' }))
    ingest(store, source, parsed({ title: '测试项目重新招标公告', stage: '重新招标公告', url: 'https://www.ccgp.gov.cn/retender.htm' }))
    store.db.prepare('UPDATE sources SET config_json=? WHERE id=?').run(JSON.stringify({ ...source, role: 'aggregator', originalPublisher: false }), source.id)
    ingest(store, source, parsed({ title: '测试项目重新招标公告', stage: '重新招标公告', url: 'https://www.ccgp.gov.cn/retender-lead.htm' }))
    assert.equal(store.count('projects'), 1)
    assert.equal(store.count('procurement_rounds'), 2)
    assert.equal(store.count('lots'), 2)
    const stages = store.db.prepare('SELECT current_stage FROM lots ORDER BY created_at').all().map(row => row.current_stage)
    assert.deepEqual(stages, ['failed_tender', 'retender_notice'])
  } finally { store.close() }
})

test('corrections do not advance stages and result cancellation returns to tracking', async () => {
  const { store, source } = await harness()
  try {
    ingest(store, source, parsed({ title: '测试项目采购意向公开', stage: '采购意向公开', url: 'https://www.ccgp.gov.cn/intention.htm' }))
    ingest(store, source, parsed({ title: '测试项目更正公告', stage: '更正公告', url: 'https://www.ccgp.gov.cn/correction.htm' }))
    assert.equal(store.db.prepare('SELECT current_stage FROM lots').get().current_stage, 'procurement_intention')
    ingest(store, source, parsed({ title: '测试项目中标结果公告', stage: '中标结果公告', url: 'https://www.ccgp.gov.cn/award.htm' }))
    ingest(store, source, parsed({ title: '测试项目合同变更公告', stage: '合同变更公告', url: 'https://www.ccgp.gov.cn/amendment.htm' }))
    assert.equal(store.db.prepare('SELECT current_stage FROM lots').get().current_stage, 'award_result')
    ingest(store, source, parsed({ title: '测试项目中标结果撤销公告', stage: '中标结果撤销公告', url: 'https://www.ccgp.gov.cn/cancel-award.htm' }))
    assert.equal(store.db.prepare('SELECT current_stage FROM lots').get().current_stage, 'award_cancellation')
    assert.equal(store.db.prepare('SELECT is_terminal FROM lots').get().is_terminal, 0)
  } finally { store.close() }
})

test('notices ingested after a merge attach to the canonical project and remain searchable', async () => {
  const { store, source } = await harness()
  try {
    ingest(store, source, parsed({ title: '测试项目招标公告', number: 'P-1', name: '测试项目', url: 'https://www.ccgp.gov.cn/a.htm' }))
    ingest(store, source, parsed({ title: '测试项目中标结果公告', number: 'P-2', stage: '中标结果公告', url: 'https://www.ccgp.gov.cn/b.htm' }))
    const projects = store.db.prepare('SELECT * FROM projects ORDER BY id').all()
    mergeProjects({ store, sourceProjectId: projects[0].id, targetProjectId: projects[1].id, actor: 'admin', rationale: 'same project' })
    ingest(store, source, parsed({ title: '测试项目合同公告', number: 'P-1', stage: '合同公告', url: 'https://www.ccgp.gov.cn/c.htm' }))
    assert.equal(listProjects({ store }).total, 1)
    assert.equal(getProjectDetail({ store, projectId: projects[1].id }).notices.length, 3)
    assert.equal(listProjects({ store, filters: { keyword: '合同公告' } }).total, 1)
  } finally { store.close() }
})

test('lifecycle sync preserves human or agent stage decisions and historical source roles', async () => {
  const { store, source } = await harness()
  try {
    ingest(store, source, parsed({ title: '测试项目招标公告', url: 'https://www.ccgp.gov.cn/preserve.htm' }))
    store.db.prepare("UPDATE notices SET stage_source='human',stage_code='candidate_publicity',source_role='aggregator'").run()
    syncProjectLifecycle(store)
    const notice = store.db.prepare('SELECT * FROM notices').get()
    assert.equal(notice.stage_source, 'human')
    assert.equal(notice.stage_code, 'candidate_publicity')
    assert.equal(notice.source_role, 'aggregator')
  } finally { store.close() }
})

test('merged project summarizes unfinished source lots and original evidence across the merge tree', async () => {
  const { store, source } = await harness()
  try {
    ingest(store, source, parsed({ title: '测试项目招标公告', number: 'P-1', url: 'https://www.ccgp.gov.cn/source.htm' }))
    ingest(store, source, parsed({ title: '测试项目中标结果公告', number: 'P-2', stage: '中标结果公告', url: 'https://www.ccgp.gov.cn/target.htm' }))
    const projects = store.db.prepare('SELECT * FROM projects ORDER BY id').all()
    const sourceProject = projects.find(project => project.project_number === 'P-1')
    const targetProject = projects.find(project => project.project_number === 'P-2')
    store.db.prepare("UPDATE notices SET source_role='aggregator' WHERE project_id=?").run(targetProject.id)
    mergeProjects({ store, sourceProjectId: sourceProject.id, targetProjectId: targetProject.id, actor: 'admin', rationale: 'same project' })
    const item = listProjects({ store }).items[0]
    assert.equal(item.stageCode, 'tender_notice')
    assert.equal(item.originStatus, 'original_confirmed')
    assert.equal(item.trackingStatus, 'active')
  } finally { store.close() }
})

test('canonical notice links preserve original and lead sources', async () => {
  const { store, source } = await harness()
  try {
    store.db.prepare('UPDATE sources SET config_json=? WHERE id=?').run(JSON.stringify({ ...source, role: 'aggregator', originalPublisher: false }), source.id)
    ingest(store, source, parsed({ title: '测试项目招标公告', url: 'https://www.ccgp.gov.cn/lead.htm' }))
    store.db.prepare('UPDATE sources SET config_json=? WHERE id=?').run(JSON.stringify(source), source.id)
    ingest(store, source, parsed({ title: '测试项目招标公告', url: 'https://www.ccgp.gov.cn/original.htm' }))
    const notices = store.db.prepare('SELECT * FROM notices ORDER BY rowid').all()
    assert.equal(notices.length, 2)
    assert.equal(notices[0].source_role, 'aggregator')
    assert.equal(notices[0].canonical_notice_id, notices[1].id)
    assert.equal(notices[1].canonical_notice_id, notices[1].id)
  } finally { store.close() }
})

test('project list uses the newest match per entity for profile and disposition filters', async () => {
  const { store, source } = await harness()
  try {
    ingest(store, source, parsed({ title: '测试项目招标公告', url: 'https://www.ccgp.gov.cn/match.htm' }))
    const project = store.db.prepare('SELECT id FROM projects').get()
    const timestamp = new Date().toISOString()
    store.db.prepare(`INSERT INTO match_results(id,profile_version,entity_type,entity_id,disposition,matches_json,reason,review_required,first_run_id,last_run_id,created_at,updated_at)
      VALUES ('new-match','v2','project',?,'needs_semantic_review',?,'new',1,'run-test','run-test',?,?)`).run(project.id, JSON.stringify([{ profileId: 'p2', moduleId: 'm2' }]), timestamp, timestamp)
    const item = listProjects({ store, filters: { profiles: ['p2'], dispositions: ['needs_semantic_review'] } }).items[0]
    assert.equal(item.id, project.id)
    assert.deepEqual(item.profileIds, ['p2'])
    assert.ok(item.dispositions.includes('needs_semantic_review'))
  } finally { store.close() }
})

test('merge and split are non-destructive and reflected by the project list', async () => {
  const { store, source } = await harness()
  try {
    ingest(store, source, parsed({ title: '测试项目招标公告', number: 'P-1', url: 'https://www.ccgp.gov.cn/a.htm' }))
    ingest(store, source, parsed({ title: '测试项目中标结果公告', number: 'P-2', stage: '中标结果公告', url: 'https://www.ccgp.gov.cn/b.htm' }))
    const projects = store.db.prepare('SELECT * FROM projects ORDER BY id').all()
    mergeProjects({ store, sourceProjectId: projects[0].id, targetProjectId: projects[1].id, actor: 'admin', rationale: '已核对为同一项目' })
    assert.equal(listProjects({ store }).total, 1)
    assert.equal(store.count('projects'), 2)
    assert.equal(store.count('notices'), 2)
    assert.equal(getProjectDetail({ store, projectId: projects[1].id }).notices.length, 2)
    splitProject({ store, projectId: projects[0].id, actor: 'admin', rationale: '撤销合并' })
    assert.equal(listProjects({ store }).total, 2)
  } finally { store.close() }
})

test('filtered project exports produce JSONL and CSV without exposing internal search text', async () => {
  const { store, source, config } = await harness()
  try {
    ingest(store, source, parsed({ title: '清华大学台式钻床采购项目招标公告', name: '清华大学台式钻床采购项目', url: 'https://www.ccgp.gov.cn/export.htm' }))
    const jsonl = await exportProjects({ store, config, filters: { keyword: '台式钻床' }, format: 'jsonl', actor: 'admin' })
    const json = JSON.parse(Buffer.from(jsonl.content, 'base64').toString('utf8'))
    assert.equal(json.project.projectName, '清华大学台式钻床采购项目')
    assert.equal(Object.hasOwn(json.project, '_search'), false)
    const csv = await exportProjects({ store, config, filters: {}, format: 'csv', actor: 'admin' })
    assert.match(Buffer.from(csv.content, 'base64').toString('utf8'), /项目名称/)
    await assert.rejects(exportProjects({ store, config, filters: {}, format: 'xlsx', actor: 'admin' }), error => error.code === 'EXPORT_OWNER_REQUIRED')
  } finally { store.close() }
})

test('CSV export neutralizes formula-leading external text', async () => {
  const { store, source, config } = await harness()
  try {
    ingest(store, source, parsed({ title: '=1+1', name: '=1+1', url: 'https://www.ccgp.gov.cn/formula.htm' }))
    const csv = await exportProjects({ store, config, filters: {}, format: 'csv', actor: 'admin' })
    assert.match(Buffer.from(csv.content, 'base64').toString('utf8'), /'=1\+1/)
  } finally { store.close() }
})

test('project full-text search supports Chinese substrings and short fallback', async () => {
  const { store, source } = await harness()
  try {
    ingest(store, source, parsed({ title: '清华大学台式钻床采购项目招标公告', name: '清华大学台式钻床采购项目', url: 'https://www.ccgp.gov.cn/search.htm' }))
    assert.equal(listProjects({ store, filters: { keyword: '台式钻床' } }).total, 1)
    assert.equal(listProjects({ store, filters: { keyword: '钻床' } }).total, 1)
    assert.equal(listProjects({ store, filters: { keyword: '不存在' } }).total, 0)
  } finally { store.close() }
})
