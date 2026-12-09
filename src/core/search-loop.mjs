import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import * as cheerio from 'cheerio'
import { PolicyHttpClient } from './http.mjs'
import { parseDocument } from './parsers/index.mjs'
import { ingestParsedDocument } from './ingest.mjs'
import { refreshProjectTextIndex, syncProjectLifecycle } from './lifecycle.mjs'
import { buildCcgpSearchUrl } from './sources.mjs'
import { classifyStage, STAGES } from './stage.mjs'
import { parseMoney } from './money.mjs'
import { makeId, normalizeWhitespace, nowIso } from './util.mjs'
import { parseDateRaw } from './parsers/helpers.mjs'

const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })
const DEFAULT_BUDGET = { maxSearchRequests: 6, maxDetailFetches: 12, maxIterations: 4, maxTokens: 20000, maxDurationSeconds: 300, trackingShare: 60, maxChildSpawns: 12, maxConcurrentChildren: 3, maxChildTokens: 120000 }
const HARD_LIMITS = { maxSearchRequests: 20, maxDetailFetches: 50, maxIterations: 10, maxTokens: 100000, maxDurationSeconds: 900, maxChildSpawns: 40, maxConcurrentChildren: 6, maxChildTokens: 600000 }
const ZERO_CHILD_USAGE = { inputTokens: 0, outputTokens: 0, totalTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0, children: 0, missingUsageChildren: 0 }

export function normalizeSpent(spent = {}) {
  return { ...spent, childSpawns: spent.childSpawns ?? 0, childTokensReported: { ...ZERO_CHILD_USAGE, ...(spent.childTokensReported ?? {}) } }
}

function budgetFor(config, requested = {}) {
  const configured = config.rules?.agentSearch ?? {}
  const budget = { ...DEFAULT_BUDGET }
  for (const key of Object.keys(HARD_LIMITS)) {
    const configuredCap = configured[key] === undefined ? HARD_LIMITS[key] : Math.min(HARD_LIMITS[key], Number(configured[key]) || DEFAULT_BUDGET[key])
    const chosen = requested[key] === undefined ? (configured[key] ?? DEFAULT_BUDGET[key]) : requested[key]
    budget[key] = Math.max(1, Math.min(configuredCap, Number(chosen) || DEFAULT_BUDGET[key]))
  }
  budget.trackingShare = Math.max(0, Math.min(100, Number(requested.trackingShare ?? configured.trackingShare ?? DEFAULT_BUDGET.trackingShare) || 0))
  return budget
}

function searchRow(store, searchId) {
  const row = store.db.prepare('SELECT * FROM agent_search_runs WHERE search_id=?').get(searchId)
  if (!row) throw fail('AGENT_SEARCH_NOT_FOUND', searchId)
  if (row.status !== 'running') throw fail('AGENT_SEARCH_NOT_RUNNING', `${searchId} is ${row.status}`)
  return row
}

function trace(store, searchId, entry) {
  const row = searchRow(store, searchId)
  const entries = JSON.parse(row.trace_json)
  entries.push({ at: nowIso(), ...entry })
  store.db.prepare('UPDATE agent_search_runs SET trace_json=?,updated_at=? WHERE search_id=?').run(JSON.stringify(entries), nowIso(), searchId)
}

function consume(store, searchId, key, amount = 1) {
  store.transaction(() => {
    const row = searchRow(store, searchId)
    const budget = JSON.parse(row.budget_json)
    const spent = JSON.parse(row.spent_json)
    const budgetKey = { searchRequests: 'maxSearchRequests', detailFetches: 'maxDetailFetches', iterations: 'maxIterations', tokensEstimated: 'maxTokens' }[key]
    if (spent[key] + amount > budget[budgetKey]) throw fail('AGENT_SEARCH_BUDGET_EXCEEDED', `${key} budget exhausted`)
    if (Date.now() - Date.parse(spent.startedAt) > budget.maxDurationSeconds * 1000) throw fail('AGENT_SEARCH_DEADLINE_EXCEEDED', 'time budget exhausted')
    spent[key] += amount
    store.db.prepare('UPDATE agent_search_runs SET spent_json=?,updated_at=? WHERE search_id=?').run(JSON.stringify(spent), nowIso(), searchId)
  })
}

