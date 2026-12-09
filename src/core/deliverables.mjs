import { makeId, nowIso, stableHash } from './util.mjs'

const fail = (code, message, extra = {}) => Object.assign(new Error(`${code}: ${message}`), { code, ...extra })
const REF_TYPES = new Set(['project', 'notice', 'lot', 'source', 'run'])
const KINDS = new Set(['brief', 'report', 'list', 'memo'])

function normalizeRef(ref) {
  if (typeof ref === 'string') {
    const separator = ref.indexOf(':')
    if (separator <= 0) throw fail('DELIVERABLE_REF_INVALID', `reference must be <type>:<id>: ${ref}`)
    return { entityType: ref.slice(0, separator), entityId: ref.slice(separator + 1), role: 'included', evidenceRequired: true }
  }
  if (!ref || typeof ref !== 'object') throw fail('DELIVERABLE_REF_INVALID', 'reference must be an object or <type>:<id>')
  return {
    entityType: ref.entityType,
    entityId: ref.entityId,
    role: ref.role ?? 'included',
    evidenceRequired: ref.evidenceRequired !== false,
  }
}

export function normalizeDeliverableRefs(refs) {
  if (!Array.isArray(refs)) throw fail('DELIVERABLE_REFS_INVALID', 'refs must be an array')
  const seen = new Set()
  const normalized = []
  for (const raw of refs) {
    const ref = normalizeRef(raw)
    if (!REF_TYPES.has(ref.entityType)) throw fail('DELIVERABLE_REF_TYPE_INVALID', ref.entityType)
    if (typeof ref.entityId !== 'string' || !ref.entityId.trim()) throw fail('DELIVERABLE_REF_ID_REQUIRED', 'entityId is required')
    if (typeof ref.role !== 'string' || !ref.role.trim()) throw fail('DELIVERABLE_REF_ROLE_REQUIRED', 'role is required')
    const key = `${ref.entityType}:${ref.entityId}`
    if (seen.has(key)) continue
    seen.add(key)
    normalized.push({ ...ref, entityId: ref.entityId.trim(), role: ref.role.trim() })
  }
  return normalized
}

function entityExists(store, ref) {
  const table = { project: 'projects', notice: 'notices', lot: 'lots', source: 'sources', run: 'collection_runs' }[ref.entityType]
  const column = ref.entityType === 'run' ? 'run_id' : 'id'
  return Boolean(store.db.prepare(`SELECT ${column} FROM ${table} WHERE ${column}=?`).get(ref.entityId))
}

function evidenceForRef(store, ref) {
  if (!ref.evidenceRequired || !['project', 'notice', 'lot'].includes(ref.entityType)) return { required: Boolean(ref.evidenceRequired), total: null, verified: null, ok: true }
  let row
  if (ref.entityType === 'project') {
    row = store.db.prepare(`SELECT COUNT(*) AS total,
      SUM(CASE WHEN verification_status IN ('verified_quote','quote_verified') THEN 1 ELSE 0 END) AS verified
      FROM evidence WHERE
        (entity_type='project' AND entity_id=?)
        OR (entity_type='notice' AND entity_id IN (SELECT id FROM notices WHERE project_id=?))
        OR (entity_type='lot' AND entity_id IN (SELECT l.id FROM lots l JOIN procurement_rounds r ON r.id=l.round_id WHERE r.project_id=?))`).get(ref.entityId, ref.entityId, ref.entityId)
  } else if (ref.entityType === 'notice') {
    row = store.db.prepare(`SELECT COUNT(*) AS total,
      SUM(CASE WHEN verification_status IN ('verified_quote','quote_verified') THEN 1 ELSE 0 END) AS verified
      FROM evidence WHERE
        (entity_type='notice' AND entity_id=?)
        OR (entity_type='lot' AND entity_id IN (SELECT lot_id FROM notice_lots WHERE notice_id=?))`).get(ref.entityId, ref.entityId)
  } else {
    row = store.db.prepare(`SELECT COUNT(*) AS total,
      SUM(CASE WHEN verification_status IN ('verified_quote','quote_verified') THEN 1 ELSE 0 END) AS verified
      FROM evidence WHERE entity_type='lot' AND entity_id=?`).get(ref.entityId)
  }
  const total = Number(row?.total ?? 0)
  const verified = Number(row?.verified ?? 0)
  return { required: true, total, verified, ok: total > 0 && verified > 0 }
}

