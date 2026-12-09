import { loadConfig } from './config.mjs'
import {
  approveConfigProposal,
  createBusinessScopeProposal,
  getCurrentConfigVersion,
  rollbackConfigVersion,
} from './config-proposals.mjs'
import { exportRunObserved } from './metrics.mjs'
import { recordHumanDecision } from './review-decisions.mjs'
import { runFixtureReplay } from './runner.mjs'
import { runOnlineDiscovery } from './online.mjs'

async function resolveCompanionConfig({ config, configStoreDir }) {
  try {
    const current = await getCurrentConfigVersion(configStoreDir)
    return { config: await loadConfig(current.configDir), current, initialized: true }
  } catch (error) {
    if (error.code !== 'CONFIG_STORE_NOT_INITIALIZED') throw error
    return { config, current: null, initialized: false }
  }
}

function profileSummary(config) {
  return {
    version: config.targetProfiles.version,
    modules: config.targetProfiles.modules.map(module => ({
      id: module.id,
      name: module.moduleName ?? module.primaryModule ?? module.id,
      definition: module.definition ?? '',
      keywords: module.keywords ?? module.positiveTerms ?? [],
      excludeTerms: module.excludeTerms ?? [],
    })),
  }
}

function taskSummary(config) {
  return [...config.tasks.values()].map(task => ({
    id: task.id,
    type: task.type,
    enabled: task.enabled !== false,
    sources: task.sources ?? [],
    fixtures: task.fixtures ?? [],
    lookbackHours: task.lookbackHours ?? null,
    maxPagesPerSource: task.maxPagesPerSource ?? null,
    maxDetailsPerSource: task.maxDetailsPerSource ?? null,
  }))
}

function companionExampleTask(config) {
  return {
    id: 'companion-example',
    type: 'fixture_replay',
    enabled: true,
    fixtures: ['fixtures/public/ccgp-award-example.html', 'fixtures/public/csg-notice-example.html'],
    targetProfiles: [config.targetProfiles.version],
    outputProfiles: [...config.outputs.values()].filter(output => output.enabled).map(output => output.id),
    maxDurationSeconds: 120,
  }
}

export async function getCompanionBootstrap({ store, config, configStoreDir }) {
  const resolved = await resolveCompanionConfig({ config, configStoreDir })
  const active = resolved.config
  const recentRuns = store.db.prepare(`SELECT run_id,task_id,status,started_at,finished_at,summary_json,metrics_json
    FROM collection_runs ORDER BY started_at DESC LIMIT 10`).all().map(run => ({
    runId: run.run_id,
    taskId: run.task_id,
    status: run.status,
    startedAt: run.started_at,
    finishedAt: run.finished_at,
    summary: JSON.parse(run.summary_json),
    metrics: JSON.parse(run.metrics_json),
  }))
  const reviews = store.db.prepare(`SELECT ri.*,mr.disposition AS match_disposition,mr.reason AS match_reason
    FROM review_items ri LEFT JOIN match_results mr ON mr.entity_type=ri.entity_type AND mr.entity_id=ri.entity_id
    WHERE ri.status='open' ORDER BY ri.updated_at DESC LIMIT 20`).all().map(item => {
    const evidence = store.db.prepare(`SELECT field_name,quote,claim_type,verification_status,extraction_method
      FROM evidence WHERE entity_type=? AND entity_id=? ORDER BY created_at DESC LIMIT 10`).all(item.entity_type, item.entity_id)
    return {
      id: item.id,
      kind: item.kind,
      entityType: item.entity_type,
      entityId: item.entity_id,
      reason: item.reason,
      status: item.status,
      matchDisposition: item.match_disposition,
      matchReason: item.match_reason,
      evidence,
    }
  })
  return {
    configStoreInitialized: resolved.initialized,
    exampleTaskId: 'companion-example',
    currentVersionId: resolved.current?.versionId ?? null,
    configHash: active.configHash,
    sources: [...active.sources.values()].map(source => ({
      id: source.id,
      name: source.name,
      enabled: source.enabled === true,
      access: source.accessReview?.status ?? source.status ?? 'unknown',
      adapter: source.adapter,
    })),
    profile: profileSummary(active),
    tasks: taskSummary(active),
    recentRuns,
    reviews,
  }
}

