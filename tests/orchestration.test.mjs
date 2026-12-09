import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { loadConfig } from '../src/core/config.mjs'
import { openStore } from '../src/core/store.mjs'
import { MIGRATIONS, SCHEMA_VERSION } from '../src/core/schema.mjs'
import { resolveAgentBudget, startAgentSearch, finishAgentSearch, getAgentSearchStatus } from '../src/core/search-loop.mjs'
import { runDelegation, runDelegations, runQueryPipeline, buildExtractorPrompt } from '../src/core/orchestration.mjs'
import { saveAgentSearchConfig, getAgentSearchConfig } from '../src/core/agent-search-config.mjs'
import { initializeConfigStore, getCurrentConfigVersion } from '../src/core/config-proposals.mjs'

const root = new URL('../', import.meta.url).pathname
const sha256 = value => createHash('sha256').update(value).digest('hex')

async function harness(budget = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'ti-orchestration-'))
  const config = await loadConfig(join(root, 'config/examples'))
  const source = config.sources.get('ccgp')
  source.enabled = true
  source.accessReview = { status: 'approved_for_conservative_public_poc', robots: 'allowed', reviewedBy: 'test-admin' }
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  store.db.prepare('INSERT INTO sources(id,config_json,enabled,updated_at) VALUES (?,?,?,?)').run(source.id, JSON.stringify(source), 1, new Date().toISOString())
  const plan = startAgentSearch({ store, config, actor: 'test-agent', budget })
  return { store, config, dir, plan }
}

function fakeDispatch(outcomes = [], log = { calls: [], inFlight: 0, maxInFlight: 0 }) {
  let index = 0
  const dispatch = async ({ preset, prompt, outputSchema, maxTokens }) => {
    const outcome = typeof outcomes === 'function' ? outcomes({ preset, prompt, index }) : (outcomes[index++] ?? outcomes.at(-1) ?? {})
    log.calls.push({ preset, prompt, outputSchema, maxTokens })
    const childId = `fake-child-${log.calls.length}`
    if (outcome.throwSync) throw Object.assign(new Error(outcome.throwSync), { code: outcome.throwCode ?? 'DISPATCH_FAILED' })
    log.inFlight += 1
    log.maxInFlight = Math.max(log.maxInFlight, log.inFlight)
    let disposed = false
    return {
      childId,
      dispose: async () => { disposed = true },
      result: (async () => {
        try {
          if (outcome.delayMs) await new Promise(resolve => setTimeout(resolve, outcome.delayMs))
          return { structured: outcome.structured ?? null, output: outcome.output ?? [], stopReason: outcome.stopReason ?? 'completed', diagnostic: outcome.diagnostic ?? null, usage: outcome.usage === undefined ? { inputTokens: 10, outputTokens: 5, totalTokens: 15 } : outcome.usage }
        } finally {
          log.inFlight -= 1
        }
      })(),
      get disposed() { return disposed },
    }
  }
  dispatch.log = log
  return dispatch
}

const delegationRow = (store, delegationId) => store.db.prepare('SELECT * FROM agent_search_delegations WHERE delegation_id=?').get(delegationId)

test('schema is version 9 and ships the human-channel, request-key and deliverable migrations', () => {
  assert.equal(SCHEMA_VERSION, 9)
  assert.equal(MIGRATIONS.at(-1).version, 9)
  assert.match(MIGRATIONS.at(-1).sql, /deliverable_versions/)
  assert.match(MIGRATIONS.at(-2).sql, /request_key/)
  assert.match(MIGRATIONS.at(-3).sql, /identity_assurance/)
  assert.deepEqual(MIGRATIONS.at(-3).sql.match(/ADD COLUMN (channel|identity_assurance|auth_method|session_principal)/g)?.length, 4)
})