function enabledSources(config, sourceIds) {
  return [...config.sources.values()].filter(source => source.enabled && source.accessReview?.status === 'approved_for_conservative_public_poc' && (!sourceIds?.length || sourceIds.includes(source.id)))
}

export function resolveAgentBudget(config, requested = {}) {
  return budgetFor(config, requested)
}

function normalizeRequestKey(value) {
  if (value == null) return null
  const key = String(value).trim()
  if (!key) return null
  if (key.length < 8 || key.length > 200) throw fail('AGENT_SEARCH_REQUEST_KEY_INVALID', 'requestKey must be 8..200 characters')
  return key
}

function planFromRow(row) {
  let payload = {}
  try { payload = JSON.parse(row.request_json ?? '{}') } catch { payload = {} }
  return {
    ...payload,
    searchId: row.search_id,
    runId: row.collection_run_id,
    status: row.status,
    requestKey: row.request_key ?? null,
    sessionId: row.session_id ?? null,
    receipt: row.receipt_json ? JSON.parse(row.receipt_json) : null,
    idempotent: true,
  }
}

export function startAgentSearch({ store, config, actor, profileIds = [], projectId = null, sourceIds = [], budget = {}, mode = 'discovery', requestKey = null }) {
  if (!actor?.trim()) throw fail('ACTOR_REQUIRED', 'actor is required')
  if (!['discovery', 'tracking', 'project'].includes(mode)) throw fail('AGENT_SEARCH_MODE_INVALID', mode)
  const normalizedKey = normalizeRequestKey(requestKey)
  if (normalizedKey) {
    const existing = store.db.prepare('SELECT * FROM agent_search_runs WHERE request_key=?').get(normalizedKey)
    if (existing) return planFromRow(existing)
  }
  const sources = enabledSources(config, sourceIds)
  if (!sources.length) throw fail('AGENT_SEARCH_NO_SOURCES', 'no enabled and approved sources')
  const profiles = config.targetProfiles.profiles.filter(profile => profile.enabled !== false && (!profileIds.length || profileIds.includes(profile.id)))
  if (!profiles.length) throw fail('AGENT_SEARCH_NO_PROFILES', 'no enabled target profiles')
  if (projectId && !store.db.prepare('SELECT id FROM projects WHERE id=?').get(projectId)) throw fail('PROJECT_NOT_FOUND', projectId)
  const resolvedBudget = budgetFor(config, budget)
  const timestamp = nowIso()
  const trackingItems = projectId ? [] : store.db.prepare(`SELECT q.lot_id,q.priority,q.next_expected_at,p.id AS project_id,p.project_name,p.project_number,l.current_stage
    FROM tracking_queue q JOIN lots l ON l.id=q.lot_id JOIN procurement_rounds r ON r.id=l.round_id JOIN projects p ON p.id=r.project_id
    WHERE q.status='active' AND p.merge_into_id IS NULL ORDER BY q.next_expected_at ASC,q.priority DESC LIMIT 10`).all()
  const trackingQueryCount = Math.max(0, Math.floor(resolvedBudget.maxSearchRequests * resolvedBudget.trackingShare / 100))
  const trackingQueries = trackingItems.slice(0, trackingQueryCount).map(item => item.project_name)
  const projectQueries = projectId ? (() => {
    const project = store.db.prepare('SELECT project_name,project_number,current_stage_summary FROM projects WHERE id=?').get(projectId)
    return [project?.project_name, project?.project_number, project?.current_stage_summary ? STAGES[project.current_stage_summary]?.label : null].filter(Boolean)
  })() : []
  const profileQueries = profiles.flatMap(profile => (profile.positiveTerms ?? []).slice(0, 5))
  const queries = [...new Set([...projectQueries, ...trackingQueries, ...profileQueries])].slice(0, resolvedBudget.maxSearchRequests)
  const plan = {
    mode,
    actor,
    projectId,
    budget: resolvedBudget,
    sources: sources.map(source => ({ id: source.id, name: source.name, role: source.role ?? (source.originalPublisher === false ? 'aggregator' : 'original_publisher'), adapter: source.adapter })),
    profiles: profiles.map(profile => ({ id: profile.id, name: profile.name })),
    trackingItems,
    queries,
    nextAction: 'Call tender_search_source with a query and reason; revise only within budget.',
  }
  let run
  try {
    run = store.startRun({ taskId: `agent-search-${mode}`, configHash: config.configHash })
  } catch (error) {
    if (error.code === 'TASK_LOCKED' && normalizedKey) {
      const existing = store.db.prepare('SELECT * FROM agent_search_runs WHERE request_key=?').get(normalizedKey)
      if (existing) return planFromRow(existing)
    }
    throw error
  }
  const { runId } = run
  const searchId = makeId('search', runId)
  store.db.prepare(`INSERT INTO agent_search_runs(search_id,collection_run_id,status,budget_json,spent_json,trace_json,request_key,request_json,created_at,updated_at)
    VALUES (?,?,'running',?,?,?,?,?,?,?)`).run(searchId, runId, JSON.stringify(resolvedBudget), JSON.stringify(normalizeSpent({ searchRequests: 0, detailFetches: 0, iterations: 0, tokensEstimated: 0, startedAt: timestamp })), '[]', normalizedKey, JSON.stringify(plan), timestamp, timestamp)
  trace(store, searchId, { action: 'plan', mode, actor, profileIds: profiles.map(profile => profile.id), projectId, trackingItems: trackingItems.length, queries })
  return { ...plan, searchId, runId, status: 'running', requestKey: normalizedKey, sessionId: null, receipt: null, idempotent: false }
}

