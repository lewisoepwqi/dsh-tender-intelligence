import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { atomicWriteSync, makeId, nowIso, stableHash } from './util.mjs'

const parse = value => JSON.parse(value ?? 'null')

function runRecord(store, runId) {
  const run = store.db.prepare('SELECT * FROM collection_runs WHERE run_id=?').get(runId)
  if (!run) throw new Error(`RUN_NOT_FOUND: ${runId}`)
  return run
}

function matchesForRun(store, runId) {
  return store.db.prepare(`SELECT run_id AS first_run_id,run_id AS last_run_id,match_id AS id,profile_version,entity_type,entity_id,disposition,matches_json,exclusion_json,reason,review_required
    FROM match_run_results WHERE run_id=? ORDER BY entity_type,entity_id`).all(runId)
}

function entityPayload(store, match) {
  const evidence = store.db.prepare('SELECT * FROM evidence WHERE entity_type=? AND entity_id=? ORDER BY field_name,raw_document_id').all(match.entity_type, match.entity_id)
    .map(item => ({ ...item, extracted: parse(item.extracted_json) }))
  let entity = null
  let notice = null
  if (match.entity_type === 'lot') {
    const lot = store.db.prepare('SELECT * FROM lots WHERE id=?').get(match.entity_id)
    entity = lot ? {
      id: lot.id,
      roundId: lot.round_id,
      lotKey: lot.lot_key,
      subjectRaw: lot.subject_raw,
      lotNumberRaw: lot.lot_number_raw,
      lotName: lot.lot_name,
      budget: parse(lot.budget_json),
      ceiling: parse(lot.ceiling_json),
      contentText: lot.content_text,
    } : null
    notice = store.db.prepare('SELECT n.* FROM notices n JOIN notice_lots nl ON nl.notice_id=n.id WHERE nl.lot_id=?').get(match.entity_id)
  } else if (match.entity_type === 'manual_record') {
    const manual = store.db.prepare('SELECT * FROM manual_records WHERE id=?').get(match.entity_id)
    entity = manual ? { id: manual.id, recordType: manual.record_type, externalId: manual.external_id, verificationStatus: manual.verification_status, ...parse(manual.normalized_json) } : null
  } else {
    const project = store.db.prepare('SELECT * FROM projects WHERE id=?').get(match.entity_id)
    entity = project ? {
      id: project.id,
      projectNumber: project.project_number,
      projectName: project.project_name,
      buyerId: project.buyer_id,
      regionRaw: project.region_raw,
      identityStatus: project.identity_status,
    } : null
    notice = store.db.prepare('SELECT * FROM notices WHERE project_id=? ORDER BY published_at DESC LIMIT 1').get(match.entity_id)
  }
  const agentReview = store.db.prepare('SELECT * FROM agent_reviews WHERE entity_type=? AND entity_id=? ORDER BY created_at DESC LIMIT 1').get(match.entity_type, match.entity_id)
  return {
    entity,
    agentReview: agentReview ? { id: agentReview.id, relevant: agentReview.relevant === null ? null : Boolean(agentReview.relevant), matchDegree: agentReview.match_degree, matchedModules: parse(agentReview.matched_modules_json), reason: agentReview.reason, uncertainty: agentReview.uncertainty, confidence: agentReview.confidence, needsHumanReview: Boolean(agentReview.needs_human_review), claimType: agentReview.claim_type } : null,
    notice: notice ? {
      id: notice.id,
      title: notice.title,
      url: notice.url,
      noticeType: notice.notice_type,
      publishedAt: notice.published_at,
      sourceId: notice.source_id,
    } : null,
    evidence,
  }
}

function recordExport(store, { profile, match, adapter, content, fileName, outputDir, runId, entityType = match?.entity_type ?? 'run', entityId = match?.entity_id ?? runId }) {
  const contentHash = stableHash({ profileId: profile.id, entityType, entityId, content })
  const existing = store.db.prepare('SELECT * FROM export_records WHERE output_profile_id=? AND entity_type=? AND entity_id=? AND content_hash=?')
    .get(profile.id, entityType, entityId, contentHash)
  if (existing) return { adapter, outputProfileId: profile.id, entityType, entityId, status: 'unchanged', path: existing.output_path }
  const path = resolve(outputDir, runId, fileName)
  atomicWriteSync(path, content)
  const timestamp = nowIso()
  store.db.prepare(`INSERT INTO export_records(id,output_profile_id,adapter,entity_type,entity_id,content_hash,run_id,output_path,status,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .run(makeId('export', profile.id, entityType, entityId, contentHash), profile.id, adapter, entityType, entityId, contentHash, runId, path, 'written', timestamp)
  return { adapter, outputProfileId: profile.id, entityType, entityId, status: 'written', path }
}

function runReport(run) {
  const summary = parse(run.summary_json) ?? {}
  const errors = parse(run.error_json) ?? []
  return [
    '# 招投标情报采集运行报告',
    '',
    `- 运行 ID：\`${run.run_id}\``,
    `- 任务：\`${run.task_id}\``,
    `- 状态：**${run.status}**`,
    `- 配置哈希：\`${run.config_hash}\``,
    `- 开始：${run.started_at}`,
    `- 结束：${run.finished_at ?? '未结束'}`,
    '',
    '## 计数（均来自本次实际执行）',
    '',
    '```json',
    JSON.stringify(summary, null, 2),
    '```',
    '',
    '## 异常',
    '',
    errors.length ? `\`\`\`json\n${JSON.stringify(errors, null, 2)}\n\`\`\`` : '无记录异常。',
    '',
    '> 状态为失败时不得解读为“无新增商机”；无新增公告、无相关项目和获取失败分别记录。',
    '',
  ].join('\n')
}