test('child budget keys resolve with defaults and hard limits, and the save API accepts them', async () => {
  const { store, config } = await harness()
  try {
    const defaults = resolveAgentBudget(config)
    assert.equal(defaults.maxChildSpawns, 12)
    assert.equal(defaults.maxConcurrentChildren, 3)
    assert.equal(defaults.maxChildTokens, 120000)
    const clamped = resolveAgentBudget(config, { maxChildSpawns: 999, maxConcurrentChildren: 99, maxChildTokens: 10_000_000 })
    assert.equal(clamped.maxChildSpawns, 40)
    assert.equal(clamped.maxConcurrentChildren, 6)
    assert.equal(clamped.maxChildTokens, 600000)
  } finally { store.close() }

  const dir = await mkdtemp(join(tmpdir(), 'ti-orchestration-config-'))
  const storeDir = join(dir, 'config-store')
  await initializeConfigStore({ sourceConfigDir: join(root, 'config/examples'), storeDir, createdBy: 'test-admin' })
  const current = await getCurrentConfigVersion(storeDir)
  const saved = await saveAgentSearchConfig({ sourceConfigDir: join(root, 'config/examples'), storeDir, actor: 'admin', expectedCurrentVersionId: current.versionId, budget: { maxChildSpawns: 8, maxConcurrentChildren: 2, maxChildTokens: 90000 } })
  assert.equal(saved.budget.maxChildSpawns, 8)
  const loaded = await getAgentSearchConfig({ sourceConfigDir: join(root, 'config/examples'), storeDir })
  assert.equal(loaded.configured.maxConcurrentChildren, 2)
  await assert.rejects(
    saveAgentSearchConfig({ sourceConfigDir: join(root, 'config/examples'), storeDir, actor: 'admin', expectedCurrentVersionId: saved.currentVersionId, budget: { maxChildSpawns: 1, wrongKey: 2 } }),
    error => error.code === 'AGENT_BUDGET_FIELD_INVALID',
  )
  await assert.rejects(
    saveAgentSearchConfig({ sourceConfigDir: join(root, 'config/examples'), storeDir, actor: 'admin', expectedCurrentVersionId: saved.currentVersionId, budget: { maxChildSpawns: 0 } }),
    error => error.code === 'AGENT_BUDGET_VALUE_INVALID',
  )
})

test('an exhausted child spawn budget refuses before dispatch', async () => {
  const { store, plan } = await harness({ maxChildSpawns: 1 })
  try {
    const dispatch = fakeDispatch([{ structured: { ok: true } }])
    const first = await runDelegation({ store, searchId: plan.searchId, role: 'extractor', preset: 'tender-extractor', prompt: 'one', outputSchema: { type: 'object' }, dispatch })
    assert.equal(first.status, 'completed')
    await assert.rejects(
      runDelegation({ store, searchId: plan.searchId, role: 'extractor', preset: 'tender-extractor', prompt: 'two', outputSchema: { type: 'object' }, dispatch }),
      error => error.code === 'AGENT_SEARCH_BUDGET_EXCEEDED',
    )
    assert.equal(dispatch.log.calls.length, 1)
    assert.equal(JSON.parse(store.db.prepare('SELECT spent_json FROM agent_search_runs WHERE search_id=?').get(plan.searchId).spent_json).childSpawns, 1)
  } finally { store.close() }
})

test('concurrent delegations stay within the configured cap and keep input order', async () => {
  const { store, plan } = await harness({ maxChildSpawns: 10, maxConcurrentChildren: 2 })
  try {
    const dispatch = fakeDispatch([{ delayMs: 25, structured: { n: 0 } }, { delayMs: 10, structured: { n: 1 } }, { delayMs: 5, structured: { n: 2 } }, { delayMs: 15, structured: { n: 3 } }, { delayMs: 5, structured: { n: 4 } }])
    const results = await runDelegations({ store, searchId: plan.searchId, role: 'extractor', preset: 'tender-extractor', tasks: [0, 1, 2, 3, 4].map(n => ({ prompt: `page-${n}` })), dispatch })
    assert.equal(results.length, 5)
    assert.deepEqual(results.map(result => result.structured.n), [0, 1, 2, 3, 4])
    assert.ok(dispatch.log.maxInFlight <= 2, `max in flight ${dispatch.log.maxInFlight}`)
  } finally { store.close() }
})

