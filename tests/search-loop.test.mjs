import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../src/core/config.mjs'
import { openStore } from '../src/core/store.mjs'
import { startAgentSearch, searchAgentSource, fetchAgentPage, submitAgentExtraction, finishAgentSearch, getAgentSearchStatus, proposeAgentSource, quoteContainsAmount } from '../src/core/search-loop.mjs'
import { getAgentSearchConfig, saveAgentSearchConfig } from '../src/core/agent-search-config.mjs'
import { initializeConfigStore } from '../src/core/config-proposals.mjs'

const root = new URL('../', import.meta.url).pathname

async function harness() {
  const dir = await mkdtemp(join(tmpdir(), 'ti-agent-search-'))
  const config = await loadConfig(join(root, 'config/examples'))
  const source = config.sources.get('ccgp')
  source.enabled = true
  source.accessReview = { status: 'approved_for_conservative_public_poc', robots: 'allowed', reviewedBy: 'test-admin' }
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  store.db.prepare('INSERT INTO sources(id,config_json,enabled,updated_at) VALUES (?,?,?,?)').run(source.id, JSON.stringify(source), 1, new Date().toISOString())
  return { store, config, source, dir }
}

const inputFor = html => ({ html, finalUrl: 'https://www.ccgp.gov.cn/cggg/dfgg/cjgg/202612/t20261209_27842628.htm', url: 'https://www.ccgp.gov.cn/cggg/dfgg/cjgg/202612/t20261209_27842628.htm', retrievedAt: new Date().toISOString(), httpStatus: 200, contentType: 'text/html', headers: {} })

function extraction() {
  return {
    title: { value: '钳工实训基地建设(二次)结果公告（采购包1）', quote: '钳工实训基地建设(二次)结果公告（采购包1）' },
    fields: {
      projectName: { value: '钳工实训基地建设(二次)', quote: '钳工实训基地建设(二次)' },
      projectNumber: { value: '[350401]DT[CS]2026001-1', quote: '[350401]DT[CS]2026001-1' },
      buyerName: { value: '三明技师学院', quote: '三明技师学院' },
      regionRaw: { value: '三明市', quote: '三明市' },
      publishedAt: { value: '2026-12-09T08:46:00+08:00', quote: '2026年12月09日 08:46' },
      stage: { value: '中标（成交）结果公告', quote: '结果公告' },
      totalAmount: { value: '1099269', quote: '￥109.926900 万元（人民币）' },
    },
    lots: [{ fields: { lotName: { value: '采购包1', quote: '采购包1' } }, bids: [] }],
  }
}

test('agent search plan includes profiles, tracking queue and conservative budget', async () => {
  const { store, config } = await harness()
  try {
    const plan = startAgentSearch({ store, config, actor: 'agent', budget: { maxSearchRequests: 2 } })
    assert.equal(plan.budget.maxSearchRequests, 2)
    assert.ok(plan.profiles.length > 0)
    assert.ok(plan.queries.length > 0)
    assert.equal(plan.sources[0].id, 'ccgp')
  } finally { store.close() }
})

test('search budget is enforced and trace records query revisions', async () => {
  const { store, config } = await harness()
  try {
    const plan = startAgentSearch({ store, config, actor: 'agent', budget: { maxSearchRequests: 1, maxIterations: 1 } })
    assert.equal(plan.budget.maxIterations, 1)
    const clientFactory = () => ({ get: async url => ({ ...inputFor(await readFile(join(root, 'fixtures/public/ccgp-search-hr.html'), 'utf8')), url, finalUrl: url }) })
    const result = await searchAgentSource({ store, config, searchId: plan.searchId, sourceId: 'ccgp', query: '人力资源', reason: 'initial profile query', clientFactory })
    assert.ok(result.resultCount > 0)
    assert.equal(getAgentSearchStatus({ store, searchId: plan.searchId }).spent.iterations, 1)
    await assert.rejects(searchAgentSource({ store, config, searchId: plan.searchId, sourceId: 'ccgp', query: '薪酬', reason: 'revised query', clientFactory }), error => error.code === 'AGENT_SEARCH_BUDGET_EXCEEDED')
    assert.equal(getAgentSearchStatus({ store, searchId: plan.searchId }).trace.length, 2)
  } finally { store.close() }
})

