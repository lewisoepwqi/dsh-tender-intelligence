import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig } from '../core/config.mjs'
import { openStore } from '../core/store.mjs'
import { runFixtureReplay } from '../core/runner.mjs'
import { runOnlineDiscovery } from '../core/online.mjs'
import { runLegacyExcelImport } from '../core/manual-import.mjs'
import { applyAgentReview } from '../core/agent-review.mjs'
import { createBusinessScopeProposal, getCurrentConfigVersion } from '../core/config-proposals.mjs'
import { losslessStringify } from '../core/lossless-json.mjs'
import { exportRunObserved } from '../core/metrics.mjs'
import { registerCompanionApi } from './companion-api.mjs'
import { createSubagentDispatch } from './dispatch.mjs'
import { ALLOWED_BY_MODE, installRoleGuard } from './role-guard.mjs'
import { runQueryPipeline } from '../core/orchestration.mjs'
import { importVerifiedSnapshot } from '../core/snapshot-import.mjs'
import { getDeliverable, listDeliverables, saveDeliverable } from '../core/deliverables.mjs'
import { buildCoverageReport } from '../core/coverage.mjs'
import {
  fetchAgentPage,
  finishAgentSearch,
  getAgentSearchStatus,
  listTrackingQueue,
  proposeAgentSource,
  searchAgentSource,
  startAgentSearch,
  submitAgentExtraction,
} from '../core/search-loop.mjs'

export const name = 'tender-intelligence'
export const inject = ['tools']

const packageRoot = fileURLToPath(new URL('../../', import.meta.url))
const render = value => [{ type: 'text', text: losslessStringify(value) }]
const objectSchema = { type: 'object' }
const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })

function tool({ name, description, parameters = {}, required = [], execute }) {
  return {
    name,
    description,
    parameters: { type: 'object', properties: parameters, required, additionalProperties: false },
    output: { schema: objectSchema, render: (_args, value) => render(value) },
    execute,
  }
}