function genericCandidates(html, baseUrl, query) {
  const $ = cheerio.load(html)
  const candidates = []
  $('a[href]').each((_, element) => {
    const title = $(element).text().replace(/\s+/g, ' ').trim()
    if (title.length < 6) return
    const url = new URL($(element).attr('href'), baseUrl).toString()
    if (url.startsWith('http') && (!query || title.includes(query))) candidates.push({ url, title, publishedAt: null, buyerName: null, noticeType: null })
  })
  return candidates.slice(0, 30)
}

export async function searchAgentSource({ store, config, searchId, sourceId, query, page = 1, reason, signal, clientFactory = source => new PolicyHttpClient(source) }) {
  if (!query?.trim()) throw fail('AGENT_SEARCH_QUERY_REQUIRED', 'query is required')
  if (!reason?.trim()) throw fail('AGENT_SEARCH_REASON_REQUIRED', 'reason is required')
  const source = config.sources.get(sourceId)
  if (!source?.enabled || source.accessReview?.status !== 'approved_for_conservative_public_poc') throw fail('SOURCE_NOT_ENABLED_FOR_AGENT_SEARCH', sourceId)
  const row = searchRow(store, searchId)
  const previousSearches = JSON.parse(row.trace_json).filter(entry => entry.action === 'search')
  if (previousSearches.length >= 2 && previousSearches.slice(-2).every(entry => entry.resultCount === 0)) throw fail('AGENT_SEARCH_NO_GAIN', 'two consecutive searches added no candidates')
  consume(store, searchId, 'iterations')
  consume(store, searchId, 'searchRequests')
  let url
  if (source.adapter === 'ccgp') {
    if (!source.searchUrl) throw fail('SOURCE_SEARCH_URL_MISSING', sourceId)
    url = buildCcgpSearchUrl({ source, keyword: query.trim(), page, start: new Date(Date.now() - 30 * 86400000), end: new Date() })
  } else if (source.adapter === 'csg') {
    url = page <= 1 ? source.listUrl : new URL(`index_${page}.jhtml`, source.listUrl).toString()
  } else {
    if (!source.searchUrl) throw fail('GENERIC_SEARCH_URL_REQUIRED', 'generic sources require an approved searchUrl')
    const target = new URL(source.searchUrl)
    target.searchParams.set('q', query.trim())
    if (page > 1) target.searchParams.set('page', String(page))
    url = target.toString()
  }
  let candidates = []
  let error = null
  try {
    const input = await clientFactory(source).get(url)
    signal?.throwIfAborted()
    if (source.adapter === 'static-html') candidates = genericCandidates(input.html, input.finalUrl, query.trim())
    else {
      const parsed = parseDocument({ source, ...input })
      if (parsed.kind !== 'discovery') throw fail('EXPECTED_DISCOVERY_DOCUMENT', url)
      candidates = parsed.candidates.filter(candidate => !query.trim() || `${candidate.title} ${candidate.discoveryText ?? ''}`.includes(query.trim()))
    }
  } catch (caught) { error = caught }
  trace(store, searchId, { action: 'search', sourceId, query, page, reason, url, resultCount: candidates.length, error: error?.message ?? null })
  if (error) throw error
  return { searchId, sourceId, query, page, url, candidates, resultCount: candidates.length, suggestion: candidates.length ? 'Fetch promising original pages with tender_fetch_page.' : 'No results: broaden synonyms, widen time window, or try another approved source.' }
}

