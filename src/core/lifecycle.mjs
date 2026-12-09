import { classifyStage, summarizeProjectStage, STAGES } from './stage.mjs'
import { makeId, normalizeKey, nowIso } from './util.mjs'

const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })

function methodFor(raw, regime) {
  const text = raw ?? ''
  if (/单一来源/.test(text)) return regime === 'soe' ? 'direct_procurement_single' : 'single_source'
  if (/竞争性磋商|磋商/.test(text)) return 'competitive_consultation'
  if (/竞争性谈判|谈判/.test(text)) return regime === 'soe' ? 'negotiation_procurement' : 'competitive_negotiation'
  if (/询价/.test(text)) return 'inquiry'
  if (/比选|询比/.test(text)) return 'comparison_selection'
  if (/竞价/.test(text)) return 'competitive_bidding'
  if (/邀请/.test(text)) return 'invited_tendering'
  if (/公开招标/.test(text)) return 'open_tendering'
  if (/框架协议/.test(text)) return 'framework_agreement'
  return null
}

function sourceInfo(store, sourceId) {
  const row = store.db.prepare('SELECT config_json FROM sources WHERE id=?').get(sourceId)
  if (!row) return { role: 'original_publisher', regime: 'unknown' }
  let source = {}
  try { source = JSON.parse(row.config_json) } catch {}
  return {
    role: source.role ?? (source.originalPublisher === false ? 'aggregator' : source.adapter === 'authorized_api_only' ? 'authorized_api' : 'original_publisher'),
    regime: source.type === 'government_procurement' ? 'government' : source.type === 'central_state_enterprise' ? 'soe' : 'unknown',
  }
}

function projectGroupIds(store, projectId) {
  return [projectId, ...store.db.prepare('SELECT id FROM projects WHERE merge_into_id=?').all(projectId).flatMap(row => projectGroupIds(store, row.id))]
}