test('reported usage is summed, missing usage stays null, and the token cap blocks only later spawns', async () => {
  const { store, plan } = await harness({ maxChildSpawns: 10, maxChildTokens: 1000 })
  try {
    const dispatch = fakeDispatch([
      { structured: { ok: 1 }, usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15, cacheReadTokens: 2 } },
      { structured: { ok: 2 }, usage: null },
    ])
    const first = await runDelegation({ store, searchId: plan.searchId, role: 'extractor', preset: 'tender-extractor', prompt: 'one', outputSchema: { type: 'object' }, dispatch })
    assert.equal(first.status, 'completed')
    assert.equal(first.usage.totalTokens, 15)
    const second = await runDelegation({ store, searchId: plan.searchId, role: 'extractor', preset: 'tender-extractor', prompt: 'two', outputSchema: { type: 'object' }, dispatch })
    assert.equal(second.status, 'completed')
    assert.equal(second.usage, null)
    const spent = JSON.parse(store.db.prepare('SELECT spent_json FROM agent_search_runs WHERE search_id=?').get(plan.searchId).spent_json)
    assert.equal(spent.childTokensReported.totalTokens, 15)
    assert.equal(spent.childTokensReported.missingUsageChildren, 1)
    assert.equal(delegationRow(store, second.delegationId).usage_json, null)
  } finally { store.close() }

  const capped = await harness({ maxChildSpawns: 10, maxChildTokens: 15 })
  try {
    const dispatch = fakeDispatch([{ structured: { ok: 1 }, usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 } }])
    const first = await runDelegation({ store: capped.store, searchId: capped.plan.searchId, role: 'extractor', preset: 'tender-extractor', prompt: 'one', outputSchema: { type: 'object' }, dispatch })
    assert.equal(first.status, 'completed')
    await assert.rejects(
      runDelegation({ store: capped.store, searchId: capped.plan.searchId, role: 'extractor', preset: 'tender-extractor', prompt: 'two', outputSchema: { type: 'object' }, dispatch }),
      error => error.code === 'AGENT_SEARCH_BUDGET_EXCEEDED',
    )
    assert.equal(dispatch.log.calls.length, 1)
  } finally { capped.store.close() }
})

test('extractor prompts carry page text but no search id, and a missing structured result is a failure', async () => {
  const { store, plan } = await harness()
  try {
    const pageText = '正文：钳工实训基地建设(二次)结果公告，采购包1，成交金额109.9269万元。'
    const prompt = buildExtractorPrompt({ title: '钳工实训基地建设(二次)结果公告', pageText })
    assert.ok(prompt.includes('钳工实训基地建设'))
    assert.equal(prompt.includes(plan.searchId), false)
    assert.equal(prompt.includes('tender_submit_extraction'), false)
    const dispatch = fakeDispatch([{ stopReason: 'completed', structured: null }])
    const result = await runDelegation({ store, searchId: plan.searchId, role: 'extractor', preset: 'tender-extractor', prompt, outputSchema: { type: 'object' }, dispatch })
    assert.equal(result.status, 'failed')
    assert.equal(result.structured, null)
    assert.equal(result.error.code, 'CHILD_STRUCTURED_OUTPUT_MISSING')
  } finally { store.close() }
})

test('a reviewer failure is reported as not reviewed and flagged for human review', async () => {
  const { store, plan } = await harness()
  try {
    const dispatch = fakeDispatch([{ stopReason: 'error', structured: null, diagnostic: 'model route failed' }])
    const result = await runDelegation({ store, searchId: plan.searchId, role: 'reviewer', preset: 'tender-reviewer', prompt: 'review this', outputSchema: { type: 'object' }, dispatch })
    assert.equal(result.status, 'failed')
    assert.equal(result.reviewStatus, 'not_reviewed')
    assert.equal(result.requiresHumanReview, true)
  } finally { store.close() }
})

test('delegation rows keep hashes and usage but never prompts or page text', async () => {
  const { store, plan } = await harness()
  try {
    const prompt = 'secret page text 内部正文不得落库'
    const structured = { title: '公告标题', totalAmount: null }
    const dispatch = fakeDispatch([{ structured }])
    const result = await runDelegation({ store, searchId: plan.searchId, role: 'extractor', preset: 'tender-extractor', prompt, outputSchema: { type: 'object' }, dispatch })
    const row = delegationRow(store, result.delegationId)
    assert.equal(row.prompt_sha256, sha256(prompt))
    assert.equal(row.result_sha256, sha256(JSON.stringify(structured)))
    assert.equal(JSON.stringify(row).includes('内部正文'), false)
    assert.equal(Object.hasOwn(row, 'prompt'), false)
    assert.equal(row.role, 'extractor')
    assert.equal(row.preset, 'tender-extractor')
    assert.equal(row.status, 'completed')
    assert.equal(JSON.parse(row.usage_json).totalTokens, 15)
    const trace = getAgentSearchStatus({ store, searchId: plan.searchId }).trace
    assert.ok(trace.some(entry => entry.action === 'delegate' && entry.delegationId === result.delegationId))
    assert.ok(trace.some(entry => entry.action === 'delegate_end' && entry.delegationId === result.delegationId))
  } finally { store.close() }
})

