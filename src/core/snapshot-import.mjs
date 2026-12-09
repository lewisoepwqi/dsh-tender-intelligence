import { join } from 'node:path'
import { parseAndIngest } from './ingest.mjs'
import { classifyFailure, emptyRunMetrics, exportRunObserved, recordSourceObservation } from './metrics.mjs'
import { assertAllowedUrl } from './util.mjs'

const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })
const DEFAULT_MAX_BYTES = 3000000

// A snapshot the caller actually retrieved. HTML stays untrusted evidence; it is
// never executed. Both the agent tool and the authenticated page use this path.
export function importVerifiedSnapshot({ store, config, dataDir, sourceId, url, html, finalUrl, retrievedAt, contentType = 'text/html', httpStatus = 200, actor = 'dsh_agent', mode = 'snapshot_import' }) {
  if (!sourceId || !url || typeof html !== 'string' || !html.trim()) throw fail('SOURCE_URL_AND_HTML_REQUIRED', 'sourceId, url and html are required')
  const source = config.sources.get(sourceId)
  if (!source?.enabled || source.accessReview?.status !== 'approved_for_conservative_public_poc') throw fail('SOURCE_NOT_ENABLED_FOR_VERIFIED_IMPORT', sourceId)
  assertAllowedUrl(url, source)
  if (Buffer.byteLength(html, 'utf8') > (source.request?.maxBytes ?? DEFAULT_MAX_BYTES)) throw fail('RESPONSE_TOO_LARGE', 'snapshot exceeds the source request limit')
  const input = { url, finalUrl: finalUrl ?? url, html, retrievedAt: retrievedAt ?? new Date().toISOString(), contentType, httpStatus, headers: {} }
  const taskId = mode === 'human_upload' ? 'human_snapshot_import' : 'agent_snapshot_import'
  const { runId } = store.startRun({ taskId, configHash: config.configHash })
  const metrics = emptyRunMetrics()
  metrics.search = { status: 'not_applicable', requests: 0, costCny: null, basis: 'snapshot_import_has_no_search' }
  try {
    const result = parseAndIngest({ store, config, source, input, runId })
    const summary = { ...result.summary, documentsSucceeded: 1, documentsFailed: 0, status: 'completed', actor, mode }
    recordSourceObservation(store, { runId, sourceId: source.id, status: 'completed', fetchedCount: 1, parsedCount: 1, ingestedCount: 1, durationMs: 0, failureClass: null, errors: [], metrics: { mode } })
    store.finishRun(runId, 'completed', summary, [], metrics)
    const exports = exportRunObserved({ store, config, runId, outputDir: join(dataDir, 'exports') })
    return { runId, sourceId: source.id, summary, exports }
  } catch (error) {
    recordSourceObservation(store, { runId, sourceId: source.id, status: 'failed', fetchedCount: 1, parsedCount: 0, ingestedCount: 0, durationMs: 0, failureClass: classifyFailure(error), errors: [{ message: error.message }], metrics: { mode } })
    store.finishRun(runId, 'failed', { documentsSucceeded: 0, documentsFailed: 1, status: 'failed' }, [{ message: error.message }], metrics)
    throw error
  }
}