export async function fetchAgentPage({ store, config, searchId, sourceId, url, signal, clientFactory = source => new PolicyHttpClient(source) }) {
  const source = config.sources.get(sourceId)
  if (!source?.enabled || source.accessReview?.status !== 'approved_for_conservative_public_poc') throw fail('SOURCE_NOT_ENABLED_FOR_AGENT_SEARCH', sourceId)
  consume(store, searchId, 'detailFetches')
  try {
    const input = await clientFactory(source).get(url)
    signal?.throwIfAborted()
    const contentHash = createHash('sha256').update(input.html).digest('hex')
    const rawDocumentId = makeId('doc', source.id, input.finalUrl, contentHash)
    const snapshotPath = store.writeSnapshot(contentHash, input.html)
    const $ = cheerio.load(input.html)
    $('script,style,noscript').remove()
    const title = $('title').first().text().trim() || $('h1').first().text().trim()
    let text = $('body').text().replace(/\s+/g, ' ').trim()
    let parsed = null
    if (source.adapter !== 'static-html') {
      parsed = parseDocument({ source, ...input })
      if (parsed.kind !== 'notice') throw fail('EXPECTED_NOTICE_DOCUMENT', url)
      text = parsed.notice.contentText
    }
    const timestamp = nowIso()
    store.db.prepare(`INSERT OR IGNORE INTO raw_documents(id,source_id,url,final_url,retrieved_at,http_status,content_type,headers_json,content_hash,snapshot_path,text_content,parser_version,kind,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(rawDocumentId, source.id, url, input.finalUrl, input.retrievedAt, input.httpStatus, input.contentType, JSON.stringify(input.headers ?? {}), contentHash, snapshotPath, text, 'agent-fetch-v1', 'notice', timestamp)
    consume(store, searchId, 'tokensEstimated', Math.ceil(text.length / 2))
    trace(store, searchId, { action: 'fetch', sourceId, url, rawDocumentId, title, textLength: text.length, tokensEstimated: Math.ceil(text.length / 2) })
    return { searchId, rawDocumentId, sourceId, url: input.finalUrl, title, text: text.slice(0, 30000), truncated: text.length > 30000, parserAvailable: parsed?.kind === 'notice', nextAction: 'Extract fields with verbatim quotes and call tender_submit_extraction. Aggregator pages cannot become verified facts.' }
  } catch (error) {
    trace(store, searchId, { action: 'fetch_error', sourceId, url, error: error.message, code: error.code ?? null })
    throw error
  }
}

function quoted(fields, name, { required = false } = {}) {
  const field = fields?.[name]
  if (field == null) {
    if (required) throw fail('AGENT_EXTRACTION_FIELD_REQUIRED', name)
    return { value: null, quote: null }
  }
  if (typeof field !== 'object' || typeof field.quote !== 'string' || !field.quote.trim()) throw fail('AGENT_EXTRACTION_QUOTE_REQUIRED', name)
  if (required && (field.value == null || field.value === '')) throw fail('AGENT_EXTRACTION_FIELD_REQUIRED', name)
  return { value: field.value ?? null, quote: field.quote }
}

const AMOUNT_IN_TEXT = /(?:[￥¥]\s*[0-9][0-9,]*(?:\.[0-9]+)?(?:\s*(?:亿元|万元|元))?|[0-9][0-9,]*(?:\.[0-9]+)?\s*(?:亿元|万元|元))/g

// A quote may carry a label ("总中标金额…"); only one amount inside it must match.
export function quoteContainsAmount(quote, normalizedCny) {
  for (const match of String(quote ?? '').matchAll(AMOUNT_IN_TEXT)) {
    try {
      const parsed = parseMoney(match[0], { kind: 'amount' })
      if (parsed.status === 'reported' && parsed.normalizedCny === normalizedCny) return true
    } catch {}
  }
  return false
}

function validateFieldValue(name, field) {
  if (field.value == null) return
  const value = normalizeWhitespace(String(field.value))
  const quote = normalizeWhitespace(field.quote)
  if (['totalAmount', 'budget', 'ceiling', 'price'].includes(name)) {
    let statedMoney
    try { statedMoney = parseMoney(value, { kind: 'amount' }) } catch { throw fail('AGENT_EXTRACTION_VALUE_QUOTE_MISMATCH', name) }
    if (statedMoney.status !== 'reported' || (!quote.includes(value) && !quoteContainsAmount(quote, statedMoney.normalizedCny))) throw fail('AGENT_EXTRACTION_VALUE_QUOTE_MISMATCH', name)
    return
  }
  if (name === 'publishedAt') {
    const quotedDate = parseDateRaw(quote)
    if (!quotedDate || quotedDate.slice(0, 10) !== value.slice(0, 10)) throw fail('AGENT_EXTRACTION_VALUE_QUOTE_MISMATCH', name)
    return
  }
  if (name === 'stage') {
    const quotedCode = classifyStage(quote).code
    const valueCode = classifyStage(value).code
    if (quotedCode !== valueCode && !(valueCode === 'award_result' && /结果公告/.test(quote))) throw fail('AGENT_EXTRACTION_VALUE_QUOTE_MISMATCH', name)
    return
  }
  if (!quote.includes(value)) throw fail('AGENT_EXTRACTION_VALUE_QUOTE_MISMATCH', name)
}

function evidenceFor(name, field, entityType, entityKey, rawDocumentId) {
  if (field.value == null) return null
  return { id: makeId('evidence', rawDocumentId, entityType, entityKey, name), entityType, entityKey, fieldName: name, quote: field.quote, extractedValue: field.value, rawDocumentId, extractionMethod: 'agent_structured_extraction', claimType: 'agent_inferred', confidence: 0.6, verificationStatus: 'quote_verified' }
}

function extractionNotice(store, rawDocumentId, extraction) {
  const raw = store.db.prepare('SELECT * FROM raw_documents WHERE id=?').get(rawDocumentId)
  if (!raw) throw fail('RAW_DOCUMENT_NOT_FOUND', rawDocumentId)
  if (!raw.text_content.includes(`${extraction.title?.quote ?? ''}`)) throw fail('AGENT_EXTRACTION_QUOTE_NOT_FOUND', 'title')
  if (typeof extraction.title?.value !== 'string' || !extraction.title.value.trim()) throw fail('AGENT_EXTRACTION_FIELD_REQUIRED', 'title.value')
  if (typeof extraction.title?.quote !== 'string' || !extraction.title.quote.trim()) throw fail('AGENT_EXTRACTION_QUOTE_REQUIRED', 'title')
  validateFieldValue('title', extraction.title)
  const sourceRow = store.db.prepare('SELECT config_json FROM sources WHERE id=?').get(raw.source_id)
  const source = JSON.parse(sourceRow.config_json)
  if (!source.enabled || source.accessReview?.status !== 'approved_for_conservative_public_poc') throw fail('SOURCE_NOT_ENABLED_FOR_AGENT_SEARCH', raw.source_id)
  if (source.role === 'aggregator' || source.originalPublisher === false) throw fail('AGGREGATOR_EXTRACTION_NOT_ORIGINAL', 'find and fetch the original publisher page instead')
  const fields = extraction.fields ?? {}
  const names = ['projectName', 'projectNumber', 'buyerName', 'regionRaw', 'publishedAt', 'procurementMethod', 'stage', 'totalAmount']
  const values = Object.fromEntries(names.map(name => [name, quoted(fields, name, { required: name === 'projectName' })]))
  for (const [name, field] of Object.entries(values)) {
    if (field.quote && !raw.text_content.includes(field.quote)) throw fail('AGENT_EXTRACTION_QUOTE_NOT_FOUND', name)
    validateFieldValue(name, field)
  }
  const title = values.projectName.value
  const stage = classifyStage(extraction.title.value, values.stage.value)
  const url = raw.final_url
  const lots = (extraction.lots ?? []).map((lot, index) => {
    const lotKey = `agent-${rawDocumentId}-${index}`
    const lotName = quoted(lot.fields, 'lotName', { required: true })
    const subject = quoted(lot.fields, 'subject')
    const number = quoted(lot.fields, 'lotNumber')
    const budget = quoted(lot.fields, 'budget')
    const ceiling = quoted(lot.fields, 'ceiling')
    for (const [name, field] of Object.entries({ lotName, subject, lotNumber: number, budget, ceiling })) {
      if (field.quote && !raw.text_content.includes(field.quote)) throw fail('AGENT_EXTRACTION_QUOTE_NOT_FOUND', `${lotKey}.${name}`)
      validateFieldValue(name, field)
    }
    const money = (field, kind) => field.value == null ? null : parseMoney(String(field.value), { kind })
    return { lotKey, lotNumberRaw: number.value, lotName: lotName.value, subjectRaw: subject.value, contentText: '', budget: money(budget, 'lot_budget'), ceiling: money(ceiling, 'lot_ceiling'), bids: (lot.bids ?? []).map(bid => {
      const supplier = quoted(bid, 'supplierName', { required: true })
      const price = quoted(bid, 'price')
      for (const [name, field] of Object.entries({ supplierName: supplier, price })) {
        if (field.quote && !raw.text_content.includes(field.quote)) throw fail('AGENT_EXTRACTION_QUOTE_NOT_FOUND', `${lotKey}.${name}`)
        validateFieldValue(name, field)
      }
      if (!['candidate', 'winner', 'loser', 'disqualified'].includes(bid.role ?? 'candidate')) throw fail('AGENT_EXTRACTION_BID_ROLE_INVALID', bid.role)
      if (bid.rank != null && !Number.isInteger(bid.rank)) throw fail('AGENT_EXTRACTION_BID_RANK_INVALID', bid.rank)
      return { supplierName: supplier.value, role: bid.role ?? 'candidate', rank: bid.rank ?? null, price: money(price, bid.role === 'winner' ? 'award_amount' : 'bid_price') }
    }) }
  })
  const evidence = []
  for (const [name, field] of Object.entries(values)) {
    const item = evidenceFor(name, field, 'project', 'project', rawDocumentId)
    if (item) evidence.push(item)
  }
  for (const lot of lots) for (const [name, field] of Object.entries({ lotName: quoted(lot.fields, 'lotName'), subject: quoted(lot.fields, 'subject'), lotNumber: quoted(lot.fields, 'lotNumber'), budget: quoted(lot.fields, 'budget'), ceiling: quoted(lot.fields, 'ceiling') })) {
    const item = evidenceFor(name, field, 'lot', lot.lotKey, rawDocumentId)
    if (item) evidence.push(item)
  }
  const totalAmount = values.totalAmount.value == null ? null : parseMoney(String(values.totalAmount.value), { kind: 'project_budget' })
  return { source, raw, notice: {
    sourceNoticeId: new URL(url).pathname, canonicalUrl: url, url, title: extraction.title.value, noticeType: extraction.title.value, noticeTypeRaw: extraction.title.value,
    procurementMethodRaw: values.procurementMethod.value, stageRaw: values.stage.value ?? extraction.title.value, projectNumber: values.projectNumber.value, projectName: title,
    buyerName: values.buyerName.value, regionRaw: values.regionRaw.value, publishedAt: values.publishedAt.value, publishedRaw: values.publishedAt.value,
    roundHint: stage.code === 'retender_notice' ? 'retender' : 'initial', contentText: raw.text_content, overviewText: raw.text_content,
    projectAmounts: totalAmount ? [totalAmount] : [], lots, evidence,
  }, stage }
}

export async function submitAgentExtraction({ store, config, searchId, rawDocumentId, extraction }) {
  try {
    const row = searchRow(store, searchId)
    consume(store, searchId, 'iterations', 0)
    const fetched = JSON.parse(row.trace_json).some(entry => entry.action === 'fetch' && entry.rawDocumentId === rawDocumentId)
    if (!fetched) throw fail('AGENT_EXTRACTION_RAW_DOCUMENT_NOT_OWNED', 'rawDocumentId was not fetched by this search run')
    const { source, raw, notice, stage } = extractionNotice(store, rawDocumentId, extraction)
    const runId = row.collection_run_id
    const html = await readFile(raw.snapshot_path, 'utf8')
    const summary = ingestParsedDocument({ store, config, source, input: { url: raw.url, finalUrl: raw.final_url, html, retrievedAt: raw.retrieved_at, contentType: raw.content_type, httpStatus: raw.http_status, headers: JSON.parse(raw.headers_json) }, parsed: { kind: 'notice', notice }, runId })
    const noticeRow = store.db.prepare('SELECT id FROM notices WHERE source_id=? AND url=?').get(source.id, raw.final_url)
    if (noticeRow) store.db.prepare("UPDATE notices SET stage_source='agent',stage_code=? WHERE id=?").run(stage.code, noticeRow.id)
    syncProjectLifecycle(store)
    refreshProjectTextIndex(store)
    trace(store, searchId, { action: 'ingest', rawDocumentId, sourceId: source.id, noticeId: noticeRow?.id ?? null, stageCode: stage.code, summary })
    return { searchId, rawDocumentId, noticeId: noticeRow?.id ?? null, stageCode: stage.code, stageLabel: stage.label, summary, claimType: 'agent_inferred', requiresHumanReview: true }
  } catch (error) {
    trace(store, searchId, { action: 'extraction_error', rawDocumentId, error: error.message, code: error.code ?? null })
    throw error
  }
}

export function finishAgentSearch({ store, searchId, status = 'completed', reason = '' }) {
  const row = searchRow(store, searchId)
  if (!['completed', 'completed_with_errors', 'failed', 'interrupted'].includes(status)) throw fail('AGENT_SEARCH_STATUS_INVALID', status)
  const spent = normalizeSpent(JSON.parse(row.spent_json))
  const traceEntries = JSON.parse(row.trace_json)
  const timestamp = nowIso()
  const summary = { status, reason, searchRequests: spent.searchRequests, detailFetches: spent.detailFetches, iterations: spent.iterations, tokensEstimated: spent.tokensEstimated, childSpawns: spent.childSpawns, childTokensReported: spent.childTokensReported, trace: traceEntries }
  const receipt = { ...summary, searchId, runId: row.collection_run_id, requestKey: row.request_key ?? null, finishedAt: timestamp }
  store.transaction(() => {
    const run = store.db.prepare('SELECT started_at FROM collection_runs WHERE run_id=?').get(row.collection_run_id)
    const durationMs = run ? Math.max(0, Date.parse(timestamp) - Date.parse(run.started_at)) : null
    store.db.prepare('UPDATE agent_search_runs SET status=?,updated_at=?,receipt_json=? WHERE search_id=?').run(status, timestamp, JSON.stringify(receipt), searchId)
    store.db.prepare("UPDATE agent_search_delegations SET status='interrupted', finished_at=? WHERE search_id=? AND status='running'").run(timestamp, searchId)
    store.db.prepare('UPDATE collection_runs SET status=?,finished_at=?,heartbeat_at=?,summary_json=?,error_json=?,metrics_json=? WHERE run_id=?')
      .run(status, timestamp, timestamp, JSON.stringify(summary), '[]', JSON.stringify({ durationMs, mode: 'agent_search', ...spent, costCny: null, tokenBasis: 'estimated_from_text_length_not_billing' }), row.collection_run_id)
    store.db.prepare('DELETE FROM task_leases WHERE run_id=?').run(row.collection_run_id)
  })
  return { searchId, runId: row.collection_run_id, ...summary, requestKey: row.request_key ?? null, receipt }
}

export function proposeAgentSource({ store, name, url, evidence, role = 'aggregator' }) {
  if (!name?.trim() || !url?.trim() || !evidence?.trim()) throw fail('SOURCE_CANDIDATE_FIELDS_REQUIRED', 'name, url and evidence are required')
  const parsed = new URL(url)
  if (!['http:', 'https:'].includes(parsed.protocol)) throw fail('SOURCE_CANDIDATE_URL_INVALID', url)
  const id = makeId('candidate', parsed.hostname, parsed.pathname)
  const timestamp = nowIso()
  store.db.prepare(`INSERT INTO source_candidates(id,name,url,discovery_evidence_json,status,quality_json,created_at,updated_at) VALUES (?,?,?,?,'candidate',?,?,?)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name,discovery_evidence_json=excluded.discovery_evidence_json,updated_at=excluded.updated_at`)
    .run(id, name.trim(), parsed.toString(), JSON.stringify({ evidence: evidence.trim(), role, sampleUrl: parsed.toString() }), JSON.stringify({ proposedBy: 'dsh_agent' }), timestamp, timestamp)
  return { candidateId: id, status: 'candidate', enabled: false, requiresHumanApproval: true }
}

export function listTrackingQueue({ store, projectId = null, limit = 20 }) {
  const rows = store.db.prepare(`SELECT q.lot_id,q.priority,q.next_expected_at,q.status,q.attempts,p.id AS project_id,p.project_name,p.project_number,l.current_stage
    FROM tracking_queue q JOIN lots l ON l.id=q.lot_id JOIN procurement_rounds r ON r.id=l.round_id JOIN projects p ON p.id=r.project_id
    WHERE p.merge_into_id IS NULL ${projectId ? 'AND p.id=?' : ''} ORDER BY q.next_expected_at ASC,q.priority DESC LIMIT ?`).all(...(projectId ? [projectId, limit] : [limit]))
  return { items: rows, count: rows.length }
}

export function getAgentSearchStatus({ store, searchId }) {
  const row = store.db.prepare('SELECT * FROM agent_search_runs WHERE search_id=?').get(searchId)
  if (!row) throw fail('AGENT_SEARCH_NOT_FOUND', searchId)
  const traceEntries = JSON.parse(row.trace_json)
  const plan = traceEntries.find(entry => entry.action === 'plan') ?? null
  let receipt = null
  try { receipt = row.receipt_json ? JSON.parse(row.receipt_json) : null } catch { receipt = null }
  return { searchId, runId: row.collection_run_id, status: row.status, requestKey: row.request_key ?? null, sessionId: row.session_id ?? null, receipt, mode: plan?.mode ?? null, projectId: plan?.projectId ?? null, profileIds: plan?.profileIds ?? [], queries: plan?.queries ?? [], trackingItems: plan?.trackingItems ?? 0, budget: JSON.parse(row.budget_json), spent: normalizeSpent(JSON.parse(row.spent_json)), trace: traceEntries, delegations: delegationSummary(store, searchId) }
}

function delegationSummary(store, searchId) {
  const rows = store.db.prepare('SELECT delegation_id,role,child_session_id,preset,status,stop_reason,usage_json,error_json,started_at,finished_at FROM agent_search_delegations WHERE search_id=? ORDER BY started_at DESC LIMIT 10').all(searchId)
    .map(row => ({ delegationId: row.delegation_id, role: row.role, childSessionId: row.child_session_id, preset: row.preset, status: row.status, stopReason: row.stop_reason, usage: row.usage_json ? JSON.parse(row.usage_json) : null, error: row.error_json ? JSON.parse(row.error_json) : null, startedAt: row.started_at, finishedAt: row.finished_at }))
  const totals = store.db.prepare("SELECT role,status,COUNT(*) AS count,SUM(CASE WHEN usage_json IS NULL AND status!='running' THEN 1 ELSE 0 END) AS missing_usage,SUM(COALESCE(json_extract(usage_json,'$.totalTokens'),0)) AS tokens FROM agent_search_delegations WHERE search_id=? GROUP BY role,status").all(searchId)
  const byRole = new Map()
  for (const item of totals) {
    const entry = byRole.get(item.role) ?? { role: item.role, total: 0, completed: 0, failed: 0, aborted: 0, interrupted: 0, running: 0, missingUsage: 0, totalTokens: 0 }
    entry.total += item.count
    entry[item.status] = (entry[item.status] ?? 0) + item.count
    entry.missingUsage += item.missing_usage ?? 0
    entry.totalTokens += item.tokens ?? 0
    byRole.set(item.role, entry)
  }
  const reviewer = byRole.get('reviewer')
  return { byRole: [...byRole.values()], recent: rows, reviewFailed: Boolean(reviewer && (reviewer.failed + reviewer.aborted + reviewer.interrupted) > 0) }
}