test('an expired search refuses new delegations even when budget remains', async () => {
  const { store, plan } = await harness({ maxDurationSeconds: 1 })
  try {
    const dispatch = fakeDispatch([{ structured: { ok: true } }])
    const later = () => new Date(Date.now() + 5000)
    await assert.rejects(
      runDelegation({ store, searchId: plan.searchId, role: 'extractor', preset: 'tender-extractor', prompt: 'late', outputSchema: { type: 'object' }, dispatch, now: later }),
      error => error.code === 'AGENT_SEARCH_DEADLINE_EXCEEDED',
    )
    assert.equal(dispatch.log.calls.length, 0)
  } finally { store.close() }
})

test('a v5 database migrates to the current schema with a backup and keeps old search rows readable', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-v6-migrate-'))
  const dbPath = join(dir, 'intelligence.sqlite')
  const v5Migrations = MIGRATIONS.filter(migration => migration.version <= 5)
  const old = openStore(dbPath, join(dir, 'snapshots'), { migrations: v5Migrations })
  old.db.prepare('INSERT INTO collection_runs(run_id,task_id,config_hash,status,started_at,summary_json,metrics_json) VALUES (?,?,?,?,?,?,?)').run('run-old', 'agent-search-discovery', 'hash', 'completed', new Date().toISOString(), '{}', '{}')
  old.db.prepare(`INSERT INTO agent_search_runs(search_id,collection_run_id,status,budget_json,spent_json,trace_json,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?)`).run('search-old', 'run-old', 'completed', JSON.stringify({ maxSearchRequests: 6 }), JSON.stringify({ searchRequests: 1, detailFetches: 0, iterations: 1, tokensEstimated: 10, startedAt: new Date().toISOString() }), '[]', new Date().toISOString(), new Date().toISOString())
  assert.equal(old.db.prepare('PRAGMA user_version').get().user_version, 5)
  old.close()

  const store = openStore(dbPath, join(dir, 'snapshots'))
  try {
    assert.equal(store.db.prepare('PRAGMA user_version').get().user_version, SCHEMA_VERSION)
    assert.ok(store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='agent_search_delegations'").get())
    const decisionColumns = store.db.prepare('PRAGMA table_info(review_decisions)').all().map(row => row.name)
    assert.ok(decisionColumns.includes('channel') && decisionColumns.includes('identity_assurance') && decisionColumns.includes('auth_method') && decisionColumns.includes('session_principal'))
    const backups = (await readdir(dir)).filter(name => name.startsWith('intelligence.sqlite.bak-v5-'))
    assert.equal(backups.length, 1)
    const backup = new DatabaseSync(join(dir, backups[0]))
    try { assert.equal(backup.prepare('PRAGMA user_version').get().user_version, 5) } finally { backup.close() }
    const row = store.db.prepare('SELECT * FROM agent_search_runs WHERE search_id=?').get('search-old')
    assert.equal(JSON.parse(row.spent_json).searchRequests, 1)
    assert.equal(store.migration.from, 5)
    assert.deepEqual(store.migration.applied, [6, 7, 8, 9])
  } finally { store.close() }
})

test('a running delegation whose search was interrupted is recovered on open', async () => {
  const { store, plan, dir } = await harness()
  try {
    store.db.prepare(`INSERT INTO agent_search_delegations(delegation_id,search_id,role,child_session_id,preset,status,prompt_sha256,started_at)
      VALUES (?,?,?,?,?,?,?,?)`).run('delegation-stale', plan.searchId, 'extractor', 'child-x', 'tender-extractor', 'running', sha256('p'), new Date().toISOString())
    finishAgentSearch({ store, searchId: plan.searchId, status: 'interrupted', reason: 'test' })
  } finally { store.close() }
  const reopened = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  try {
    const row = reopened.db.prepare('SELECT * FROM agent_search_delegations WHERE delegation_id=?').get('delegation-stale')
    assert.equal(row.status, 'interrupted')
  } finally { reopened.close() }
})

