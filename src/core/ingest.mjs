import { createHash } from 'node:crypto'
import { makeId, normalizeKey, nowIso } from './util.mjs'
import { parseDocument } from './parsers/index.mjs'
import { screenNotice } from './screening.mjs'
import { findProjectIdentityCandidates, refreshProjectTextIndex, resolveProjectIdentity, syncProjectLifecycle } from './lifecycle.mjs'
import { classifyStage } from './stage.mjs'

const PARSER_VERSION = 'public-html-v1'
const json = value => JSON.stringify(value ?? null)

function insertIgnore(store, table, columns, values) {
  const placeholders = columns.map(() => '?').join(',')
  return store.db.prepare(`INSERT OR IGNORE INTO ${table}(${columns.join(',')}) VALUES (${placeholders})`).run(...values).changes
}

function organization(store, name, timestamp) {
  if (!name) return null
  const normalized = normalizeKey(name)
  const id = makeId('org', normalized)
  insertIgnore(store, 'organizations', ['id', 'normalized_name', 'display_name', 'created_at', 'updated_at'], [id, normalized, name, timestamp, timestamp])
  insertIgnore(store, 'organization_aliases', ['organization_id', 'alias', 'alias_type'], [id, name, 'source_raw'])
  return id
}

export function review(store, { kind, entityType, entityId, reason, details = {}, timestamp, profileVersion }) {
  const id = makeId('review', kind, entityType, entityId, ...(profileVersion ? [profileVersion] : []))
  insertIgnore(store, 'review_items', ['id', 'kind', 'entity_type', 'entity_id', 'reason', 'details_json', 'status', 'created_at', 'updated_at'], [id, kind, entityType, entityId, reason, json(details), 'open', timestamp, timestamp])
  store.db.prepare('UPDATE review_items SET reason=?,details_json=?,updated_at=? WHERE id=? AND status=\'open\'').run(reason, json(details), timestamp, id)
}

function mapEvidenceEntity(evidence, ids) {
  if (evidence.entityType === 'project') return ids.projectId
  if (evidence.entityType === 'notice') return ids.noticeId
  if (evidence.entityType === 'lot') return ids.lotIds.get(evidence.entityKey)
  if (evidence.entityType === 'bid') return ids.bidIds.get(evidence.entityKey)
  return evidence.entityKey
}

