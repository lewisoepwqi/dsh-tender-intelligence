import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createEvidence } from './evidence.mjs'
import { review } from './ingest.mjs'
import { screenEntity } from './screening.mjs'
import { makeId, normalizeWhitespace, nowIso, stableHash } from './util.mjs'
import { emptyRunMetrics } from './metrics.mjs'

const json = value => JSON.stringify(value ?? null)

function insertIgnore(store, table, columns, values) {
  return store.db.prepare(`INSERT OR IGNORE INTO ${table}(${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`).run(...values).changes
}

function recordText(record) {
  return normalizeWhitespace(Object.values(record.raw ?? {}).map(value => value === null || value === undefined ? '' : String(value)).join(' '))
}

function recordQuality({ store, record, id, timestamp }) {
  const add = (kind, reason, details = {}) => review(store, { kind, entityType: 'manual_record', entityId: id, reason, details, timestamp })
  if (!record.projectDisplayName || !record.customer || (record.recordType === 'legacy_bid' && !record.competitor)) {
    add('legacy_incomplete_record', 'Historical/manual row is incomplete and is not an unconditional positive sample.', { externalId: record.externalId })
  }
  for (const field of ['lotCeiling', 'projectCeiling', 'awardAmount', 'quote']) {
    const money = record[field]
    if (money?.status === 'unparsed') add('legacy_money_unparsed', `Money field ${field} is not numeric; raw value is preserved.`, { field, raw: money.raw })
    if (money?.status === 'reported' && Number(money.normalizedCny) === 0) add('legacy_money_zero_review', `Money field ${field} is a reported zero; do not reinterpret it as unknown or free of charge.`, { field, raw: money.raw })
  }
  if (record.entryMode === '分标包录入' && record.lotNumberRaw === null) add('SPLIT_LOT_MISSING_NUMBER', '分标包录入时标包号为空')
  if (record.stageRaw === '中标结果公告' && !record.awardTypeRaw) add('AWARD_TYPE_MISSING', '中标结果公告未填写项目中标类型')
  if (record.stageRaw === '中标结果公告' && record.awardAmount?.normalizedWan === null) add('AWARD_AMOUNT_MISSING', '中标结果公告未填写中标金额')
  if (record.resultRaw === '中标候选人' && record.rank === null) add('CANDIDATE_RANK_MISSING', '中标候选人排名为空')
  if (record.resultRaw === '中标' && record.quote?.normalizedWan === null) add('WINNING_BID_QUOTE_MISSING', '中标竞对记录报价为空')
}