export async function createCompanionProposal({ store, config, configStoreDir, description, keywords, excludeTerms, actor }) {
  return createBusinessScopeProposal({ sourceConfigDir: config.root, storeDir: configStoreDir, description, keywords, excludeTerms, actor })
}

export async function approveCompanionProposal({ configStoreDir, proposalId, approvedBy, expectedCurrentVersionId }) {
  return approveConfigProposal({ storeDir: configStoreDir, proposalId, approvedBy, expectedCurrentVersionId })
}

export async function rollbackCompanionVersion({ configStoreDir, versionId, requestedBy, rationale }) {
  return rollbackConfigVersion({ storeDir: configStoreDir, versionId, requestedBy, rationale })
}

function headline(status) {
  if (status === 'completed') return '试跑完成'
  if (status === 'completed_with_errors') return '部分来源失败'
  if (status === 'interrupted') return '任务已中断'
  return '试跑失败'
}

export async function runCompanionTask({ store, config, configStoreDir, packageRoot, taskId, sourceIds = [], online = false, outputDir }) {
  const resolved = await resolveCompanionConfig({ config, configStoreDir })
  const active = resolved.config
  const configuredTask = active.tasks.get(taskId)
  const task = configuredTask ?? (taskId === 'companion-example' ? companionExampleTask(active) : null)
  if (!task) throw new Error(`TASK_NOT_FOUND: ${taskId}`)
  const runConfig = configuredTask ? active : { ...active, tasks: new Map(active.tasks).set(task.id, task) }
  const scopedTask = sourceIds.length ? { ...task, sources: sourceIds } : task
  if (scopedTask.type === 'online_discovery') {
    for (const sourceId of scopedTask.sources ?? []) {
      const source = active.sources.get(sourceId)
      if (!source?.enabled) throw new Error(`SOURCE_NOT_ENABLED: ${sourceId}`)
    }
  }
  let result
  if (scopedTask.type === 'fixture_replay') {
    result = await runFixtureReplay({ store, config: runConfig, task: scopedTask, workspaceRoot: packageRoot })
  } else if (scopedTask.type === 'online_discovery') {
    if (online !== true) throw new Error('ONLINE_CONFIRMATION_REQUIRED')
    result = await runOnlineDiscovery({ store, config: runConfig, task: scopedTask })
  } else {
    throw new Error(`TASK_TYPE_NOT_IMPLEMENTED: ${scopedTask.type}`)
  }
  const exports = exportRunObserved({ store, config: runConfig, runId: result.runId, outputDir })
  const run = store.db.prepare('SELECT metrics_json FROM collection_runs WHERE run_id=?').get(result.runId)
  return {
    runId: result.runId,
    status: result.summary.status,
    headline: headline(result.summary.status),
    documentsSucceeded: result.summary.documentsSucceeded,
    documentsFailed: result.summary.documentsFailed,
    newBusinessRecords: result.summary.newBusinessRecords,
    hasNoNewOpportunities: result.summary.hasNoNewOpportunities,
    reviewCount: store.db.prepare("SELECT COUNT(*) AS count FROM review_items WHERE status='open'").get().count,
    canRetry: true,
    summary: result.summary,
    metrics: JSON.parse(run.metrics_json),
    exports,
    errors: result.errors,
  }
}

export function decideCompanionReview({
  store,
  reviewItemId,
  decision,
  decidedBy,
  rationale,
  supersedesId = null,
  channel = 'web_ui',
  identityAssurance = 'agent_capable_channel',
  authMethod = 'session_principal',
  sessionPrincipal = null,
}) {
  return recordHumanDecision({
    store,
    reviewItemId,
    decision,
    decidedBy,
    rationale,
    supersedesId,
    channel,
    identityAssurance,
    authMethod,
    sessionPrincipal,
  })
}