function openReviewsForRef(store, ref) {
  if (!['project', 'notice', 'lot'].includes(ref.entityType)) return { open: 0, ok: true }
  let row
  if (ref.entityType === 'project') {
    row = store.db.prepare(`SELECT COUNT(*) AS open FROM review_items WHERE status='open' AND (
      (entity_type='project' AND entity_id=?)
      OR (entity_type='notice' AND entity_id IN (SELECT id FROM notices WHERE project_id=?))
      OR (entity_type='lot' AND entity_id IN (SELECT l.id FROM lots l JOIN procurement_rounds r ON r.id=l.round_id WHERE r.project_id=?)))`).get(ref.entityId, ref.entityId, ref.entityId)
  } else if (ref.entityType === 'notice') {
    row = store.db.prepare(`SELECT COUNT(*) AS open FROM review_items WHERE status='open' AND (
      (entity_type='notice' AND entity_id=?)
      OR (entity_type='lot' AND entity_id IN (SELECT lot_id FROM notice_lots WHERE notice_id=?)))`).get(ref.entityId, ref.entityId)
  } else {
    row = store.db.prepare("SELECT COUNT(*) AS open FROM review_items WHERE status='open' AND entity_type='lot' AND entity_id=?").get(ref.entityId)
  }
  const open = Number(row?.open ?? 0)
  return { open, ok: open === 0 }
}

function assuranceForRef(store, ref) {
  if (!['project', 'notice', 'lot'].includes(ref.entityType)) return { verifiedHuman: 0, agentCapable: 0 }
  let row
  if (ref.entityType === 'project') {
    row = store.db.prepare(`SELECT
      SUM(CASE WHEN d.identity_assurance='verified_human' THEN 1 ELSE 0 END) AS verified_human,
      SUM(CASE WHEN d.identity_assurance='agent_capable_channel' THEN 1 ELSE 0 END) AS agent_capable
      FROM review_decisions d JOIN review_items r ON r.id=d.review_item_id WHERE (
        (r.entity_type='project' AND r.entity_id=?)
        OR (r.entity_type='notice' AND r.entity_id IN (SELECT id FROM notices WHERE project_id=?))
        OR (r.entity_type='lot' AND r.entity_id IN (SELECT l.id FROM lots l JOIN procurement_rounds r2 ON r2.id=l.round_id WHERE r2.project_id=?)))`).get(ref.entityId, ref.entityId, ref.entityId)
  } else if (ref.entityType === 'notice') {
    row = store.db.prepare(`SELECT
      SUM(CASE WHEN d.identity_assurance='verified_human' THEN 1 ELSE 0 END) AS verified_human,
      SUM(CASE WHEN d.identity_assurance='agent_capable_channel' THEN 1 ELSE 0 END) AS agent_capable
      FROM review_decisions d JOIN review_items r ON r.id=d.review_item_id WHERE (
        (r.entity_type='notice' AND r.entity_id=?)
        OR (r.entity_type='lot' AND r.entity_id IN (SELECT lot_id FROM notice_lots WHERE notice_id=?)))`).get(ref.entityId, ref.entityId)
  } else {
    row = store.db.prepare(`SELECT
      SUM(CASE WHEN d.identity_assurance='verified_human' THEN 1 ELSE 0 END) AS verified_human,
      SUM(CASE WHEN d.identity_assurance='agent_capable_channel' THEN 1 ELSE 0 END) AS agent_capable
      FROM review_decisions d JOIN review_items r ON r.id=d.review_item_id WHERE r.entity_type='lot' AND r.entity_id=?`).get(ref.entityId)
  }
  return { verifiedHuman: Number(row?.verified_human ?? 0), agentCapable: Number(row?.agent_capable ?? 0) }
}