export async function runLegacyExcelImport({ store, config, task, canonicalPath }) {
  const canonical = JSON.parse(await readFile(canonicalPath, 'utf8'))
  if (canonical.schemaVersion !== 1 || !canonical.sourceWorkbook?.sha256) throw new Error('LEGACY_CANONICAL_SCHEMA_INVALID')
  const source = { id: 'manual-legacy-excel', name: '人工历史 Excel（未验证来源）', adapter: 'manual', enabled: true }
  const timestamp = nowIso()
  store.db.prepare('INSERT INTO sources(id,config_json,enabled,updated_at) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET config_json=excluded.config_json,enabled=excluded.enabled,updated_at=excluded.updated_at')
    .run(source.id, JSON.stringify(source), 1, timestamp)
  const { runId } = store.startRun({ taskId: task.id, configHash: config.configHash })
  const summary = {
    documentsSucceeded: 0,
    documentsFailed: 0,
    rawDocumentsNew: 0,
    manualProjectsNew: 0,
    manualBidsNew: 0,
    evidenceNew: 0,
    matchesNewOrChanged: 0,
    reviewItems: 0,
  }
  const errors = []
  const metrics = emptyRunMetrics()
  metrics.search = { status: 'not_applicable', requests: 0, costCny: null, basis: 'manual_import_has_no_search' }
  try {
    const serialized = JSON.stringify(canonical)
    const computedHash = createHash('sha256').update(serialized).digest('hex')
    const rawDocumentId = makeId('doc', source.id, canonical.sourceWorkbook.sha256)
    const snapshotPath = store.writeSnapshot(computedHash, serialized, 'json')
    const textContent = normalizeWhitespace([...canonical.projects, ...canonical.bids].map(recordText).join(' '))
    store.transaction(() => {
      summary.rawDocumentsNew += insertIgnore(store, 'raw_documents',
        ['id', 'source_id', 'url', 'final_url', 'source_notice_id', 'retrieved_at', 'http_status', 'content_type', 'headers_json', 'content_hash', 'snapshot_path', 'text_content', 'parser_version', 'kind', 'created_at'],
        [rawDocumentId, source.id, `file://${canonical.sourceWorkbook.path}`, `file://${canonical.sourceWorkbook.path}`, canonical.sourceWorkbook.sha256, timestamp, null, 'application/json', '{}', computedHash, snapshotPath, textContent, 'legacy-excel-json-v1', 'manual_import', timestamp])
      for (const record of [...canonical.projects, ...canonical.bids]) {
        const id = makeId('manual', canonical.sourceWorkbook.sha256, record.externalId)
        const fingerprint = stableHash({ customer: record.customer, project: record.projectDisplayName, lotNumber: record.lotNumberRaw, lotName: record.lotName })
        const inserted = insertIgnore(store, 'manual_records',
          ['id', 'source_id', 'raw_document_id', 'record_type', 'external_id', 'row_number', 'fingerprint', 'raw_json', 'normalized_json', 'verification_status', 'created_at', 'updated_at'],
          [id, source.id, rawDocumentId, record.recordType, record.externalId, record.row, fingerprint, json(record.raw), json(record), record.verificationStatus ?? 'unverified_history', timestamp, timestamp])
        if (inserted) {
          if (record.recordType === 'legacy_project') summary.manualProjectsNew += 1
          else summary.manualBidsNew += 1
        }
        for (const [fieldName, cell] of Object.entries(record.cellEvidence ?? {})) {
          const evidence = createEvidence({
            entityType: 'manual_record', entityKey: id, fieldName, quote: cell.value,
            extractedValue: cell.value, rawDocumentId, contentText: textContent,
            extractionMethod: `excel_cell:${cell.cell}`, claimType: 'human_supplied_unverified', confidence: 0,
            verificationStatus: 'unverified_history',
          })
          summary.evidenceNew += insertIgnore(store, 'evidence',
            ['id', 'entity_type', 'entity_id', 'field_name', 'quote', 'extracted_json', 'raw_document_id', 'extraction_method', 'claim_type', 'confidence', 'verification_status', 'created_at'],
            [evidence.id, evidence.entityType, id, fieldName, evidence.quote, json(evidence.extractedValue), rawDocumentId, evidence.extractionMethod, evidence.claimType, evidence.confidence, evidence.verificationStatus, timestamp])
        }
        recordQuality({ store, record, id, timestamp })
        if (record.recordType === 'legacy_project') {
          const match = screenEntity({ text: `${record.projectDisplayName ?? ''} ${record.lotName ?? ''}`, targetProfiles: config.targetProfiles, entityType: 'manual_record', entityKey: id })
          const matchId = makeId('match', config.targetProfiles.version, 'manual_record', id)
          insertIgnore(store, 'match_results',
            ['id', 'profile_version', 'entity_type', 'entity_id', 'disposition', 'matches_json', 'exclusion_json', 'reason', 'review_required', 'first_run_id', 'last_run_id', 'created_at', 'updated_at'],
            [matchId, String(config.targetProfiles.version), 'manual_record', id, match.disposition, json(match.matches), json(match.exclusionTerms), match.reason, match.reviewRequired ? 1 : 0, runId, runId, timestamp, timestamp])
          store.db.prepare('UPDATE match_results SET disposition=?,matches_json=?,exclusion_json=?,reason=?,review_required=?,last_run_id=?,updated_at=? WHERE id=?')
            .run(match.disposition, json(match.matches), json(match.exclusionTerms), match.reason, match.reviewRequired ? 1 : 0, runId, timestamp, matchId)
          store.db.prepare(`INSERT OR REPLACE INTO match_run_results(run_id,match_id,profile_version,entity_type,entity_id,disposition,matches_json,exclusion_json,reason,review_required,created_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
            .run(runId, matchId, String(config.targetProfiles.version), 'manual_record', id, match.disposition, json(match.matches), json(match.exclusionTerms), match.reason, match.reviewRequired ? 1 : 0, timestamp)
          summary.matchesNewOrChanged += 1
          if (match.reviewRequired) review(store, { kind: 'semantic_relevance', entityType: 'manual_record', entityId: id, reason: match.reason, details: { matches: match.matches, profileVersion: config.targetProfiles.version }, timestamp })
        }
      }
    })
    summary.reviewItems = store.db.prepare("SELECT COUNT(*) AS count FROM review_items WHERE entity_type='manual_record' AND status='open'").get().count
    summary.documentsSucceeded = 1
    summary.status = 'completed'
  } catch (error) {
    summary.documentsFailed = 1
    summary.status = 'failed'
    errors.push({ name: error.name, code: error.code ?? 'UNKNOWN_ERROR', message: error.message })
  }
  summary.newBusinessRecords = summary.manualProjectsNew + summary.manualBidsNew
  summary.hasNoNewOpportunities = summary.status !== 'failed' && summary.newBusinessRecords === 0
  store.finishRun(runId, summary.status, summary, errors, metrics)
  if (errors.length) throw new Error(`LEGACY_IMPORT_FAILED: ${errors[0].message}`)
  return { runId, summary, errors }
}