function linkCanonicalNotices(store) {
  const rows = store.db.prepare('SELECT id,project_id,title,published_at,source_role FROM notices ORDER BY rowid').all()
  const groups = new Map()
  for (const row of rows) {
    const key = `${row.project_id}\u0000${normalizeKey(row.title)}\u0000${(row.published_at ?? '').slice(0, 10)}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  for (const group of groups.values()) {
    const canonical = group.find(row => row.source_role === 'original_publisher' || row.source_role === 'authorized_api') ?? group[0]
    for (const row of group) store.db.prepare('UPDATE notices SET canonical_notice_id=? WHERE id=?').run(canonical.id, row.id)
  }
}

export function syncProjectLifecycle(store) {
  const timestamp = nowIso()
  const notices = store.db.prepare('SELECT id,source_id,title,notice_type_raw,published_at FROM notices ORDER BY rowid').all()
  for (const notice of notices) {
    const stage = classifyStage(notice.title, notice.notice_type_raw)
    const source = sourceInfo(store, notice.source_id)
    const method = methodFor(notice.notice_type_raw, source.regime)
    const action = /更正|变更|修改|补遗/.test(notice.title) ? 'amendment' : /澄清|答疑/.test(notice.title) ? 'clarification' : /撤销|取消/.test(notice.title) ? 'cancellation' : 'original'
    store.db.prepare(`UPDATE notices SET stage_code=CASE WHEN stage_source='rule' THEN ? ELSE stage_code END,
      stage_source=stage_source,procurement_method_code=CASE WHEN stage_source='rule' THEN ? ELSE procurement_method_code END,
      procurement_regime=CASE WHEN stage_source='rule' THEN ? ELSE procurement_regime END,
      notice_action=CASE WHEN stage_source='rule' THEN ? ELSE notice_action END,
      source_role=CASE WHEN source_role='original_publisher' AND ?<>'original_publisher' THEN ? ELSE source_role END WHERE id=?`)
      .run(stage.code, method, source.regime, action, source.role, source.role, notice.id)
  }
  linkCanonicalNotices(store)
  const lots = store.db.prepare('SELECT id,tracking_status FROM lots').all()
  for (const lot of lots) {
    const rows = store.db.prepare(`SELECT n.stage_code,n.published_at,n.created_at FROM notices n JOIN notice_lots nl ON nl.notice_id=n.id
      WHERE nl.lot_id=? ORDER BY n.rowid`).all(lot.id)
    const rankedRows = rows.map(row => ({ code: row.stage_code, ...(STAGES[row.stage_code] ?? STAGES.other) })).filter(stage => stage.rank > 0 && stage.advances)
    const latest = rankedRows.sort((left, right) => right.rank - left.rank)[0]
    const stageCode = latest?.code ?? 'other'
    const stage = STAGES[stageCode] ?? STAGES.other
    const isTerminal = stage.terminal ? 1 : 0
    const trackingStatus = isTerminal ? 'completed' : lot.tracking_status === 'paused' ? 'paused' : 'active'
    const lastDate = rows.map(row => row.published_at).filter(Boolean).sort().at(-1)
    const nextExpectedAt = !isTerminal && lastDate ? new Date(Date.parse(lastDate) + (stageCode === 'candidate_publicity' ? 7 : 30) * 86400000).toISOString() : null
    store.db.prepare('UPDATE lots SET current_stage=?,stage_updated_at=?,is_terminal=?,tracking_status=?,next_expected_at=? WHERE id=?')
      .run(stageCode, timestamp, isTerminal, trackingStatus, nextExpectedAt, lot.id)
    store.db.prepare(`INSERT INTO tracking_queue(lot_id,priority,next_expected_at,status,last_checked_at,attempts) VALUES (?,?,?,?,?,0)
      ON CONFLICT(lot_id) DO UPDATE SET next_expected_at=excluded.next_expected_at,status=excluded.status,last_checked_at=excluded.last_checked_at`)
      .run(lot.id, stage.rank, nextExpectedAt, trackingStatus, timestamp)
  }
  const projects = store.db.prepare('SELECT id,tracking_status FROM projects WHERE merge_into_id IS NULL').all()
  for (const project of projects) {
    const groupIds = projectGroupIds(store, project.id)
    const placeholders = groupIds.map(() => '?').join(',')
    const projectLots = store.db.prepare(`SELECT l.current_stage,l.is_terminal,l.tracking_status FROM lots l JOIN procurement_rounds r ON r.id=l.round_id WHERE r.project_id IN (${placeholders})`).all(...groupIds)
    let summary
    if (projectLots.length) summary = summarizeProjectStage(projectLots.map(lot => ({ stageCode: lot.current_stage, isTerminal: Boolean(lot.is_terminal) })))
    else {
      const rows = store.db.prepare(`SELECT stage_code FROM notices WHERE project_id IN (${placeholders}) ORDER BY rowid`).all(...groupIds)
      const latest = rows.map(row => STAGES[row.stage_code] ?? STAGES.other).filter(stage => stage.rank > 0 && stage.advances).sort((a, b) => b.rank - a.rank)[0]
      summary = { stageCode: latest ? Object.keys(STAGES).find(code => STAGES[code] === latest) : 'other', stageLabel: latest?.label ?? STAGES.other.label, allTerminal: latest?.terminal ?? false, terminalCount: latest?.terminal ? 1 : 0, lotCount: 0 }
    }
    const origin = store.db.prepare(`SELECT COUNT(*) AS count FROM notices WHERE project_id IN (${placeholders}) AND source_role IN ('original_publisher','authorized_api')`).get(...groupIds).count > 0
    const paused = store.db.prepare(`SELECT COUNT(*) AS count FROM lots l JOIN procurement_rounds r ON r.id=l.round_id WHERE r.project_id IN (${placeholders}) AND l.tracking_status='paused'`).get(...groupIds).count > 0
    const trackingStatus = summary.allTerminal ? 'completed' : project.tracking_status === 'paused' || paused ? 'paused' : 'active'
    store.db.prepare('UPDATE projects SET current_stage_summary=?,origin_status=?,tracking_status=? WHERE id=?')
      .run(summary.stageCode, origin ? 'original_confirmed' : 'lead_only', trackingStatus, project.id)
  }
  return timestamp
}

function cleanProjectName(value) {
  return normalizeKey(String(value ?? '').replace(/采购意向|招标公告|中标候选人|中标结果|成交结果|结果公告|更正公告|澄清公告|终止公告|重新招标|二次招标/g, ' '))
}

export function findProjectIdentityCandidates({ store, projectId }) {
  const project = store.db.prepare('SELECT * FROM projects WHERE id=?').get(projectId)
  if (!project) throw fail('PROJECT_NOT_FOUND', projectId)
  const rows = store.db.prepare('SELECT * FROM projects WHERE id<>? AND merge_into_id IS NULL').all(projectId)
  const buyer = project.buyer_id
  const number = project.project_number ? normalizeKey(project.project_number) : null
  const name = cleanProjectName(project.project_name)
  return rows.map(candidate => {
    const sameBuyer = buyer && candidate.buyer_id === buyer
    const sameNumber = number && candidate.project_number && normalizeKey(candidate.project_number) === number
    const candidateName = cleanProjectName(candidate.project_name)
    const nameEqual = name && candidateName && (name === candidateName || name.includes(candidateName) || candidateName.includes(name))
    let score = 0
    const reasons = []
    if (sameBuyer) { score += 0.45; reasons.push('采购单位相同') }
    if (sameNumber) { score += 0.5; reasons.push('项目编号相同') }
    if (nameEqual) { score += name === candidateName ? 0.35 : 0.2; reasons.push('项目名称相近') }
    return { id: candidate.id, projectName: candidate.project_name, projectNumber: candidate.project_number, buyerName: null, confidence: Number(score.toFixed(2)), reasons, autoMerge: sameBuyer && sameNumber }
  }).filter(candidate => candidate.confidence >= 0.6).sort((left, right) => right.confidence - left.confidence)
}

export function resolveProjectIdentity({ store, buyerId, projectNumber, projectName }) {
  if (!buyerId || !projectNumber) return { projectId: null, method: 'unresolved' }
  const canonicalId = id => {
    let current = id
    const seen = new Set()
    while (current && !seen.has(current)) {
      seen.add(current)
      const row = store.db.prepare('SELECT merge_into_id FROM projects WHERE id=?').get(current)
      if (!row?.merge_into_id) return current
      current = row.merge_into_id
    }
    return current
  }
  const normalized = normalizeKey(projectNumber)
  const exact = store.db.prepare('SELECT id FROM projects WHERE buyer_id=? AND lower(project_number)=lower(?) LIMIT 1').get(buyerId, projectNumber)
  if (exact) {
    const projectId = canonicalId(exact.id)
    const round = store.db.prepare('SELECT id FROM procurement_rounds WHERE project_id=? ORDER BY created_at LIMIT 1').get(exact.id)
    return { projectId, roundId: round?.id ?? null, method: 'buyer_project_number' }
  }
  const fallback = store.db.prepare('SELECT id FROM projects WHERE buyer_id=?').all(buyerId).find(project => normalizeKey(project.project_number) === normalized)
  if (fallback) {
    const projectId = canonicalId(fallback.id)
    const round = store.db.prepare('SELECT id FROM procurement_rounds WHERE project_id=? ORDER BY created_at LIMIT 1').get(fallback.id)
    return { projectId, roundId: round?.id ?? null, method: 'buyer_project_number' }
  }
  return { projectId: null, method: 'new' }
}

export function mergeProjects({ store, sourceProjectId, targetProjectId, actor, rationale }) {
  if (sourceProjectId === targetProjectId) throw fail('PROJECT_MERGE_SAME', 'source and target must differ')
  if (!actor?.trim() || !rationale?.trim()) throw fail('PROJECT_MERGE_JUSTIFICATION_REQUIRED', 'actor and rationale are required')
  const source = store.db.prepare('SELECT * FROM projects WHERE id=?').get(sourceProjectId)
  const target = store.db.prepare('SELECT * FROM projects WHERE id=?').get(targetProjectId)
  if (!source || !target) throw fail('PROJECT_NOT_FOUND', 'source or target does not exist')
  if (source.merge_into_id) throw fail('PROJECT_ALREADY_MERGED', sourceProjectId)
  let cursor = target
  const seen = new Set()
  while (cursor.merge_into_id) {
    if (seen.has(cursor.id)) throw fail('PROJECT_MERGE_CYCLE', 'merge cycle detected')
    seen.add(cursor.id)
    cursor = store.db.prepare('SELECT * FROM projects WHERE id=?').get(cursor.merge_into_id)
    if (!cursor) throw fail('PROJECT_NOT_FOUND', 'merge target chain is broken')
  }
  const timestamp = nowIso()
  store.transaction(() => {
    store.db.prepare('UPDATE projects SET merge_into_id=?,last_updated_at=? WHERE id=?').run(target.id, timestamp, source.id)
    store.db.prepare(`INSERT INTO entity_links(id,left_type,left_id,right_type,right_id,relation,method,confidence,evidence_json,status,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(makeId('link', 'project', source.id, target.id), 'project', source.id, 'project', target.id, 'merged_into', 'human', 1, JSON.stringify({ actor, rationale }), 'confirmed', timestamp)
  })
  syncProjectLifecycle(store)
  return { sourceProjectId, targetProjectId, status: 'merged' }
}

