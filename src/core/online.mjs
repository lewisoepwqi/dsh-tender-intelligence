import { PolicyHttpClient } from './http.mjs'
import { parseAndIngest } from './ingest.mjs'
import { discoveryUrls, selectCandidates } from './sources.mjs'
import { errorInfo, isAbortError } from './util.mjs'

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
  const summary = emptySummary()
  const errors = []
  const start = new Date(now.getTime() - (task.lookbackHours ?? 24) * 3600000)
  try {
  for (const sourceId of task.sources ?? []) {
    const source = config.sources.get(sourceId)
    if (!source) {
      errors.push({ sourceId, code: 'SOURCE_NOT_CONFIGURED', message: 'Source is not configured' })
      summary.sourcesFailed += 1
      continue
    }
    if (!source.enabled) {
      errors.push({ sourceId, code: 'SOURCE_DISABLED', message: 'Source is disabled; not treated as zero notices' })
      summary.sourcesFailed += 1
      continue
    }
    if (source.accessReview?.status !== 'approved_for_conservative_public_poc') {
      errors.push({ sourceId, code: 'SOURCE_ACCESS_NOT_APPROVED', message: `Access status: ${source.accessReview?.status ?? 'missing'}` })
      summary.sourcesFailed += 1
      continue
    }
    const client = clientFactory(source)
    const candidates = []
    let sourceFailed = false
    try {
      for (const url of discoveryUrls({ source, task, start, end: now })) {
        signal?.throwIfAborted()
        if (Date.now() - started > (task.maxDurationSeconds ?? 600) * 1000) throw new Error('RUN_DEADLINE_EXCEEDED')
        const input = await client.get(url)
        const result = parseAndIngest({ store, config, source, input, runId })
        addSummary(summary, result.summary)
        summary.documentsSucceeded += 1
        if (result.parsed.kind !== 'discovery') throw new Error(`EXPECTED_DISCOVERY_DOCUMENT: ${url}`)
        candidates.push(...result.parsed.candidates)
      }
      const selected = selectCandidates({ candidates, task, start, end: now }).slice(0, task.maxDetailsPerSource ?? 30)
      for (const candidate of selected) {
        signal?.throwIfAborted()
        if (Date.now() - started > (task.maxDurationSeconds ?? 600) * 1000) throw new Error('RUN_DEADLINE_EXCEEDED')
        const input = await client.get(candidate.url)
        const result = parseAndIngest({ store, config, source, input, runId })
        addSummary(summary, result.summary)
        summary.documentsSucceeded += 1
        if (result.parsed.kind !== 'notice') throw new Error(`EXPECTED_NOTICE_DOCUMENT: ${candidate.url}`)
      }
      summary.sourcesSucceeded += 1
      store.db.prepare('INSERT OR REPLACE INTO collection_run_sources(run_id,source_id,status,fetched_count,parsed_count,error_json) VALUES (?,?,?,?,?,?)')
        .run(runId, sourceId, 'completed', summary.documentsSucceeded, summary.documentsSucceeded, '[]')
    } catch (error) {
      sourceFailed = true
      summary.sourcesFailed += 1
      summary.documentsFailed += 1
      errors.push({ sourceId, ...errorInfo(error) })
      store.db.prepare('INSERT OR REPLACE INTO collection_run_sources(run_id,source_id,status,fetched_count,parsed_count,error_json) VALUES (?,?,?,?,?,?)')
        .run(runId, sourceId, 'failed', summary.documentsSucceeded, summary.documentsSucceeded, JSON.stringify([errorInfo(error)]))
    }
    if (sourceFailed) continue
  }
  summary.status = summary.sourcesSucceeded === 0 ? 'failed' : summary.sourcesFailed > 0 ? 'completed_with_errors' : 'completed'
  summary.newBusinessRecords = summary.projectsNew + summary.noticesNew + summary.lotsNew + summary.bidsNew
  summary.hasNoNewOpportunities = summary.status !== 'failed' && summary.newBusinessRecords === 0
  store.finishRun(runId, summary.status, summary, errors)
  return { runId, summary, errors }
  } catch (error) {
    errors.push(errorInfo(error))
    summary.status = isAbortError(error) ? 'interrupted' : 'failed'
    summary.newBusinessRecords = summary.projectsNew + summary.noticesNew + summary.lotsNew + summary.bidsNew
    summary.hasNoNewOpportunities = false
    store.finishRun(runId, summary.status, summary, errors)
    throw error
  }
}