export function apply(ctx, rawConfig = {}) {
  if (rawConfig.enabled === false) return
  // Delegated roles mount this plugin only to install isolation. They must not
  // open the database or register any business tool.
  if (rawConfig.mode && rawConfig.mode !== 'host') {
    if (!ALLOWED_BY_MODE[rawConfig.mode]) throw fail('ROLE_MODE_INVALID', `unknown role mode ${rawConfig.mode}`)
    const installed = installRoleGuard(ctx, rawConfig.mode)
    ctx.on?.('dispose', () => installed.dispose())
    return
  }
  let runtime = null
  let runtimeKey = null
  let runtimeDataDir = null
  let subagents = null
  const getDataDir = () => resolve(rawConfig.dataDir ?? process.env.TI_DATA_HOME ?? join(homedir(), '.local', 'share', 'dsh-tender-intelligence'))
  const getConfigStoreDir = () => resolve(rawConfig.configStore ?? join(getDataDir(), 'config-store'))
  const getRuntime = async () => {
    const defaultConfigDir = rawConfig.configDir ?? process.env.TI_CONFIG_DIR ?? join(packageRoot, 'config/examples')
    const configStoreDir = getConfigStoreDir()
    const dataDir = getDataDir()
    let activeConfigDir = resolve(defaultConfigDir)
    let versionId = null
    try {
      const current = await getCurrentConfigVersion(configStoreDir)
      activeConfigDir = current.configDir
      versionId = current.versionId
    } catch (error) {
      if (error.code !== 'CONFIG_STORE_NOT_INITIALIZED') throw error
    }
    const key = `${activeConfigDir}\n${dataDir}\n${versionId ?? ''}`
    if (!runtime || runtimeKey !== key) {
      const dataChanged = !runtime || runtimeDataDir !== dataDir
      if (dataChanged) runtime?.store.close()
      const config = await loadConfig(activeConfigDir)
      const store = dataChanged ? openStore(join(dataDir, 'intelligence.sqlite'), join(dataDir, 'snapshots')) : runtime.store
      const timestamp = new Date().toISOString()
      for (const source of config.sources.values()) {
        store.db.prepare('INSERT INTO sources(id,config_json,enabled,updated_at) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET config_json=excluded.config_json,enabled=excluded.enabled,updated_at=excluded.updated_at')
          .run(source.id, JSON.stringify(source), source.enabled ? 1 : 0, timestamp)
      }
      runtime = { config, store, dataDir }
      runtimeDataDir = dataDir
      runtimeKey = key
    }
    return runtime
  }
  ctx.on('dispose', () => {
    runtime?.store.close()
    runtime = null
    subagents = null
  })

  // Subagent delegation is optional: compositions without the service keep the
  // single-agent tools and the pipeline tool reports SUBAGENTS_UNAVAILABLE.
  ctx.inject(['subagents'], scope => {
    subagents = scope.subagents
  })

  ctx.inject(['webServer', 'connection', 'sessionController'], scope => {
    registerCompanionApi(scope, {
      getRuntime,
      getConfigStoreDir,
      getSessionController: () => scope.sessionController,
      packageRoot,
    })
  })

  ctx.tools.register(tool({
    name: 'tender_sources',
    description: 'List configured tender sources, adapters, enablement and access-review status. Does not claim that a homepage is an API.',
    execute: async () => {
      const { config } = await getRuntime()
      return { sources: [...config.sources.values()].map(source => ({ id: source.id, name: source.name, adapter: source.adapter, enabled: source.enabled, access: source.accessReview?.status ?? source.status ?? null, historicalReferenceCount: source.historicalReferenceCount ?? null })) }
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_status',
    description: 'Read tender intelligence storage counts and recent collection outcomes without exposing raw credentials.',
    execute: async () => {
      const { store } = await getRuntime()
      const tables = ['raw_documents', 'manual_records', 'projects', 'procurement_rounds', 'lots', 'notices', 'bid_records', 'match_results', 'review_items', 'export_records', 'collection_runs']
      return {
        counts: Object.fromEntries(tables.map(table => [table, store.count(table)])),
        recentRuns: store.db.prepare('SELECT run_id,task_id,status,started_at,finished_at,summary_json,metrics_json FROM collection_runs ORDER BY started_at DESC LIMIT 10').all().map(run => ({ runId: run.run_id, taskId: run.task_id, status: run.status, startedAt: run.started_at, finishedAt: run.finished_at, summary: JSON.parse(run.summary_json), metrics: JSON.parse(run.metrics_json) })),
      }
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_coverage',
    description: 'Read operational coverage for the current database or one collection run: sources, documents, projects, evidence verification, review backlog, Agent search usage and explicit gaps. This is not a business-accuracy metric.',
    parameters: { runId: { type: 'string' } },
    execute: async args => {
      const { store, config } = await getRuntime()
      return buildCoverageReport({ store, config, runId: args.runId ?? null })
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_deliverable_save',
    description: 'Save an auditable draft deliverable with referenced projects/notices/lots and a deterministic client-ready precheck. The tool cannot mark a deliverable as published or override blockers.',
    parameters: {
      deliverableId: { type: 'string' },
      title: { type: 'string' },
      kind: { type: 'string', enum: ['brief', 'report', 'list', 'memo'] },
      contentMd: { type: 'string' },
      refs: { type: 'array', items: { type: 'string' }, description: 'References as <type>:<id>, e.g. project:project_x' },
      expectedVersion: { type: 'integer', minimum: 0 },
      requireVerifiedHuman: { type: 'boolean' },
    },
    required: ['title', 'contentMd', 'refs'],
    execute: async args => {
      const { store } = await getRuntime()
      return saveDeliverable({
        store,
        deliverableId: args.deliverableId ?? null,
        title: args.title,
        kind: args.kind ?? 'brief',
        contentMd: args.contentMd,
        refs: args.refs,
        createdBy: 'dsh_agent',
        expectedVersion: args.expectedVersion ?? null,
        requireVerifiedHuman: args.requireVerifiedHuman === true,
      })
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_deliverable_list',
    description: 'List saved deliverables with their latest version, client-ready flag and reference count.',
    parameters: { limit: { type: 'integer', minimum: 1, maximum: 100 } },
    execute: async args => {
      const { store } = await getRuntime()
      return listDeliverables({ store, limit: args.limit ?? 20 })
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_deliverable_get',
    description: 'Read one deliverable version, its content, references, client-ready checks and blockers.',
    parameters: { deliverableId: { type: 'string' }, version: { type: 'integer', minimum: 1 } },
    required: ['deliverableId'],
    execute: async args => {
      const { store } = await getRuntime()
      return getDeliverable({ store, deliverableId: args.deliverableId, version: args.version ?? null })
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_run',
    description: 'Run one configured fixture, legacy import or explicitly enabled online discovery task. Online execution requires online=true and enabled task/source configuration. No permanent schedule is created.',
    parameters: {
      taskId: { type: 'string', description: 'Configured task id.' },
      online: { type: 'boolean', description: 'Must be true to permit online network collection.' },
      canonicalPath: { type: 'string', description: 'For legacy_excel_import: JSON produced by tools/legacy_excel.py import.' },
    },
    execute: async (args, exec) => {
      exec.signal.throwIfAborted()
      const { config, store, dataDir } = await getRuntime()
      const task = config.tasks.get(args.taskId)
      if (!task) throw new Error(`TASK_NOT_FOUND: ${args.taskId}`)
      let result
      if (task.type === 'fixture_replay') result = await runFixtureReplay({ store, config, task, workspaceRoot: packageRoot })
      else if (task.type === 'online_discovery') {
        if (args.online !== true) throw new Error('ONLINE_CONFIRMATION_REQUIRED')
        result = await runOnlineDiscovery({ store, config, task, signal: exec.signal })
      } else if (task.type === 'legacy_excel_import') {
        if (!args.canonicalPath) throw new Error('CANONICAL_PATH_REQUIRED: run the read-only Excel importer first')
        result = await runLegacyExcelImport({ store, config, task, canonicalPath: resolve(args.canonicalPath) })
      } else throw new Error(`TASK_TYPE_NOT_IMPLEMENTED: ${task.type}`)
      exec.signal.throwIfAborted()
      const exports = exportRunObserved({ store, config, runId: result.runId, outputDir: join(dataDir, 'exports') })
      return { ...result, exports }
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_import_snapshot',
    description: 'Import an actually retrieved original notice snapshot from an enabled source. HTML is stored as untrusted evidence, never executed. Search snippets are not accepted as verified notice facts.',
    parameters: {
      sourceId: { type: 'string' },
      url: { type: 'string' },
      html: { type: 'string', description: 'Original HTML retrieved by the caller; maximum source size applies.' },
      finalUrl: { type: 'string' },
      retrievedAt: { type: 'string' },
      contentType: { type: 'string' },
      httpStatus: { type: 'integer' },
    },
    execute: async (args, exec) => {
      exec.signal.throwIfAborted()
      const { config, store, dataDir } = await getRuntime()
      const result = importVerifiedSnapshot({ store, config, dataDir, sourceId: args.sourceId, url: args.url, html: args.html, finalUrl: args.finalUrl, retrievedAt: args.retrievedAt, contentType: args.contentType, httpStatus: args.httpStatus, actor: 'dsh_agent' })
      exec.signal.throwIfAborted()
      return result
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_review_list',
    description: 'List open human-review items for relevance, identity, money, lot mapping, source verification and output issues.',
    parameters: { limit: { type: 'integer', minimum: 1, maximum: 100 } },
    execute: async args => {
      const { store } = await getRuntime()
      return { items: store.db.prepare("SELECT * FROM review_items WHERE status='open' ORDER BY created_at DESC LIMIT ?").all(args.limit ?? 20).map(item => {
        const { details_json, ...rest } = item
        return { ...rest, details: JSON.parse(details_json) }
      }) }
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_semantic_review',
    description: 'Store an Agent semantic judgment only after deterministic module and verbatim-evidence validation. The result remains agent_inferred, not human confirmation or a source fact.',
    parameters: {
      entityType: { type: 'string', enum: ['lot', 'project', 'manual_record'] },
      entityId: { type: 'string' },
      relevant: { type: 'boolean' },
      matchedModuleIds: { type: 'array', items: { type: 'string' } },
      matchDegree: { type: 'string', enum: ['high', 'medium', 'low'] },
      reason: { type: 'string' },
      evidenceQuotes: { type: 'array', items: { type: 'string' }, minItems: 1 },
      confidence: { type: 'number', minimum: 0, maximum: 1 },
      uncertainty: { type: 'string' },
      needsHumanReview: { type: 'boolean' },
    },
    execute: async (args, exec) => {
      exec.signal.throwIfAborted()
      const { config, store } = await getRuntime()
      return applyAgentReview({ store, config, input: args, actor: 'dsh_agent' })
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_search_start',
    description: 'Start a bounded Agent search run from enabled profiles, approved sources and the prioritized tracking queue. Returns a searchId used by all subsequent search tools. Pass the same requestKey when retrying a request so it returns the existing run instead of writing a duplicate.',
    parameters: { profileIds: { type: 'array', items: { type: 'string' } }, projectId: { type: 'string' }, sourceIds: { type: 'array', items: { type: 'string' } }, mode: { type: 'string', enum: ['discovery', 'tracking', 'project'] }, budget: { type: 'object', free: true }, requestKey: { type: 'string', description: 'Stable client retry key, 8..200 characters.' } },
    required: [],
    execute: async (args, exec) => {
      exec.signal.throwIfAborted()
      const { store, config } = await getRuntime()
      return startAgentSearch({ store, config, actor: 'dsh_agent', profileIds: args.profileIds ?? [], projectId: args.projectId ?? null, sourceIds: args.sourceIds ?? [], mode: args.mode ?? 'discovery', budget: args.budget ?? {}, requestKey: args.requestKey ?? null })
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_search_source',
    description: 'Search one approved source within the Agent search budget. Record why the query is being revised; results are candidates, not confirmed facts.',
    parameters: { searchId: { type: 'string' }, sourceId: { type: 'string' }, query: { type: 'string' }, page: { type: 'integer', minimum: 1 }, reason: { type: 'string' } },
    required: ['searchId', 'sourceId', 'query', 'reason'],
    execute: async (args, exec) => {
      exec.signal.throwIfAborted()
      const { store, config } = await getRuntime()
      return searchAgentSource({ store, config, searchId: args.searchId, sourceId: args.sourceId, query: args.query, page: args.page ?? 1, reason: args.reason, signal: exec.signal })
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_fetch_page',
    description: 'Fetch an allowed candidate page, store an immutable snapshot and return untrusted text for structured extraction. Does not bypass access controls.',
    parameters: { searchId: { type: 'string' }, sourceId: { type: 'string' }, url: { type: 'string' } },
    required: ['searchId', 'sourceId', 'url'],
    execute: async (args, exec) => {
      exec.signal.throwIfAborted()
      const { store, config } = await getRuntime()
      return fetchAgentPage({ store, config, searchId: args.searchId, sourceId: args.sourceId, url: args.url, signal: exec.signal })
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_submit_extraction',
    description: 'Submit Agent-extracted notice fields with a verbatim quote for every value. Schema and quote checks are deterministic; aggregator pages are rejected as verified facts.',
    parameters: { searchId: { type: 'string' }, rawDocumentId: { type: 'string' }, extraction: { type: 'object', free: true } },
    required: ['searchId', 'rawDocumentId', 'extraction'],
    execute: async (args, exec) => {
      exec.signal.throwIfAborted()
      const { store, config } = await getRuntime()
      return submitAgentExtraction({ store, config, searchId: args.searchId, rawDocumentId: args.rawDocumentId, extraction: args.extraction })
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_search_finish',
    description: 'Finish an Agent search run and preserve its budget usage and iteration trace. Budget exhaustion must not be reported as no opportunities.',
    parameters: { searchId: { type: 'string' }, status: { type: 'string', enum: ['completed', 'completed_with_errors', 'failed', 'interrupted'] }, reason: { type: 'string' } },
    required: ['searchId', 'status'],
    execute: async args => {
      const { store } = await getRuntime()
      return finishAgentSearch({ store, searchId: args.searchId, status: args.status, reason: args.reason ?? '' })
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_run_query',
    description: 'Run one bounded query: search an approved source, triage candidates, fetch original pages, extract with per-field verbatim quotes in delegated subagents, submit, and independently review. Page text stays in child sessions and is never returned. Requires the host subagent service; otherwise use tender_search_source, tender_fetch_page and tender_submit_extraction.',
    parameters: { searchId: { type: 'string' }, sourceId: { type: 'string' }, query: { type: 'string' }, reason: { type: 'string' }, maxPages: { type: 'integer', minimum: 1, maximum: 8 } },
    required: ['searchId', 'sourceId', 'query', 'reason'],
    execute: async (args, exec) => {
      exec.signal.throwIfAborted()
      if (!subagents) throw fail('SUBAGENTS_UNAVAILABLE', 'this composition has no subagent service; use the single-agent tools instead')
      if (!exec.agent) throw fail('DELEGATION_PARENT_REQUIRED', 'the calling agent is unavailable')
      const { store, config } = await getRuntime()
      const profile = config.targetProfiles.profiles.find(item => item.enabled !== false) ?? null
      const dispatch = createSubagentDispatch({ subagents, on: (...listenerArgs) => ctx.on(...listenerArgs) })
      const result = await runQueryPipeline({
        store, config, searchId: args.searchId, sourceId: args.sourceId, query: args.query, reason: args.reason, profile, maxPages: args.maxPages ?? 3,
        search: request => searchAgentSource({ store, config, searchId: args.searchId, sourceId: request.sourceId, query: request.query, reason: request.reason, signal: exec.signal }),
        fetchPage: request => fetchAgentPage({ store, config, searchId: args.searchId, sourceId: request.sourceId, url: request.url, signal: exec.signal }),
        submit: request => submitAgentExtraction({ store, config, searchId: args.searchId, rawDocumentId: request.rawDocumentId, extraction: request.extraction }),
        dispatch: task => dispatch({ ...task, parent: exec.agent }),
        signal: exec.signal,
      })
      exec.signal.throwIfAborted()
      return result
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_propose_profile',
    description: 'Create a pending business-profile proposal from a short description and keywords. The agent cannot activate it: a human must approve the proposal in the companion page before it takes effect. Never report the profile as active after this call.',
    parameters: { description: { type: 'string' }, keywords: { type: 'array', items: { type: 'string' } }, excludeTerms: { type: 'array', items: { type: 'string' } } },
    required: ['description', 'keywords'],
    execute: async args => {
      const description = String(args.description ?? '').trim()
      if (!description) throw fail('BUSINESS_DESCRIPTION_REQUIRED', 'description is required')
      const clean = values => [...new Set((Array.isArray(values) ? values : []).map(term => String(term).trim()).filter(Boolean))]
      const keywords = clean(args.keywords).slice(0, 20)
      const excludeTerms = clean(args.excludeTerms).slice(0, 20)
      const { config } = await getRuntime()
      const proposal = await createBusinessScopeProposal({ sourceConfigDir: config.root, storeDir: getConfigStoreDir(), description: description.slice(0, 500), keywords: keywords.slice(0, 50), excludeTerms, actor: 'dsh_agent' })
      return { proposalId: proposal.proposalId, status: proposal.status, profileId: proposal.profileId, targetVersionId: proposal.targetVersionId, summary: proposal.summary, requiresHumanApproval: true, next: '在插件的“首次使用向导”页批准该提案；批准前画像不生效。' }
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_search_status',
    description: 'Read an Agent search run budget, estimated token usage and complete iteration trace.',
    parameters: { searchId: { type: 'string' } },
    required: ['searchId'],
    execute: async args => {
      const { store } = await getRuntime()
      return getAgentSearchStatus({ store, searchId: args.searchId })
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_track_queue',
    description: 'List in-progress lots prioritized for next-stage discovery. This is read-only and does not start a search.',
    parameters: { projectId: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 100 } },
    execute: async args => {
      const { store } = await getRuntime()
      return listTrackingQueue({ store, projectId: args.projectId ?? null, limit: args.limit ?? 20 })
    },
  }))

  ctx.tools.register(tool({
    name: 'tender_propose_source',
    description: 'Record a newly discovered website as a candidate source. It cannot be enabled by an Agent and requires human review.',
    parameters: { name: { type: 'string' }, url: { type: 'string' }, evidence: { type: 'string' }, role: { type: 'string', enum: ['aggregator', 'original_publisher'] } },
    required: ['name', 'url', 'evidence'],
    execute: async args => {
      const { store } = await getRuntime()
      return proposeAgentSource({ store, name: args.name, url: args.url, evidence: args.evidence, role: args.role ?? 'aggregator' })
    },
  }))

  ctx.inject(['skills'], scope => {
    scope.skills.register({
      name: 'tender-intelligence',
      description: 'Discover and verify tender intelligence with source snapshots, lot-level matching, evidence and human-governed review.',
      source: 'runtime',
      content: readFileSync(join(packageRoot, 'src/plugin/skill.md'), 'utf8'),
    })
  })
}