export function ingestParsedDocument({ store, config, source, input, parsed, runId }) {
  const timestamp = nowIso()
  const html = input.html
  const contentHash = createHash('sha256').update(html).digest('hex')
  const canonicalUrl = parsed.notice?.canonicalUrl ?? input.finalUrl ?? input.url
  const rawDocumentId = makeId('doc', source.id, canonicalUrl, contentHash)
  const textContent = parsed.notice?.contentText ?? input.html.replace(/<[^>]+>/g, ' ')
  const snapshotPath = store.writeSnapshot(contentHash, html)
  const result = store.transaction(() => {
    const summary = { rawDocumentsNew: 0, discoveryCandidatesNew: 0, projectsNew: 0, roundsNew: 0, noticesNew: 0, lotsNew: 0, bidsNew: 0, evidenceNew: 0, matchesNewOrChanged: 0 }
    summary.rawDocumentsNew += insertIgnore(store, 'raw_documents',
      ['id', 'source_id', 'url', 'final_url', 'source_notice_id', 'retrieved_at', 'http_status', 'content_type', 'headers_json', 'content_hash', 'snapshot_path', 'text_content', 'parser_version', 'kind', 'created_at'],
      [rawDocumentId, source.id, input.url, input.finalUrl ?? input.url, parsed.notice?.sourceNoticeId ?? null, input.retrievedAt, input.httpStatus ?? null, input.contentType ?? null, json(input.headers ?? {}), contentHash, snapshotPath, textContent, PARSER_VERSION, parsed.kind, timestamp])
    if (parsed.kind === 'discovery') {
      for (const candidate of parsed.candidates) {
        const id = makeId('candidate', rawDocumentId, candidate.url)
        summary.discoveryCandidatesNew += insertIgnore(store, 'discovery_candidates',
          ['id', 'raw_document_id', 'source_id', 'url', 'title', 'buyer_name', 'published_at', 'notice_type', 'status', 'candidate_json'],
          [id, rawDocumentId, source.id, candidate.url, candidate.title, candidate.buyerName, candidate.publishedAt, candidate.noticeType, 'new', json(candidate)])
      }
      return summary
    }
    const notice = parsed.notice
    const noticeStage = classifyStage(notice.title, notice.noticeTypeRaw)
    const buyerId = organization(store, notice.buyerName, timestamp)
    const strongIdentity = Boolean(notice.projectNumber && buyerId)
    const identity = resolveProjectIdentity({ store, buyerId, projectNumber: notice.projectNumber, projectName: notice.projectName })
    const projectId = identity.projectId ?? (strongIdentity
      ? makeId('project', buyerId, normalizeKey(notice.projectNumber))
      : makeId('project', source.id, notice.sourceNoticeId))
    const isNewProject = identity.projectId === null
    summary.projectsNew += insertIgnore(store, 'projects',
      ['id', 'project_number', 'project_name', 'buyer_id', 'region_raw', 'identity_status', 'raw_json', 'first_discovered_at', 'last_updated_at'],
      [projectId, notice.projectNumber, notice.projectName, buyerId, notice.regionRaw, strongIdentity ? 'strong_buyer_project_number' : 'unresolved', json({ sourceId: source.id, sourceNoticeId: notice.sourceNoticeId }), timestamp, timestamp])
    store.db.prepare('UPDATE projects SET project_name=?,region_raw=COALESCE(?,region_raw),raw_json=?,last_updated_at=? WHERE id=?')
      .run(notice.projectName, notice.regionRaw, json({ sourceId: source.id, sourceNoticeId: notice.sourceNoticeId }), timestamp, projectId)
    if (!strongIdentity) review(store, { kind: 'project_identity_unresolved', entityType: 'project', entityId: projectId, reason: 'Missing buyer or project number; do not auto-merge by title.', details: { title: notice.title }, timestamp })
    if (isNewProject) {
      for (const candidate of findProjectIdentityCandidates({ store, projectId })) {
        store.db.prepare(`INSERT INTO entity_links(id,left_type,left_id,right_type,right_id,relation,method,confidence,evidence_json,status,created_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(makeId('link', 'identity-candidate', projectId, candidate.id), 'project', projectId, 'project', candidate.id, 'possible_same_project', 'deterministic_fuzzy', candidate.confidence, JSON.stringify({ reasons: candidate.reasons }), 'candidate', timestamp)
        review(store, { kind: 'project_identity_candidate', entityType: 'project', entityId: projectId, reason: '发现疑似同一项目，需人工判断是否合并。', details: { candidateProjectId: candidate.id, confidence: candidate.confidence, reasons: candidate.reasons }, timestamp })
      }
    }

    const existingRoundCount = store.db.prepare('SELECT COUNT(*) AS count FROM procurement_rounds WHERE project_id=?').get(projectId).count
    let roundHint = noticeStage.code === 'retender_notice' && notice.roundHint === 'initial' ? `retender-${existingRoundCount + 1}` : notice.roundHint
    let roundId = identity.roundId && roundHint === 'initial' ? identity.roundId : makeId('round', projectId, roundHint)
    const matchingNotice = store.db.prepare(`SELECT round_id FROM notices WHERE project_id=? AND lower(title)=lower(?)
      AND substr(COALESCE(published_at,''),1,10)=substr(COALESCE(?,''),1,10)
      ORDER BY CASE WHEN source_role IN ('original_publisher','authorized_api') THEN 0 ELSE 1 END,rowid LIMIT 1`).get(projectId, notice.title, notice.publishedAt)
    if (matchingNotice) {
      roundId = matchingNotice.round_id
      roundHint = store.db.prepare('SELECT round_hint FROM procurement_rounds WHERE id=?').get(roundId)?.round_hint ?? roundHint
    }
    summary.roundsNew += insertIgnore(store, 'procurement_rounds', ['id', 'project_id', 'round_hint', 'round_label', 'raw_json', 'created_at'], [roundId, projectId, roundHint, roundHint, json({ evidenceTitle: notice.projectName }), timestamp])
    const roundCount = store.db.prepare('SELECT COUNT(*) AS count FROM procurement_rounds WHERE project_id=?').get(projectId).count
    if (roundCount > 1) review(store, { kind: 'procurement_round_relationship', entityType: 'project', entityId: projectId, reason: 'Multiple procurement rounds need lifecycle relationship verification.', details: { roundId }, timestamp })

    const noticeId = makeId('notice', source.id, notice.url)
    summary.noticesNew += insertIgnore(store, 'notices',
      ['id', 'source_id', 'source_notice_id', 'url', 'project_id', 'round_id', 'title', 'notice_type', 'notice_type_raw', 'procurement_method_raw', 'stage_raw', 'published_at', 'published_raw', 'project_amounts_json', 'content_text', 'latest_raw_document_id', 'created_at', 'updated_at'],
      [noticeId, source.id, notice.sourceNoticeId, notice.url, projectId, roundId, notice.title, notice.noticeType, notice.noticeTypeRaw, notice.procurementMethodRaw, notice.stageRaw, notice.publishedAt, notice.publishedRaw, json(notice.projectAmounts), notice.contentText, rawDocumentId, timestamp, timestamp])
    store.db.prepare(`UPDATE notices SET title=?,notice_type=?,notice_type_raw=?,procurement_method_raw=?,stage_raw=?,published_at=?,published_raw=?,project_amounts_json=?,content_text=?,latest_raw_document_id=?,updated_at=? WHERE id=?`)
      .run(notice.title, notice.noticeType, notice.noticeTypeRaw, notice.procurementMethodRaw, notice.stageRaw, notice.publishedAt, notice.publishedRaw, json(notice.projectAmounts), notice.contentText, rawDocumentId, timestamp, noticeId)
    insertIgnore(store, 'notice_documents', ['notice_id', 'raw_document_id', 'relation'], [noticeId, rawDocumentId, 'source_snapshot'])

    const lotIds = new Map()
    const bidIds = new Map()
    for (const lot of notice.lots) {
      const numberOrName = lot.lotNumberRaw && lot.lotNumberRaw !== 'unnumbered' ? normalizeKey(lot.lotNumberRaw) : normalizeKey(lot.lotName)
      const persistentLotKey = makeId('lot_identity', roundId, normalizeKey(lot.subjectRaw), numberOrName)
      const lotId = makeId('lot', persistentLotKey)
      lotIds.set(lot.lotKey, lotId)
      summary.lotsNew += insertIgnore(store, 'lots',
        ['id', 'round_id', 'lot_key', 'subject_raw', 'lot_number_raw', 'lot_name', 'budget_json', 'ceiling_json', 'content_text', 'raw_json', 'created_at', 'updated_at'],
        [lotId, roundId, persistentLotKey, lot.subjectRaw, lot.lotNumberRaw, lot.lotName, json(lot.budget), json(lot.ceiling), lot.contentText ?? '', json(lot), timestamp, timestamp])
      store.db.prepare('UPDATE lots SET subject_raw=?,lot_number_raw=?,lot_name=?,budget_json=?,ceiling_json=?,content_text=?,raw_json=?,updated_at=? WHERE id=?')
        .run(lot.subjectRaw, lot.lotNumberRaw, lot.lotName, json(lot.budget), json(lot.ceiling), lot.contentText ?? '', json(lot), timestamp, lotId)
      insertIgnore(store, 'notice_lots', ['notice_id', 'lot_id'], [noticeId, lotId])
      for (const bid of lot.bids) {
        const supplierId = organization(store, bid.supplierName, timestamp)
        const bidId = makeId('bid', noticeId, lotId, supplierId, bid.role, bid.rank ?? '')
        bidIds.set(`${lot.lotKey}::${bid.supplierName}`, bidId)
        summary.bidsNew += insertIgnore(store, 'bid_records',
          ['id', 'notice_id', 'lot_id', 'supplier_id', 'role', 'rank', 'price_json', 'created_at', 'updated_at'],
          [bidId, noticeId, lotId, supplierId, bid.role, bid.rank, json(bid.price), timestamp, timestamp])
        store.db.prepare('UPDATE bid_records SET role=?,rank=?,price_json=?,updated_at=? WHERE id=?').run(bid.role, bid.rank, json(bid.price), timestamp, bidId)
        if (bid.role === 'winner') {
          insertIgnore(store, 'awards', ['id', 'notice_id', 'lot_id', 'supplier_id', 'amount_json', 'status', 'created_at'], [makeId('award', bidId), noticeId, lotId, supplierId, json(bid.price), 'active', timestamp])
        }
      }
    }
    const ids = { projectId, roundId, noticeId, lotIds, bidIds }
    for (const evidence of notice.evidence) {
      const entityId = mapEvidenceEntity(evidence, ids)
      if (!entityId) throw new Error(`EVIDENCE_ENTITY_UNRESOLVED: ${evidence.entityType}:${evidence.entityKey}`)
      summary.evidenceNew += insertIgnore(store, 'evidence',
        ['id', 'entity_type', 'entity_id', 'field_name', 'quote', 'extracted_json', 'raw_document_id', 'extraction_method', 'claim_type', 'confidence', 'verification_status', 'created_at'],
        [evidence.id, evidence.entityType, entityId, evidence.fieldName, evidence.quote, json(evidence.extractedValue), rawDocumentId, evidence.extractionMethod, evidence.claimType, evidence.confidence, evidence.verificationStatus, timestamp])
    }
    for (const match of screenNotice({ notice, targetProfiles: config.targetProfiles })) {
      const entityId = match.entityType === 'lot' ? lotIds.get(match.entityKey) : projectId
      if (!entityId) throw new Error(`MATCH_ENTITY_UNRESOLVED: ${match.entityKey}`)
      const matchId = makeId('match', config.targetProfiles.version, match.entityType, entityId)
      const inserted = insertIgnore(store, 'match_results',
        ['id', 'profile_version', 'entity_type', 'entity_id', 'disposition', 'matches_json', 'exclusion_json', 'reason', 'review_required', 'first_run_id', 'last_run_id', 'created_at', 'updated_at'],
        [matchId, String(config.targetProfiles.version), match.entityType, entityId, match.disposition, json(match.matches), json(match.exclusionTerms), match.reason, match.reviewRequired ? 1 : 0, runId, runId, timestamp, timestamp])
      const changed = store.db.prepare('UPDATE match_results SET disposition=?,matches_json=?,exclusion_json=?,reason=?,review_required=?,last_run_id=?,updated_at=? WHERE id=?')
        .run(match.disposition, json(match.matches), json(match.exclusionTerms), match.reason, match.reviewRequired ? 1 : 0, runId, timestamp, matchId).changes
      summary.matchesNewOrChanged += inserted || changed
      store.db.prepare(`INSERT OR REPLACE INTO match_run_results(run_id,match_id,profile_version,entity_type,entity_id,disposition,matches_json,exclusion_json,reason,review_required,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
        .run(runId, matchId, String(config.targetProfiles.version), match.entityType, entityId, match.disposition, json(match.matches), json(match.exclusionTerms), match.reason, match.reviewRequired ? 1 : 0, timestamp)
      if (match.reviewRequired) review(store, { kind: 'semantic_relevance', entityType: match.entityType, entityId, reason: match.reason, details: { profileVersion: config.targetProfiles.version, matches: match.matches }, timestamp, profileVersion: config.targetProfiles.version })
    }
    return summary
  })
  syncProjectLifecycle(store)
  refreshProjectTextIndex(store)
  return result
}

export function parseAndIngest({ store, config, source, input, runId }) {
  let parsed
  try {
    parsed = parseDocument({ source, ...input })
  } catch (error) {
    error.stage = 'parse'
    throw error
  }
  try {
    const summary = ingestParsedDocument({ store, config, source, input, parsed, runId })
    return { parsed, summary }
  } catch (error) {
    error.stage = 'ingest'
    throw error
  }
}
