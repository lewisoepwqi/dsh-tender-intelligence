import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig } from '../core/config.mjs'
import { openStore } from '../core/store.mjs'
import { runFixtureReplay } from '../core/runner.mjs'
import { runOnlineDiscovery } from '../core/online.mjs'
import { runLegacyExcelImport } from '../core/manual-import.mjs'
import { parseAndIngest } from '../core/ingest.mjs'
import { applyAgentReview } from '../core/agent-review.mjs'
import { assertAllowedUrl } from '../core/util.mjs'
import { losslessStringify } from '../core/lossless-json.mjs'
import { classifyFailure, emptyRunMetrics, exportRunObserved, recordSourceObservation } from '../core/metrics.mjs'
import { registerCompanionApi } from './companion-api.mjs'

export const name = 'tender-intelligence'
export const inject = ['tools', 'skills']

const packageRoot = fileURLToPath(new URL('../../', import.meta.url))
const render = value => [{ type: 'text', text: losslessStringify(value) }]
const objectSchema = { type: 'object' }

function tool({ name, description, parameters = {}, execute }) {
  return {
    name,
    description,
    parameters: { type: 'object', properties: parameters, additionalProperties: false },
    output: { schema: objectSchema, render: (_args, value) => render(value) },
    execute,
  }
}

export function apply(ctx, rawConfig = {}) {
  if (rawConfig.enabled === false) return
  let runtime = null
  let runtimeKey = null
  const getDataDir = () => resolve(rawConfig.dataDir ?? process.env.TI_DATA_HOME ?? join(homedir(), '.local', 'share', 'dsh-tender-intelligence'))
  const getRuntime = async () => {
    const defaultConfig = rawConfig.configDir ?? process.env.TI_CONFIG_DIR ?? join(packageRoot, 'config/examples')
    const configDir = resolve(defaultConfig)
    const dataDir = getDataDir()
    const key = `${configDir}\n${dataDir}`
    if (!runtime || runtimeKey !== key) {
      runtime?.store.close()
      const config = await loadConfig(configDir)
      const store = openStore(join(dataDir, 'intelligence.sqlite'), join(dataDir, 'snapshots'))
      const timestamp = new Date().toISOString()
      for (const source of config.sources.values()) {
        store.db.prepare('INSERT INTO sources(id,config_json,enabled,updated_at) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET config_json=excluded.config_json,enabled=excluded.enabled,updated_at=excluded.updated_at')
          .run(source.id, JSON.stringify(source), source.enabled ? 1 : 0, timestamp)
      }
      runtime = { config, store, dataDir }
      runtimeKey = key
    }
    return runtime
  }
  ctx.on('dispose', () => {
    runtime?.store.close()
    runtime = null
  })

  ctx.inject(['webServer', 'connection'], scope => {
    registerCompanionApi(scope, {
      getRuntime,
      getConfigStoreDir: () => resolve(rawConfig.configStore ?? join(getDataDir(), 'config-store')),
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
      if (!args.sourceId || !args.url || typeof args.html !== 'string' || !args.html.trim()) throw new Error('SOURCE_URL_AND_HTML_REQUIRED')
      const { config, store, dataDir } = await getRuntime()
      const source = config.sources.get(args.sourceId)
      if (!source?.enabled) throw new Error('SOURCE_NOT_ENABLED_FOR_VERIFIED_IMPORT')
      assertAllowedUrl(args.url, source)
      if (Buffer.byteLength(args.html, 'utf8') > (source.request?.maxBytes ?? 3000000)) throw new Error('RESPONSE_TOO_LARGE')
      const input = { url: args.url, finalUrl: args.finalUrl ?? args.url, html: args.html, retrievedAt: args.retrievedAt ?? new Date().toISOString(), contentType: args.contentType ?? 'text/html', httpStatus: args.httpStatus ?? 200, headers: {} }
      const { runId } = store.startRun({ taskId: 'agent_snapshot_import', configHash: config.configHash })
      const metrics = emptyRunMetrics()
      metrics.search = { status: 'not_applicable', requests: 0, costCny: null, basis: 'snapshot_import_has_no_search' }
      try {
        const result = parseAndIngest({ store, config, source, input, runId })
        const summary = { ...result.summary, documentsSucceeded: 1, documentsFailed: 0, status: 'completed' }
        recordSourceObservation(store, { runId, sourceId: source.id, status: 'completed', fetchedCount: 1, parsedCount: 1, ingestedCount: 1, durationMs: 0, failureClass: null, errors: [], metrics: { mode: 'snapshot_import' } })
        store.finishRun(runId, 'completed', summary, [], metrics)
        const exports = exportRunObserved({ store, config, runId, outputDir: join(dataDir, 'exports') })
        return { runId, summary, exports }
      } catch (error) {
        recordSourceObservation(store, { runId, sourceId: source.id, status: 'failed', fetchedCount: 1, parsedCount: 0, ingestedCount: 0, durationMs: 0, failureClass: classifyFailure(error), errors: [{ message: error.message }], metrics: { mode: 'snapshot_import' } })
        store.finishRun(runId, 'failed', { documentsSucceeded: 0, documentsFailed: 1, status: 'failed' }, [{ message: error.message }], metrics)
        throw error
      }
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

  ctx.skills.register({
    name: 'tender-intelligence',
    description: 'Discover and verify tender intelligence with source snapshots, lot-level matching, evidence and human-governed review.',
    source: 'runtime',
    content: readFileSync(join(packageRoot, 'src/plugin/skill.md'), 'utf8'),
  })
}