const seeded = { notice: 'notice-pipeline', lot: 'lot-pipeline', round: 'round-pipeline', project: 'project-pipeline', raw: 'raw-pipeline' }

function seedNoticeLot(store, sourceId, { withLot = true } = {}) {
  const now = new Date().toISOString()
  store.db.prepare('INSERT INTO projects(id,project_number,project_name,identity_status,raw_json,first_discovered_at,last_updated_at) VALUES (?,?,?,?,?,?,?)').run(seeded.project, 'PN-1', '项目', 'confirmed', '{}', now, now)
  store.db.prepare('INSERT INTO procurement_rounds(id,project_id,round_hint,round_label,raw_json,created_at) VALUES (?,?,?,?,?,?)').run(seeded.round, seeded.project, 'initial', 'initial', '{}', now)
  store.db.prepare('INSERT INTO raw_documents(id,source_id,url,final_url,retrieved_at,http_status,content_type,headers_json,content_hash,snapshot_path,text_content,parser_version,kind,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(seeded.raw, sourceId, 'https://example.com/n', 'https://example.com/n', now, 200, 'text/html', '{}', 'hash', '/tmp/n.html', '正文', 'test', 'notice', now)
  store.db.prepare('INSERT INTO notices(id,source_id,url,project_id,round_id,title,notice_type,content_text,latest_raw_document_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(seeded.notice, sourceId, 'https://example.com/n', seeded.project, seeded.round, '标题', '公告', '正文', seeded.raw, now, now)
  if (withLot) {
    store.db.prepare('INSERT INTO lots(id,round_id,lot_key,lot_name,content_text,raw_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)').run(seeded.lot, seeded.round, 'lot-1', '采购包1', '', '{}', now, now)
    store.db.prepare('INSERT INTO notice_lots(notice_id,lot_id) VALUES (?,?)').run(seeded.notice, seeded.lot)
  }
}

function pipelinePorts({ candidates = [], pageText = '正文 钳工实训基地 采购包1 109.9269万元', submitError = null, noticeId = null } = {}) {
  const calls = { fetch: [], submit: [], review: [] }
  return {
    calls,
    search: async () => ({ candidates }),
    fetchPage: async ({ url }) => { calls.fetch.push(url); return { rawDocumentId: `doc-${url}`, title: '标题', text: pageText } },
    submit: async ({ rawDocumentId }) => { if (submitError) throw Object.assign(new Error(submitError), { code: submitError }); calls.submit.push(rawDocumentId); return { noticeId, stageCode: 'tender_notice' } },
    review: async ({ input }) => { calls.review.push(input); return { reviewId: 'review-x' } },
  }
}

const EXTRACTION = { title: { value: '钳工实训基地建设结果公告', quote: '钳工实训基地' }, fields: {}, lots: [] }
const JUDGEMENT = { relevant: true, matchDegree: 'high', reason: '与目标业务一致', evidenceQuotes: ['钳工实训基地'], needsHumanReview: false }

test('one query pipeline keeps page text in children and reviews every lot', async () => {
  const { store, plan, config } = await harness({ maxChildSpawns: 10 })
  try {
    seedNoticeLot(store, 'ccgp')
    const ports = pipelinePorts({ candidates: [{ url: 'https://a.example/1', title: 'A' }, { url: 'https://b.example/2', title: 'B' }], noticeId: seeded.notice })
    const dispatch = fakeDispatch(({ preset }) => preset === 'tender-searcher' ? { structured: { picks: [{ index: 1, reason: '原始发布页' }] } } : preset === 'tender-extractor' ? { structured: EXTRACTION } : { structured: JUDGEMENT })
    const result = await runQueryPipeline({ store, config, searchId: plan.searchId, sourceId: 'ccgp', query: '钳工', reason: 'profile term', search: ports.search, fetchPage: ports.fetchPage, submit: ports.submit, dispatch, review: ports.review })
    assert.equal(result.status, 'completed')
    assert.equal(result.triageStatus, 'completed')
    assert.equal(ports.calls.fetch.length, 1)
    assert.equal(result.pages.length, 1)
    assert.equal(result.pages[0].reviewStatus, 'completed')
    assert.equal(ports.calls.review.length, 1)
    assert.equal(ports.calls.review[0].entityId, seeded.lot)
    assert.deepEqual(ports.calls.review[0].evidenceQuotes, ['钳工实训基地'])
    assert.equal(JSON.stringify(result).includes('采购包1 109.9269'), false)
  } finally { store.close() }
})

test('a failed triage falls back to candidate order within maxPages', async () => {
  const { store, plan, config } = await harness({ maxChildSpawns: 10 })
  try {
    const ports = pipelinePorts({ candidates: [{ url: 'https://a/1', title: 'A' }, { url: 'https://b/2', title: 'B' }, { url: 'https://c/3', title: 'C' }] })
    const dispatch = fakeDispatch(({ preset }) => preset === 'tender-searcher' ? { stopReason: 'error' } : { structured: EXTRACTION })
    const result = await runQueryPipeline({ store, config, searchId: plan.searchId, sourceId: 'ccgp', query: 'q', reason: 'r', search: ports.search, fetchPage: ports.fetchPage, submit: ports.submit, dispatch, review: ports.review, maxPages: 2 })
    assert.equal(result.triageStatus, 'failed')
    assert.equal(ports.calls.fetch.length, 2)
    assert.deepEqual(ports.calls.fetch, ['https://a/1', 'https://b/2'])
  } finally { store.close() }
})

test('an exhausted fetch budget stops fetching and reports errors, not zero results', async () => {
  const { store, plan, config } = await harness({ maxChildSpawns: 10 })
  try {
    const ports = pipelinePorts({ candidates: [{ url: 'https://a/1', title: 'A' }, { url: 'https://b/2', title: 'B' }] })
    ports.fetchPage = async () => { throw Object.assign(new Error('AGENT_SEARCH_BUDGET_EXCEEDED: detailFetches budget exhausted'), { code: 'AGENT_SEARCH_BUDGET_EXCEEDED' }) }
    const dispatch = fakeDispatch(({ preset }) => preset === 'tender-searcher' ? { structured: { picks: [{ index: 0, reason: 'x' }, { index: 1, reason: 'y' }] } } : { structured: EXTRACTION })
    const result = await runQueryPipeline({ store, config, searchId: plan.searchId, sourceId: 'ccgp', query: 'q', reason: 'r', search: ports.search, fetchPage: ports.fetchPage, submit: ports.submit, dispatch, review: ports.review })
    assert.equal(result.budgetExhausted, true)
    assert.equal(result.status, 'completed_with_errors')
    assert.equal(dispatch.log.calls.some(call => call.preset === 'tender-extractor'), false)
  } finally { store.close() }
})

test('a child without structured output fails that page and never submits it', async () => {
  const { store, plan, config } = await harness({ maxChildSpawns: 10 })
  try {
    const ports = pipelinePorts({ candidates: [{ url: 'https://a/1', title: 'A' }] })
    const dispatch = fakeDispatch([{ stopReason: 'completed', structured: null }])
    const result = await runQueryPipeline({ store, config, searchId: plan.searchId, sourceId: 'ccgp', query: 'q', reason: 'r', search: ports.search, fetchPage: ports.fetchPage, submit: ports.submit, dispatch, review: ports.review })
    assert.equal(result.status, 'completed_with_errors')
    assert.equal(result.pages[0].status, 'extraction_failed')
    assert.equal(ports.calls.submit.length, 0)
  } finally { store.close() }
})

test('a failed reviewer marks the page not reviewed and requires human review', async () => {
  const { store, plan, config } = await harness({ maxChildSpawns: 10 })
  try {
    seedNoticeLot(store, 'ccgp')
    const ports = pipelinePorts({ candidates: [{ url: 'https://a/1', title: 'A' }], noticeId: seeded.notice })
    const dispatch = fakeDispatch(({ preset }) => preset === 'tender-extractor' ? { structured: EXTRACTION } : { stopReason: 'error' })
    const result = await runQueryPipeline({ store, config, searchId: plan.searchId, sourceId: 'ccgp', query: 'q', reason: 'r', search: ports.search, fetchPage: ports.fetchPage, submit: ports.submit, dispatch, review: ports.review })
    assert.equal(result.pages[0].reviewStatus, 'not_reviewed')
    assert.equal(result.pages[0].requiresHumanReview, true)
    assert.equal(result.status, 'completed_with_errors')
    assert.equal(ports.calls.review.length, 0)
  } finally { store.close() }
})

test('search status exposes per-role delegation totals, tokens and review failure', async () => {
  const { store, plan } = await harness({ maxChildSpawns: 10 })
  try {
    const dispatch = fakeDispatch([
      { structured: { ok: 1 }, usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 } },
      { stopReason: 'error', structured: null, usage: null },
    ])
    await runDelegation({ store, searchId: plan.searchId, role: 'extractor', preset: 'tender-extractor', prompt: 'one', outputSchema: { type: 'object' }, dispatch })
    await runDelegation({ store, searchId: plan.searchId, role: 'reviewer', preset: 'tender-reviewer', prompt: 'two', outputSchema: { type: 'object' }, dispatch })
    const status = getAgentSearchStatus({ store, searchId: plan.searchId })
    const extractor = status.delegations.byRole.find(entry => entry.role === 'extractor')
    assert.equal(extractor.total, 1)
    assert.equal(extractor.completed, 1)
    assert.equal(extractor.totalTokens, 15)
    assert.equal(status.delegations.reviewFailed, true)
    assert.equal(status.delegations.recent.length, 2)
    assert.equal(status.spent.childSpawns, 2)
  } finally { store.close() }
})

test('a notice without lots is reviewed at project level when a project match exists', async () => {
  const { store, plan, config } = await harness({ maxChildSpawns: 10 })
  try {
    seedNoticeLot(store, 'ccgp', { withLot: false })
    const now = new Date().toISOString()
    store.db.prepare('INSERT INTO match_results(id,profile_version,entity_type,entity_id,disposition,matches_json,reason,first_run_id,last_run_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run('match-project', 'v1', 'project', seeded.project, 'candidate', '[]', '确定性筛查命中', plan.runId, plan.runId, now, now)
    const ports = pipelinePorts({ candidates: [{ url: 'https://a/1', title: 'A' }], noticeId: seeded.notice })
    const dispatch = fakeDispatch(({ preset }) => preset === 'tender-extractor' ? { structured: EXTRACTION } : { structured: JUDGEMENT })
    const result = await runQueryPipeline({ store, config, searchId: plan.searchId, sourceId: 'ccgp', query: 'q', reason: 'r', search: ports.search, fetchPage: ports.fetchPage, submit: ports.submit, dispatch, review: ports.review })
    assert.equal(result.pages[0].reviewStatus, 'completed')
    assert.equal(ports.calls.review.length, 1)
    assert.equal(ports.calls.review[0].entityType, 'project')
    assert.equal(ports.calls.review[0].entityId, seeded.project)
  } finally { store.close() }
})

test('a malformed reviewer run is retried once before marking the page unreviewed', async () => {
  const { store, plan, config } = await harness({ maxChildSpawns: 10 })
  try {
    seedNoticeLot(store, 'ccgp')
    let reviewerCalls = 0
    const ports = pipelinePorts({ candidates: [{ url: 'https://a/1', title: 'A' }], noticeId: seeded.notice })
    const dispatch = fakeDispatch(({ preset }) => {
      if (preset === 'tender-extractor') return { structured: EXTRACTION }
      reviewerCalls += 1
      return reviewerCalls === 1 ? { stopReason: 'error' } : { structured: JUDGEMENT }
    })
    const result = await runQueryPipeline({ store, config, searchId: plan.searchId, sourceId: 'ccgp', query: 'q', reason: 'r', search: ports.search, fetchPage: ports.fetchPage, submit: ports.submit, dispatch, review: ports.review })
    assert.equal(reviewerCalls, 2)
    assert.equal(result.pages[0].reviewStatus, 'completed')
    assert.equal(result.status, 'completed')
  } finally { store.close() }
})