export function clientReadyCheck({ store, refs, requireVerifiedHuman = false }) {
  const checks = []
  const blockers = []
  const warnings = []
  const missingKinds = new Set()
  for (const ref of refs) {
    const exists = entityExists(store, ref)
    const evidence = evidenceForRef(store, ref)
    const reviews = openReviewsForRef(store, ref)
    const assurance = assuranceForRef(store, ref)
    if (!exists) {
      blockers.push({ code: 'DELIVERABLE_REF_NOT_FOUND', entityType: ref.entityType, entityId: ref.entityId, message: `${ref.entityType}:${ref.entityId} 不存在` })
    }
    if (evidence.required && !evidence.ok) {
      blockers.push({ code: 'DELIVERABLE_REF_EVIDENCE_MISSING', entityType: ref.entityType, entityId: ref.entityId, message: `${ref.entityType}:${ref.entityId} 缺少可核验原文证据` })
      missingKinds.add(ref.entityType)
    }
    if (!reviews.ok) {
      blockers.push({ code: 'DELIVERABLE_REF_REVIEW_OPEN', entityType: ref.entityType, entityId: ref.entityId, message: `${ref.entityType}:${ref.entityId} 有 ${reviews.open} 条未处理复核` })
    }
    if (requireVerifiedHuman && assurance.verifiedHuman === 0) {
      blockers.push({ code: 'DELIVERABLE_REF_HUMAN_REQUIRED', entityType: ref.entityType, entityId: ref.entityId, message: `${ref.entityType}:${ref.entityId} 缺少 verified_human 人工确认` })
    } else if (assurance.verifiedHuman === 0 && assurance.agentCapable > 0) {
      warnings.push({ code: 'DELIVERABLE_REF_AGENT_CAPABLE_ONLY', entityType: ref.entityType, entityId: ref.entityId, message: `${ref.entityType}:${ref.entityId} 的人工确认来自 agent_capable_channel，不是本地 TTY verified_human` })
    }
    checks.push({
      entityType: ref.entityType,
      entityId: ref.entityId,
      role: ref.role,
      exists,
      evidence,
      reviews,
      assurance,
    })
  }
  return { ready: blockers.length === 0, checks, blockers, warnings, missingKinds: [...missingKinds] }
}