test('agent cannot raise the human-configured budget cap', async () => {
  const { store, config, dir } = await harness()
  try {
    const storeDir = join(dir, 'config-store')
    await initializeConfigStore({ sourceConfigDir: config.root, storeDir, createdBy: 'admin' })
    await saveAgentSearchConfig({ sourceConfigDir: config.root, storeDir, actor: 'admin', expectedCurrentVersionId: (await getAgentSearchConfig({ sourceConfigDir: config.root, storeDir })).currentVersionId, budget: { maxSearchRequests: 1 } })
    config.rules.agentSearch = { maxSearchRequests: 1 }
    const plan = startAgentSearch({ store, config, actor: 'agent', budget: { maxSearchRequests: 20 } })
    assert.equal(plan.budget.maxSearchRequests, 1)
  } finally { store.close() }
})

test('tracking queries precede profile discovery', async () => {
  const { store, config } = await harness()
  try {
    const timestamp = new Date().toISOString()
    store.db.prepare("INSERT INTO projects(id,project_name,identity_status,raw_json,first_discovered_at,last_updated_at) VALUES ('p-track','跟踪项目名称','test','{}',?,?)").run(timestamp, timestamp)
    store.db.prepare("INSERT INTO procurement_rounds(id,project_id,round_hint,created_at) VALUES ('r-track','p-track','initial',?)").run(timestamp)
    store.db.prepare("INSERT INTO lots(id,round_id,lot_key,lot_name,current_stage,is_terminal,tracking_status,created_at,updated_at) VALUES ('l-track','r-track','key','一包','tender_notice',0,'active',?,?)").run(timestamp, timestamp)
    store.db.prepare("INSERT INTO tracking_queue(lot_id,priority,status) VALUES ('l-track',10,'active')").run()
    const plan = startAgentSearch({ store, config, actor: 'agent', budget: { maxSearchRequests: 2, trackingShare: 50 } })
    assert.equal(plan.queries[0], '跟踪项目名称')
  } finally { store.close() }
})

test('two consecutive zero-result searches stop further iteration', async () => {
  const { store, config } = await harness()
  try {
    const plan = startAgentSearch({ store, config, actor: 'agent', budget: { maxSearchRequests: 5, maxIterations: 5 } })
    const clientFactory = () => ({ get: async url => ({ ...inputFor('<html><body>empty</body></html>'), url, finalUrl: url }) })
    for (let index = 0; index < 2; index += 1) await searchAgentSource({ store, config, searchId: plan.searchId, sourceId: 'ccgp', query: '无结果', reason: 'broaden', clientFactory })
    await assert.rejects(searchAgentSource({ store, config, searchId: plan.searchId, sourceId: 'ccgp', query: '再试一次', reason: 'revise', clientFactory }), error => error.code === 'AGENT_SEARCH_NO_GAIN')
  } finally { store.close() }
})