export function exportRun({ store, config, runId, outputDir }) {
  const run = runRecord(store, runId)
  const task = config.tasks.get(run.task_id)
  const profiles = (task?.outputProfiles ?? []).map(id => config.outputs.get(id)).filter(profile => profile?.enabled)
  const operations = []
  const matches = matchesForRun(store, runId)
  for (const profile of profiles) {
    if (profile.adapter === 'markdown_run_report') {
      operations.push(recordExport(store, { profile, match: null, adapter: profile.adapter, content: runReport(run), fileName: profile.fileName ?? 'collection-report.md', outputDir, runId }))
      continue
    }
    if (profile.adapter === 'jsonl') {
      const included = new Set(profile.includeStages ?? ['needs_semantic_review', 'confirmed_relevant'])
      for (const match of matches) {
        if (!included.has(match.disposition)) continue
        const related = entityPayload(store, match)
        const value = {
          schemaVersion: 1,
          profileVersion: match.profile_version,
          entityType: match.entity_type,
          entityId: match.entity_id,
          disposition: match.disposition,
          matches: parse(match.matches_json),
          exclusionTerms: parse(match.exclusion_json),
          reason: match.reason,
          entity: related.entity,
          agentReview: related.agentReview,
          notice: related.notice,
          evidence: related.evidence,
        }
        const path = resolve(outputDir, runId, profile.fileName ?? 'tender-intelligence.jsonl')
        const content = `${JSON.stringify(value)}\n`
        const contentHash = stableHash({ profileId: profile.id, entityType: match.entity_type, entityId: match.entity_id, value })
        const existing = store.db.prepare('SELECT * FROM export_records WHERE output_profile_id=? AND entity_type=? AND entity_id=? AND content_hash=?')
          .get(profile.id, match.entity_type, match.entity_id, contentHash)
        if (existing) {
          operations.push({ adapter: profile.adapter, outputProfileId: profile.id, entityType: match.entity_type, entityId: match.entity_id, status: 'unchanged', path: existing.output_path })
          continue
        }
        const previous = existsSync(path) ? (awaitImportRead(path)) : ''
        atomicWriteSync(path, `${previous}${content}`)
        store.db.prepare(`INSERT INTO export_records(id,output_profile_id,adapter,entity_type,entity_id,content_hash,run_id,output_path,status,created_at)
          VALUES (?,?,?,?,?,?,?,?,?,?)`)
          .run(makeId('export', profile.id, match.entity_type, match.entity_id, contentHash), profile.id, profile.adapter, match.entity_type, match.entity_id, contentHash, runId, path, 'written', nowIso())
        operations.push({ adapter: profile.adapter, outputProfileId: profile.id, entityType: match.entity_type, entityId: match.entity_id, status: 'written', path })
      }
      continue
    }
    if (profile.adapter === 'markdown_opportunities') {
      const candidates = matches.filter(match => match.disposition === 'needs_semantic_review' || match.disposition === 'confirmed_relevant')
      if (!candidates.length) continue
      const body = ['# 招投标候选商机', '', '> 关键词候选不等于已确认业务相关性；正式使用前请完成语义与投标可行性复核。', '']
      for (const match of candidates) {
        const related = entityPayload(store, match)
        body.push(`## ${related.notice?.title ?? match.entity_id}`, '', `- 状态：${match.disposition}`, `- 原始链接：${related.notice?.url ?? '未知'}`, `- 匹配：${match.matches_json}`, `- 原因：${match.reason}`, '')
      }
      const entityId = makeId('opportunity_batch', candidates.map(match => match.id))
      operations.push(recordExport(store, { profile, match: { entity_type: 'opportunity_batch', entity_id: entityId }, adapter: profile.adapter, content: `${body.join('\n')}\n`, fileName: profile.fileName ?? 'opportunities.md', outputDir, runId }))
    }
  }
  return operations
}

// Kept synchronous to make export atomicity and tests deterministic.
import { readFileSync } from 'node:fs'
function awaitImportRead(path) {
  return readFileSync(path, 'utf8')
}