export function splitProject({ store, projectId, actor, rationale }) {
  if (!actor?.trim() || !rationale?.trim()) throw fail('PROJECT_SPLIT_JUSTIFICATION_REQUIRED', 'actor and rationale are required')
  const project = store.db.prepare('SELECT * FROM projects WHERE id=?').get(projectId)
  if (!project?.merge_into_id) throw fail('PROJECT_NOT_MERGED', projectId)
  const timestamp = nowIso()
  store.transaction(() => {
    store.db.prepare('UPDATE projects SET merge_into_id=NULL,last_updated_at=? WHERE id=?').run(timestamp, projectId)
    store.db.prepare("UPDATE entity_links SET status='reversed' WHERE left_type='project' AND left_id=? AND relation='merged_into' AND status='confirmed'").run(projectId)
  })
  syncProjectLifecycle(store)
  return { projectId, status: 'split' }
}

export function setProjectTracking({ store, projectId, status, actor }) {
  if (!['active', 'paused'].includes(status)) throw fail('PROJECT_TRACKING_STATUS_INVALID', status)
  if (!actor?.trim()) throw fail('ACTOR_REQUIRED', 'actor is required')
  const project = store.db.prepare('SELECT id FROM projects WHERE id=?').get(projectId)
  if (!project) throw fail('PROJECT_NOT_FOUND', projectId)
  store.transaction(() => {
    store.db.prepare('UPDATE projects SET tracking_status=? WHERE id=?').run(status, projectId)
    store.db.prepare("UPDATE lots SET tracking_status=? WHERE id IN (SELECT l.id FROM lots l JOIN procurement_rounds r ON r.id=l.round_id WHERE r.project_id=? AND l.is_terminal=0)").run(status, projectId)
  })
  syncProjectLifecycle(store)
  return { projectId, trackingStatus: status }
}

