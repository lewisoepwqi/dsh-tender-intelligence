import { exportRun } from './exporters.mjs'
import { errorInfo, nowIso } from './util.mjs'

const FAILURE_CLASSES = ['fetch', 'parse', 'ingest', 'snapshot', 'config', 'output', 'unknown']

export function emptyRunMetrics() {
  return {
    durationMs: null,
    sources: {},
    failures: Object.fromEntries(FAILURE_CLASSES.map(name => [name, 0])),
    model: {
      status: 'unknown', requests: null, inputTokens: null, outputTokens: null, costCny: null,
      basis: 'not_exposed_by_dsh_tool_result',
    },
    search: {
      status: 'unknown', requests: null, costCny: null,
      basis: 'not_exposed_by_dsh_tool_result',
    },
    outputs: { status: 'not_exported', written: 0, unchanged: 0, failed: 0 },
  }
}

export function newSourceMetrics(startedAt = nowIso()) {
  return {
    status: 'running', startedAt, finishedAt: null, durationMs: 0,
    fetchedCount: 0, parsedCount: 0, ingestedCount: 0, failureClass: null, failures: [],
  }
}

export function classifyFailure(error) {
  const code = String(error?.code ?? '')
  if (/^SNAPSHOT_/.test(code)) return 'snapshot'
  if (error?.stage === 'fetch' || /^(HTTP_|NETWORK_|TIMEOUT_|ROBOTS_|RESPONSE_|DNS_|TLS_|FETCH_|RUN_DEADLINE_)/.test(code)) return 'fetch'
  if (error?.stage === 'parse' || /^(PARSE_|EXPECTED_|UNSUPPORTED_)/.test(code)) return 'parse'
  if (error?.stage === 'config' || /^(SOURCE_|TASK_|CONFIG_|FIXTURE_SOURCE_)/.test(code)) return 'config'
  if (error?.stage === 'ingest' || /^(EVIDENCE_|MATCH_|SQLITE_|CONSTRAINT_)/.test(code)) return 'ingest'
  if (/^EXPORT_/.test(code)) return 'output'
  return 'unknown'
}

export function addFailure(metrics, error, sourceId = null) {
  const failureClass = classifyFailure(error)
  metrics.failures[failureClass] += 1
  if (sourceId && metrics.sources[sourceId]) {
    metrics.sources[sourceId].failureClass ??= failureClass
    metrics.sources[sourceId].failures.push({ failureClass, ...errorInfo(error) })
  }
  return failureClass
}

export function recordSourceObservation(store, { runId, sourceId, status, fetchedCount, parsedCount, ingestedCount, durationMs, failureClass, errors = [], startedAt, finishedAt, metrics = {} }) {
  const timestamp = finishedAt ?? nowIso()
  store.db.prepare(`INSERT INTO collection_run_sources(run_id,source_id,status,fetched_count,parsed_count,ingested_count,duration_ms,failure_class,started_at,finished_at,error_json,metrics_json)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(run_id,source_id) DO UPDATE SET status=excluded.status,fetched_count=excluded.fetched_count,parsed_count=excluded.parsed_count,ingested_count=excluded.ingested_count,duration_ms=excluded.duration_ms,failure_class=excluded.failure_class,started_at=excluded.started_at,finished_at=excluded.finished_at,error_json=excluded.error_json,metrics_json=excluded.metrics_json`)
    .run(runId, sourceId, status, fetchedCount, parsedCount, ingestedCount, durationMs, failureClass, startedAt ?? timestamp, timestamp, JSON.stringify(errors), JSON.stringify(metrics))
  const quality = { lastRunId: runId, mode: metrics.mode ?? 'unknown', durationMs, fetchedCount, parsedCount, ingestedCount, failureClass, lastErrors: errors }
  if (status === 'completed') {
    store.db.prepare("UPDATE sources SET health_status='healthy',last_success_at=?,quality_json=?,updated_at=? WHERE id=?")
      .run(timestamp, JSON.stringify(quality), timestamp, sourceId)
  } else {
    store.db.prepare("UPDATE sources SET health_status='failed',quality_json=?,updated_at=? WHERE id=?")
      .run(JSON.stringify(quality), timestamp, sourceId)
  }
}

export function finalizeSourceMetrics(store, { runId, sourceId, sourceMetrics, errors, mode }) {
  const status = sourceMetrics.failures.length ? 'failed' : 'completed'
  sourceMetrics.status = status
  sourceMetrics.finishedAt = nowIso()
  sourceMetrics.failureClass = sourceMetrics.failures[0]?.failureClass ?? null
  recordSourceObservation(store, {
    runId, sourceId, status,
    fetchedCount: sourceMetrics.fetchedCount,
    parsedCount: sourceMetrics.parsedCount,
    ingestedCount: sourceMetrics.ingestedCount,
    durationMs: sourceMetrics.durationMs,
    failureClass: sourceMetrics.failureClass,
    errors: sourceMetrics.failures,
    startedAt: sourceMetrics.startedAt,
    finishedAt: sourceMetrics.finishedAt,
    metrics: { ...sourceMetrics, mode },
  })
  return sourceMetrics
}

export function recordExportMetrics(store, runId, operations) {
  const run = store.db.prepare('SELECT metrics_json FROM collection_runs WHERE run_id=?').get(runId)
  if (!run) throw new Error(`RUN_NOT_FOUND: ${runId}`)
  const metrics = { ...emptyRunMetrics(), ...JSON.parse(run.metrics_json || '{}') }
  const outputs = { status: 'completed', written: 0, unchanged: 0, failed: 0, recordedAt: nowIso() }
  for (const operation of operations) {
    if (operation.status === 'written') outputs.written += 1
    else if (operation.status === 'unchanged') outputs.unchanged += 1
    else if (operation.status === 'failed') outputs.failed += 1
  }
  if (outputs.failed > 0) outputs.status = 'failed'
  metrics.outputs = outputs
  store.db.prepare('UPDATE collection_runs SET metrics_json=? WHERE run_id=?').run(JSON.stringify(metrics), runId)
  return metrics
}

export function exportRunObserved(options) {
  try {
    const operations = exportRun(options)
    recordExportMetrics(options.store, options.runId, operations)
    return operations
  } catch (error) {
    recordExportMetrics(options.store, options.runId, [{ status: 'failed', error: errorInfo(error) }])
    throw error
  }
}
