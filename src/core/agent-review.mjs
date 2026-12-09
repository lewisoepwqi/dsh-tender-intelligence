import { createEvidence } from './evidence.mjs'
import { review } from './ingest.mjs'
import { makeId, nowIso } from './util.mjs'
import { emptyRunMetrics } from './metrics.mjs'

const json = value => JSON.stringify(value ?? null)

function entityContext(store, entityType, entityId) {
  if (entityType === 'lot') {
    const lot = store.db.prepare('SELECT * FROM lots WHERE id=?').get(entityId)
    const notice = store.db.prepare('SELECT n.* FROM notices n JOIN notice_lots nl ON nl.notice_id=n.id WHERE nl.lot_id=?').get(entityId)
    return { text: `${notice?.content_text ?? ''} ${lot?.content_text ?? ''}`, rawDocumentId: notice?.latest_raw_document_id, match: store.db.prepare("SELECT * FROM match_results WHERE entity_type='lot' AND entity_id=?").get(entityId) }
  }
  if (entityType === 'project') {
    const notice = store.db.prepare('SELECT * FROM notices WHERE project_id=? ORDER BY published_at DESC LIMIT 1').get(entityId)
    return { text: notice?.content_text ?? '', rawDocumentId: notice?.latest_raw_document_id, match: store.db.prepare("SELECT * FROM match_results WHERE entity_type='project' AND entity_id=?").get(entityId) }
  }
  if (entityType === 'manual_record') {
    const manual = store.db.prepare('SELECT * FROM manual_records WHERE id=?').get(entityId)
    return { text: manual?.normalized_json ?? '', rawDocumentId: manual?.raw_document_id, match: store.db.prepare("SELECT * FROM match_results WHERE entity_type='manual_record' AND entity_id=?").get(entityId) }
  }
  throw new Error(`REVIEW_ENTITY_TYPE_UNSUPPORTED: ${entityType}`)
}

export function applyAgentReview({ store, config, input, actor = 'dsh_agent' }) {
  if (!['lot', 'project', 'manual_record'].includes(input.entityType)) throw new Error('REVIEW_ENTITY_TYPE_UNSUPPORTED')
  if (typeof input.relevant !== 'boolean') throw new Error('RELEVANT_BOOLEAN_REQUIRED')
  if (!input.reason?.trim()) throw new Error('REVIEW_REASON_REQUIRED')
  if (!Array.isArray(input.evidenceQuotes) || input.evidenceQuotes.length === 0) throw new Error('REVIEW_EVIDENCE_REQUIRED')
  if (input.confidence !== undefined && (input.confidence < 0 || input.confidence > 1)) throw new Error('CONFIDENCE_OUT_OF_RANGE')
  const modules = new Set(config.targetProfiles.modules.map(module => module.id))
  for (const moduleId of input.matchedModuleIds ?? []) {
    if (!modules.has(moduleId)) throw new Error(`UNKNOWN_BUSINESS_MODULE: ${moduleId}`)
  }
  const context = entityContext(store, input.entityType, input.entityId)
  if (!context.rawDocumentId || !context.match) throw new Error('REVIEW_ENTITY_NOT_FOUND')
  const { runId } = store.startRun({ taskId: 'agent_semantic_review', configHash: config.configHash })
  const timestamp = nowIso()
  const metrics = emptyRunMetrics()
  metrics.search = { status: 'not_applicable', requests: 0, costCny: null, basis: 'semantic_review_has_no_search' }
  try {
    const disposition = input.needsHumanReview ? 'needs_human_review' : input.relevant ? 'agent_relevant' : 'agent_excluded'
    const reviewId = makeId('agent_review', runId, input.entityType, input.entityId)
    store.transaction(() => {
      store.db.prepare(`INSERT INTO agent_reviews(id,run_id,match_id,entity_type,entity_id,relevant,match_degree,matched_modules_json,reason,uncertainty,confidence,needs_human_review,claim_type,input_json,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(reviewId, runId, context.match.id, input.entityType, input.entityId, input.relevant ? 1 : 0, input.matchDegree ?? null, json(input.matchedModuleIds ?? []), input.reason, input.uncertainty ?? null, input.confidence ?? null, input.needsHumanReview === false ? 0 : 1, 'agent_inferred', json({ ...input, actor }), timestamp)
      store.db.prepare('UPDATE match_results SET disposition=?,reason=?,review_required=?,last_run_id=?,updated_at=? WHERE id=?')
        .run(disposition, input.reason, input.needsHumanReview === false ? 0 : 1, runId, timestamp, context.match.id)
      store.db.prepare(`INSERT OR REPLACE INTO match_run_results(run_id,match_id,profile_version,entity_type,entity_id,disposition,matches_json,exclusion_json,reason,review_required,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
        .run(runId, context.match.id, context.match.profile_version, input.entityType, input.entityId, disposition, context.match.matches_json, context.match.exclusion_json, input.reason, input.needsHumanReview === false ? 0 : 1, timestamp)
      for (const quote of input.evidenceQuotes) {
        const evidence = createEvidence({
          entityType: input.entityType, entityKey: input.entityId, fieldName: 'semantic_relevance', quote,
          extractedValue: { relevant: input.relevant, reason: input.reason }, rawDocumentId: context.rawDocumentId,
          contentText: context.text, extractionMethod: 'agent_semantic_review', claimType: 'agent_inferred',
          confidence: input.confidence ?? 0, verificationStatus: 'quote_verified_inference_unreviewed',
        })
        store.db.prepare(`INSERT INTO evidence(id,entity_type,entity_id,field_name,quote,extracted_json,raw_document_id,extraction_method,claim_type,confidence,verification_status,created_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
          .run(makeId('evd_agent', reviewId, quote), input.entityType, input.entityId, 'semantic_relevance', evidence.quote, json(evidence.extractedValue), context.rawDocumentId, evidence.extractionMethod, evidence.claimType, evidence.confidence, evidence.verificationStatus, timestamp)
      }
      if (input.needsHumanReview !== false) {
        review(store, { kind: 'agent_semantic_uncertainty', entityType: input.entityType, entityId: input.entityId, reason: input.uncertainty || input.reason, details: { reviewId }, timestamp })
      }
    })
    const summary = { status: 'completed', agentReviews: 1, relevant: input.relevant, disposition, claimType: 'agent_inferred', humanConfirmed: false }
    store.finishRun(runId, 'completed', summary, [], metrics)
    return { runId, reviewId, summary }
  } catch (error) {
    store.finishRun(runId, 'failed', { status: 'failed', agentReviews: 0 }, [{ message: error.message }], metrics)
    throw error
  }
}