export function refreshProjectTextIndex(store) {
  store.db.exec('DELETE FROM project_fts')
  const projects = store.db.prepare('SELECT * FROM projects WHERE merge_into_id IS NULL').all()
  const insert = store.db.prepare('INSERT INTO project_fts(project_id,project_name,buyer_name,notice_titles,notice_content,supplier_names) VALUES (?,?,?,?,?,?)')
  store.transaction(() => {
    for (const project of projects) {
      const ids = projectGroupIds(store, project.id)
      const placeholders = ids.map(() => '?').join(',')
      const buyer = project.buyer_id ? store.db.prepare('SELECT display_name FROM organizations WHERE id=?').get(project.buyer_id)?.display_name ?? '' : ''
      const notices = store.db.prepare(`SELECT title,content_text FROM notices WHERE project_id IN (${placeholders})`).all(...ids)
      const suppliers = store.db.prepare(`SELECT DISTINCT o.display_name FROM bid_records b JOIN organizations o ON o.id=b.supplier_id
        JOIN notices n ON n.id=b.notice_id WHERE n.project_id IN (${placeholders})`).all(...ids).map(row => row.display_name)
      insert.run(project.id, project.project_name, buyer, notices.map(row => row.title).join(' '), notices.map(row => row.content_text).join(' '), suppliers.join(' '))
    }
  })
}
