import { PolicyHttpClient } from './http.mjs'
import { parseAndIngest } from './ingest.mjs'
import { discoveryUrls, selectCandidates } from './sources.mjs'
import { errorInfo, isAbortError } from './util.mjs'
import { addFailure, emptyRunMetrics, finalizeSourceMetrics, newSourceMetrics } from './metrics.mjs'

function registerSources(store, config) {
  const timestamp = new Date().toISOString()
  for (const source of config.sources.values()) {
    store.db.prepare(`INSERT INTO sources(id,config_json,enabled,updated_at) VALUES (?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET config_json=excluded.config_json,enabled=excluded.enabled,updated_at=excluded.updated_at`)
      .run(source.id, JSON.stringify(source), source.enabled ? 1 : 0, timestamp)
  }
}

const emptySummary = () => ({
  documentsSucceeded: 0,
  documentsFailed: 0,
  sourcesSucceeded: 0,
  sourcesFailed: 0,
  rawDocumentsNew: 0,
  discoveryCandidatesNew: 0,
  projectsNew: 0,
  roundsNew: 0,
  noticesNew: 0,
  lotsNew: 0,
  bidsNew: 0,
  evidenceNew: 0,
  matchesNewOrChanged: 0,
})

function addSummary(target, addition) {
  for (const [key, value] of Object.entries(addition)) target[key] += value
}

export async function runOnlineDiscovery({ store, config, task, now = new Date(), clientFactory = source => new PolicyHttpClient(source), signal }) {
  if (!task.enabled) throw new Error('TASK_DISABLED: online collection requires explicit task enablement')
  registerSources(store, config)
  const started = Date.now()
  const { runId } = store.startRun({ taskId: task.id, configHash: config.configHash })
  const stopHeartbeat = store.startHeartbeat(runId)
  const summary = emptySummary()
  const errors = []
  const metrics = emptyRunMetrics()
  const start = new Date(now.getTime() - (task.lookbackHours ?? 24) * 3600000)
  const failBeforeFetch = (sourceId, code, message) => {
    const sourceMetric = newSourceMetrics()
    metrics.sources[sourceId] = sourceMetric
    const error = Object.assign(new Error(message), { code, stage: 'config' })
    errors.push({ sourceId, ...errorInfo(error) })
    addFailure(metrics, error, sourceId)
    summary.sourcesFailed += 1
    finalizeSourceMetrics(store, { runId, sourceId, sourceMetrics: sourceMetric, errors, mode: 'online_discovery' })
  }
  const finalizeSearchMetrics = () => {
    metrics.search = {
      status: 'measured',
      requests: Object.values(metrics.sources).reduce((total, source) => total + source.fetchedCount, 0),
      costCny: null,
      budget: {
        maxPagesPerSource: task.maxPagesPerSource ?? 1,
        maxDetailsPerSource: task.maxDetailsPerSource ?? 30,
        maxDurationSeconds: task.maxDurationSeconds ?? 600,
      },
      basis: 'http_client_get_attempts',
    }
  }
  try {
    for (const sourceId of task.sources ?? []) {
      const source = config.sources.get(sourceId)
      if (!source) {
        failBeforeFetch(sourceId, 'SOURCE_NOT_CONFIGURED', 'Source is not configured')
        continue
      }
      if (!source.enabled) {
        failBeforeFetch(sourceId, 'SOURCE_DISABLED', 'Source is disabled; not treated as zero notices')
        continue
      }
      if (source.accessReview?.status !== 'approved_for_conservative_public_poc') {
        failBeforeFetch(sourceId, 'SOURCE_ACCESS_NOT_APPROVED', `Access status: ${source.accessReview?.status ?? 'missing'}`)
        continue
      }
      const sourceMetric = newSourceMetrics()
      metrics.sources[sourceId] = sourceMetric
      const sourceStarted = Date.now()
      try {
        const client = clientFactory(source)
        const candidates = []
        for (const url of discoveryUrls({ source, task, start, end: now })) {
          signal?.throwIfAborted()
          if (Date.now() - started > (task.maxDurationSeconds ?? 600) * 1000) throw new Error('RUN_DEADLINE_EXCEEDED')
          sourceMetric.fetchedCount += 1
          const input = await client.get(url)
          const result = parseAndIngest({ store, config, source, input, runId })
          sourceMetric.parsedCount += 1
          sourceMetric.ingestedCount += 1
          addSummary(summary, result.summary)
          summary.documentsSucceeded += 1
          if (result.parsed.kind !== 'discovery') throw new Error(`EXPECTED_DISCOVERY_DOCUMENT: ${url}`)
          candidates.push(...result.parsed.candidates)
        }
        const selected = selectCandidates({ candidates, task, start, end: now }).slice(0, task.maxDetailsPerSource ?? 30)
        for (const candidate of selected) {
          signal?.throwIfAborted()
          if (Date.now() - started > (task.maxDurationSeconds ?? 600) * 1000) throw new Error('RUN_DEADLINE_EXCEEDED')
          sourceMetric.fetchedCount += 1
          const input = await client.get(candidate.url)
          const result = parseAndIngest({ store, config, source, input, runId })
          sourceMetric.parsedCount += 1
          sourceMetric.ingestedCount += 1
          addSummary(summary, result.summary)
          summary.documentsSucceeded += 1
          if (result.parsed.kind !== 'notice') throw new Error(`EXPECTED_NOTICE_DOCUMENT: ${candidate.url}`)
        }
        summary.sourcesSucceeded += 1
      } catch (error) {
        summary.sourcesFailed += 1
        summary.documentsFailed += 1
        errors.push({ sourceId, ...errorInfo(error) })
        addFailure(metrics, error, sourceId)
      } finally {
        sourceMetric.durationMs = Math.max(0, Date.now() - sourceStarted)
        finalizeSourceMetrics(store, { runId, sourceId, sourceMetrics: sourceMetric, errors, mode: 'online_discovery' })
      }
    }
    finalizeSearchMetrics()
    summary.status = summary.sourcesSucceeded === 0 ? 'failed' : summary.sourcesFailed > 0 ? 'completed_with_errors' : 'completed'
    summary.newBusinessRecords = summary.projectsNew + summary.noticesNew + summary.lotsNew + summary.bidsNew
    summary.hasNoNewOpportunities = summary.status !== 'failed' && summary.newBusinessRecords === 0
    store.finishRun(runId, summary.status, summary, errors, metrics)
    return { runId, summary, errors }
  } catch (error) {
    errors.push(errorInfo(error))
    addFailure(metrics, error)
    finalizeSearchMetrics()
    summary.status = isAbortError(error) ? 'interrupted' : 'failed'
    summary.newBusinessRecords = summary.projectsNew + summary.noticesNew + summary.lotsNew + summary.bidsNew
    summary.hasNoNewOpportunities = false
    store.finishRun(runId, summary.status, summary, errors, metrics)
    throw error
  } finally {
    stopHeartbeat()
  }
}