test('structured extraction validates every quote and ingests as agent inference', async () => {
  const { store, config } = await harness()
  try {
    const plan = startAgentSearch({ store, config, actor: 'agent' })
    const html = await readFile(join(root, 'fixtures/public/ccgp-award-example.html'), 'utf8')
    const clientFactory = () => ({ get: async () => inputFor(html) })
    const page = await fetchAgentPage({ store, config, searchId: plan.searchId, sourceId: 'ccgp', url: inputFor(html).url, clientFactory })
    const value = extraction()
    const originalTitle = value.title
    value.title = { value: '完全编造的公告标题', quote: '三明技师学院' }
    await assert.rejects(submitAgentExtraction({ store, config, searchId: plan.searchId, rawDocumentId: page.rawDocumentId, extraction: value }), error => error.code === 'AGENT_EXTRACTION_VALUE_QUOTE_MISMATCH')
    value.title = { value: originalTitle.value }
    await assert.rejects(submitAgentExtraction({ store, config, searchId: plan.searchId, rawDocumentId: page.rawDocumentId, extraction: value }), error => error.code === 'AGENT_EXTRACTION_QUOTE_REQUIRED')
    value.title = originalTitle
    value.fields.buyerName.quote = '不存在的原文'
    await assert.rejects(submitAgentExtraction({ store, config, searchId: plan.searchId, rawDocumentId: page.rawDocumentId, extraction: value }), error => error.code === 'AGENT_EXTRACTION_QUOTE_NOT_FOUND')
    value.fields.buyerName.value = '完全编造的采购单位'
    value.fields.buyerName.quote = '三明技师学院'
    await assert.rejects(submitAgentExtraction({ store, config, searchId: plan.searchId, rawDocumentId: page.rawDocumentId, extraction: value }), error => error.code === 'AGENT_EXTRACTION_VALUE_QUOTE_MISMATCH')
    value.fields.buyerName.value = '三明技师学院'
    const result = await submitAgentExtraction({ store, config, searchId: plan.searchId, rawDocumentId: page.rawDocumentId, extraction: value })
    assert.equal(result.claimType, 'agent_inferred')
    assert.equal(result.stageCode, 'award_result')
    assert.equal(store.count('projects'), 1)
    assert.equal(store.db.prepare('SELECT stage_source FROM notices').get().stage_source, 'agent')
    assert.equal(store.db.prepare('SELECT current_stage,is_terminal FROM lots').get().current_stage, 'award_result')
    assert.equal(store.db.prepare('SELECT is_terminal FROM lots').get().is_terminal, 1)
    const finished = finishAgentSearch({ store, searchId: plan.searchId, status: 'completed' })
    assert.equal(finished.status, 'completed')
    assert.equal(finished.detailFetches, 1)
    const second = startAgentSearch({ store, config, actor: 'agent' })
    assert.ok(second.searchId)
  } finally { store.close() }
})

test('a raw document cannot be reused across search runs to bypass budgets', async () => {
  const { store, config } = await harness()
  try {
    const first = startAgentSearch({ store, config, actor: 'agent' })
    const html = await readFile(join(root, 'fixtures/public/ccgp-award-example.html'), 'utf8')
    const page = await fetchAgentPage({ store, config, searchId: first.searchId, sourceId: 'ccgp', url: inputFor(html).url, clientFactory: () => ({ get: async () => inputFor(html) }) })
    const second = startAgentSearch({ store, config, actor: 'agent', mode: 'tracking', budget: { maxTokens: 1 } })
    await assert.rejects(submitAgentExtraction({ store, config, searchId: second.searchId, rawDocumentId: page.rawDocumentId, extraction: extraction() }), error => error.code === 'AGENT_EXTRACTION_RAW_DOCUMENT_NOT_OWNED')
    assert.equal(store.count('projects'), 0)
  } finally { store.close() }
})

test('aggregator extraction cannot become verified facts', async () => {
  const { store, config, source } = await harness()
  try {
    store.db.prepare('UPDATE sources SET config_json=? WHERE id=?').run(JSON.stringify({ ...source, role: 'aggregator', originalPublisher: false }), source.id)
    const plan = startAgentSearch({ store, config, actor: 'agent' })
    const html = await readFile(join(root, 'fixtures/public/ccgp-award-example.html'), 'utf8')
    const page = await fetchAgentPage({ store, config, searchId: plan.searchId, sourceId: 'ccgp', url: inputFor(html).url, clientFactory: () => ({ get: async () => inputFor(html) }) })
    await assert.rejects(submitAgentExtraction({ store, config, searchId: plan.searchId, rawDocumentId: page.rawDocumentId, extraction: extraction() }), error => error.code === 'AGGREGATOR_EXTRACTION_NOT_ORIGINAL')
    assert.equal(store.count('projects'), 0)
  } finally { store.close() }
})