export function saveDeliverable({
  store,
  deliverableId = null,
  title,
  kind = 'brief',
  contentMd,
  refs,
  createdBy,
  expectedVersion = null,
  requireVerifiedHuman = false,
}) {
  if (typeof title !== 'string' || !title.trim()) throw fail('DELIVERABLE_TITLE_REQUIRED', 'title is required')
  if (typeof contentMd !== 'string' || !contentMd.trim()) throw fail('DELIVERABLE_CONTENT_REQUIRED', 'contentMd is required')
  if (typeof createdBy !== 'string' || !createdBy.trim()) throw fail('DELIVERABLE_ACTOR_REQUIRED', 'createdBy is required')
  if (!KINDS.has(kind)) throw fail('DELIVERABLE_KIND_INVALID', `kind must be one of ${[...KINDS].join(', ')}`)
  const normalizedRefs = normalizeDeliverableRefs(refs)
  if (!normalizedRefs.length) throw fail('DELIVERABLE_REFS_REQUIRED', 'at least one referenced project/notice/lot/source/run is required')

  const id = deliverableId ?? makeId('deliverable', createdBy.trim(), title.trim(), nowIso())
  const existing = store.db.prepare('SELECT * FROM deliverables WHERE id=?').get(id)
  if (deliverableId && !existing) throw fail('DELIVERABLE_NOT_FOUND', id)
  const current = existing ? Number(store.db.prepare('SELECT MAX(version) AS version FROM deliverable_versions WHERE deliverable_id=?').get(id)?.version ?? 0) : 0
  if (expectedVersion != null && Number(expectedVersion) !== current) throw fail('DELIVERABLE_VERSION_CONFLICT', `expected ${expectedVersion}, current ${current}`)
  const version = current + 1
  const check = clientReadyCheck({ store, refs: normalizedRefs, requireVerifiedHuman })
  const contentHash = stableHash({ title: title.trim(), kind, contentMd })
  const timestamp = nowIso()
  store.transaction(() => {
    if (existing) {
      store.db.prepare('UPDATE deliverables SET title=?,kind=?,updated_at=? WHERE id=?').run(title.trim(), kind, timestamp, id)
    } else {
      store.db.prepare('INSERT INTO deliverables(id,title,kind,status,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
        .run(id, title.trim(), kind, 'draft', createdBy.trim(), timestamp, timestamp)
    }
    store.db.prepare('INSERT INTO deliverable_versions(deliverable_id,version,content_md,content_hash,client_ready,check_json,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(id, version, contentMd, contentHash, check.ready ? 1 : 0, JSON.stringify({ checks: check.checks, blockers: check.blockers, warnings: check.warnings }), createdBy.trim(), timestamp)
    for (const ref of normalizedRefs) {
      store.db.prepare('INSERT INTO deliverable_refs(deliverable_id,version,entity_type,entity_id,role,evidence_required,created_at) VALUES (?,?,?,?,?,?,?)')
        .run(id, version, ref.entityType, ref.entityId, ref.role, ref.evidenceRequired ? 1 : 0, timestamp)
    }
  })
  return {
    deliverableId: id,
    version,
    contentHash,
    clientReady: check.ready,
    requireVerifiedHuman: Boolean(requireVerifiedHuman),
    checks: check.checks,
    blockers: check.blockers,
    warnings: check.warnings,
  }
}

export function getDeliverable({ store, deliverableId, version = null }) {
  const deliverable = store.db.prepare('SELECT * FROM deliverables WHERE id=?').get(deliverableId)
  if (!deliverable) throw fail('DELIVERABLE_NOT_FOUND', deliverableId)
  const versions = store.db.prepare('SELECT deliverable_id,version,content_hash,client_ready,check_json,created_by,created_at FROM deliverable_versions WHERE deliverable_id=? ORDER BY version DESC').all(deliverableId)
  const target = version == null ? versions[0] : versions.find(row => Number(row.version) === Number(version))
  if (!target) throw fail('DELIVERABLE_VERSION_NOT_FOUND', `${deliverableId} v${version}`)
  const full = store.db.prepare('SELECT * FROM deliverable_versions WHERE deliverable_id=? AND version=?').get(deliverableId, target.version)
  const refs = store.db.prepare('SELECT entity_type,entity_id,role,evidence_required FROM deliverable_refs WHERE deliverable_id=? AND version=? ORDER BY entity_type,entity_id').all(deliverableId, target.version)
  let check = {}
  try { check = JSON.parse(full.check_json ?? '{}') } catch { check = {} }
  return {
    ...deliverable,
    versions: versions.map(row => ({ ...row, clientReady: Boolean(row.client_ready) })),
    selectedVersion: target.version,
    contentMd: full.content_md,
    contentHash: full.content_hash,
    clientReady: Boolean(target.client_ready),
    checks: check.checks ?? [],
    blockers: check.blockers ?? [],
    warnings: check.warnings ?? [],
    refs: refs.map(ref => ({ ...ref })),
  }
}

export function listDeliverables({ store, limit = 20 }) {
  const rows = store.db.prepare(`SELECT d.*,
    (SELECT MAX(version) FROM deliverable_versions v WHERE v.deliverable_id=d.id) AS latest_version,
    (SELECT client_ready FROM deliverable_versions v WHERE v.deliverable_id=d.id ORDER BY version DESC LIMIT 1) AS client_ready,
    (SELECT COUNT(*) FROM deliverable_refs r WHERE r.deliverable_id=d.id AND r.version=(SELECT MAX(version) FROM deliverable_versions v WHERE v.deliverable_id=d.id)) AS ref_count
    FROM deliverables d ORDER BY d.updated_at DESC LIMIT ?`).all(Math.max(1, Math.min(100, Number(limit) || 20)))
  return {
    items: rows.map(row => ({
      deliverableId: row.id,
      title: row.title,
      kind: row.kind,
      status: row.status,
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      latestVersion: row.latest_version ?? 0,
      clientReady: Boolean(row.client_ready),
      refCount: row.ref_count ?? 0,
    })),
  }
}