test('agent search budget is human-configurable and versioned', async () => {
  const { store, config, dir } = await harness()
  try {
    const storeDir = join(dir, 'config-store')
    await initializeConfigStore({ sourceConfigDir: config.root, storeDir, createdBy: 'admin' })
    const before = await getAgentSearchConfig({ sourceConfigDir: config.root, storeDir })
    const saved = await saveAgentSearchConfig({ sourceConfigDir: config.root, storeDir, actor: 'admin', expectedCurrentVersionId: before.currentVersionId, budget: { maxSearchRequests: 3, maxIterations: 2, trackingShare: 70 } })
    assert.equal(saved.budget.maxSearchRequests, 3)
    assert.equal(saved.budget.trackingShare, 70)
    await assert.rejects(saveAgentSearchConfig({ sourceConfigDir: config.root, storeDir, actor: 'admin', expectedCurrentVersionId: saved.currentVersionId, budget: { maxSearchRequests: -1 } }), error => error.code === 'AGENT_BUDGET_VALUE_INVALID')
  } finally { store.close() }
})

test('agent can propose but never enable a new source', async () => {
  const { store } = await harness()
  try {
    const result = proposeAgentSource({ store, name: '新发现网站', url: 'https://example.com/list', evidence: '搜索结果中发现公开公告链接' })
    assert.equal(result.enabled, false)
    assert.equal(result.requiresHumanApproval, true)
    assert.equal(store.get('source_candidates', 'id', result.candidateId).status, 'candidate')
  } finally { store.close() }
})

test('a request key makes start idempotent and finish writes a receipt', async () => {
  const { store, config } = await harness()
  try {
    const first = startAgentSearch({ store, config, actor: 'agent', requestKey: 'retry-key-0001' })
    const second = startAgentSearch({ store, config, actor: 'agent', requestKey: 'retry-key-0001' })
    assert.equal(second.searchId, first.searchId)
    assert.equal(second.runId, first.runId)
    assert.equal(second.idempotent, true)
    assert.equal(store.count('agent_search_runs'), 1)
    const finished = finishAgentSearch({ store, searchId: first.searchId, status: 'completed', reason: 'done' })
    assert.equal(finished.receipt.status, 'completed')
    assert.equal(finished.receipt.requestKey, 'retry-key-0001')
    const status = getAgentSearchStatus({ store, searchId: first.searchId })
    assert.equal(status.requestKey, 'retry-key-0001')
    assert.equal(status.receipt.status, 'completed')
    const replayed = startAgentSearch({ store, config, actor: 'agent', requestKey: 'retry-key-0001' })
    assert.equal(replayed.status, 'completed')
    assert.equal(replayed.idempotent, true)
    const other = startAgentSearch({ store, config, actor: 'agent', requestKey: 'retry-key-0002' })
    assert.notEqual(other.searchId, first.searchId)
    assert.equal(other.idempotent, false)
  } finally { store.close() }
})

test('request keys are bounded and invalid keys fail before any run is created', async () => {
  const { store, config } = await harness()
  try {
    assert.throws(() => startAgentSearch({ store, config, actor: 'agent', requestKey: 'short' }), /AGENT_SEARCH_REQUEST_KEY_INVALID/)
    assert.throws(() => startAgentSearch({ store, config, actor: 'agent', requestKey: 'x'.repeat(201) }), /AGENT_SEARCH_REQUEST_KEY_INVALID/)
    assert.equal(store.count('agent_search_runs'), 0)
  } finally { store.close() }
})

test('money quotes may carry labels but must contain the same amount', () => {
  assert.equal(quoteContainsAmount('总中标金额￥105.300000 万元（人民币）', '1053000.00'), true)
  assert.equal(quoteContainsAmount('中标金额：105.3万元', '1053000.00'), true)
  assert.equal(quoteContainsAmount('预算 200 万元，限价 300 万元', '2000000.00'), true)
  assert.equal(quoteContainsAmount('预算 200 万元，限价 300 万元', '1053000.00'), false)
  assert.equal(quoteContainsAmount('2026001', '2026001.00'), false)
})
