import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parse } from 'yaml'
import {
  applyHumanConfigDocuments,
  getCurrentConfigVersion,
  initializeConfigStore,
  listConfigVersions,
  rollbackConfigVersion,
} from './config-proposals.mjs'

const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })

function redactSensitive(value) {
  if (Array.isArray(value)) return value.map(redactSensitive)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, /api.?key|access.?key|private.?key|token|secret|password|authorization|authentication|credential|cookie/i.test(key) ? '[redacted]' : redactSensitive(item)]))
  return value
}

async function initialize({ sourceConfigDir, storeDir, actor }) {
  try {
    return await getCurrentConfigVersion(storeDir)
  } catch (error) {
    if (error.code !== 'CONFIG_STORE_NOT_INITIALIZED') throw error
    return initializeConfigStore({ sourceConfigDir, storeDir, createdBy: actor })
  }
}

const SOURCE_FIELDS = new Set(['id', 'name', 'type', 'role', 'adapter', 'baseUrl', 'searchUrl', 'listUrl', 'allowedHosts', 'originalPublisher', 'authority', 'enabled', 'status', 'accessReview', 'request', 'historicalReferenceCount', 'exampleNoticeUrls', 'note', 'allowInsecureHttp'])
const ACCESS_REVIEW_FIELDS = new Set(['status', 'reviewedAt', 'reviewedBy', 'robots', 'note'])
const REQUEST_FIELDS = new Set(['intervalMs', 'timeoutMs', 'maxBytes', 'maxPages', 'maxDetails'])

function assertNoCredentials(value, path = 'source') {
  if (!value || typeof value !== 'object') return
  for (const [key, item] of Object.entries(value)) {
    if (/api.?key|access.?key|private.?key|token|secret|password|authorization|authentication|credential|cookie/i.test(key)) throw fail('SOURCE_CREDENTIALS_FORBIDDEN', `${path}.${key} must not be stored in source configuration`)
    assertNoCredentials(item, `${path}.${key}`)
  }
}

function assertAllowedFields(value, allowed, path) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) throw fail('SOURCE_FIELD_NOT_ALLOWED', `${path}.${key} is not an editable source field`)
  }
}

function assertSource(source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw fail('SOURCE_OBJECT_REQUIRED', 'source must be an object')
  assertNoCredentials(source)
  assertAllowedFields(source, SOURCE_FIELDS, 'source')
  if (source.accessReview !== undefined) {
    if (!source.accessReview || typeof source.accessReview !== 'object' || Array.isArray(source.accessReview)) throw fail('SOURCE_ACCESS_REVIEW_INVALID', 'accessReview must be an object')
    assertAllowedFields(source.accessReview, ACCESS_REVIEW_FIELDS, 'source.accessReview')
  }
  if (source.request !== undefined) {
    if (!source.request || typeof source.request !== 'object' || Array.isArray(source.request)) throw fail('SOURCE_REQUEST_INVALID', 'request must be an object')
    assertAllowedFields(source.request, REQUEST_FIELDS, 'source.request')
  }
  for (const key of ['id', 'name', 'adapter', 'baseUrl']) {
    if (typeof source[key] !== 'string' || !source[key].trim()) throw fail('SOURCE_FIELD_REQUIRED', `${key} is required`)
  }
  if (source.allowInsecureHttp !== undefined && typeof source.allowInsecureHttp !== 'boolean') throw fail('SOURCE_INSECURE_FLAG_INVALID', 'allowInsecureHttp must be a boolean')
  if (source.enabled === true && source.accessReview?.status !== 'approved_for_conservative_public_poc') {
    throw fail('SOURCE_ACCESS_NOT_APPROVED', 'enabling a source requires completed human access review')
  }
  if (source.enabled === true && (typeof source.accessReview?.reviewedBy !== 'string' || !source.accessReview.reviewedBy.trim())) {
    throw fail('SOURCE_ACCESS_REVIEW_INCOMPLETE', 'enabling a source requires a named reviewer')
  }
  if (source.enabled === true && !['allowed', 'not_found'].includes(source.accessReview?.robots)) {
    throw fail('SOURCE_ACCESS_REVIEW_INCOMPLETE', 'enabling a source requires a completed robots check')
  }
  if (source.enabled === true && (!Array.isArray(source.allowedHosts) || !source.allowedHosts.length)) {
    throw fail('SOURCE_HOSTS_REQUIRED', 'enabled sources require at least one allowed host')
  }
  if (source.role !== 'original_publisher' && source.role !== 'aggregator' && source.role !== 'authorized_api') {
    throw fail('SOURCE_ROLE_REQUIRED', 'role must be original_publisher, aggregator or authorized_api')
  }
  if (source.adapter === 'authorized_api_only' && source.enabled === true) {
    throw fail('SOURCE_API_ENABLEMENT_NOT_IMPLEMENTED', 'authorized API sources cannot be enabled in this version')
  }
}

async function documentsAt(current) {
  const names = ['sources.yaml', 'target-profiles.yaml', 'output-profiles.yaml', 'tasks.yaml', 'rule-pack.yaml']
  const documents = {}
  for (const name of names) documents[name] = parse(await readFile(join(current.configDir, name), 'utf8'))
  return documents
}

async function listManagedSources({ storeDir, sourceConfigDir }) {
  const current = sourceConfigDir ? await initialize({ sourceConfigDir, storeDir, actor: 'system_initial_import' }) : await getCurrentConfigVersion(storeDir)
  const documents = await documentsAt(current)
  const versions = (await listConfigVersions(storeDir)).filter(version => version.status === 'applied')
  return {
    currentVersionId: current.versionId,
    sources: documents['sources.yaml'].sources.map(redactSensitive),
    versions: versions.map(version => ({
      versionId: version.targetVersionId,
      kind: version.kind,
      status: version.status,
      summary: version.summary,
      actor: version.createdBy,
      createdAt: version.createdAt,
    })),
  }
}

async function saveManagedSource({ sourceConfigDir, storeDir, source, actor, expectedCurrentVersionId }) {
  assertSource(source)
  const current = await initialize({ sourceConfigDir, storeDir, actor })
  if (current.versionId !== expectedCurrentVersionId) throw fail('CONFIG_REVISION_CONFLICT', `expected ${expectedCurrentVersionId}, current is ${current.versionId}`)
  const documents = await documentsAt(current)
  const sources = documents['sources.yaml'].sources
  const index = sources.findIndex(item => item.id === source.id)
  if (index < 0) sources.push(source)
  else sources[index] = { ...sources[index], ...source }
  const version = await applyHumanConfigDocuments({
    storeDir, documents: { 'sources.yaml': documents['sources.yaml'] }, actor,
    summary: `人工保存来源：${source.name}（${source.id}）`, expectedCurrentVersionId, kind: 'human_source_edit',
  })
  return { version, sources: (await documentsAt({ configDir: version.configDir }))['sources.yaml'].sources.map(redactSensitive) }
}

async function archiveManagedSource({ sourceConfigDir, storeDir, sourceId, actor, expectedCurrentVersionId }) {
  const current = await getCurrentConfigVersion(storeDir)
  const documents = await documentsAt(current)
  const source = documents['sources.yaml'].sources.find(item => item.id === sourceId)
  if (!source) throw fail('SOURCE_NOT_FOUND', sourceId)
  return saveManagedSource({ sourceConfigDir, storeDir, source: {
    ...source,
    role: source.role ?? (source.adapter === 'authorized_api_only' ? 'authorized_api' : source.originalPublisher === false ? 'aggregator' : 'original_publisher'),
    enabled: false,
    status: 'archived',
  }, actor, expectedCurrentVersionId })
}

async function convertSourceCandidate({ store, sourceConfigDir, storeDir, candidateId, actor, expectedCurrentVersionId }) {
  const candidate = store.get('source_candidates', 'id', candidateId)
  if (!candidate) throw fail('SOURCE_CANDIDATE_NOT_FOUND', candidateId)
  const existingQuality = JSON.parse(candidate.quality_json)
  if (candidate.status === 'converted' && existingQuality.convertedSourceId) {
    const listed = await listManagedSources({ storeDir, sourceConfigDir })
    const existing = listed.sources.find(item => item.id === existingQuality.convertedSourceId)
    if (existing) return { ...listed, sourceId: existing.id, version: null }
  }
  if (candidate.status !== 'converted' && !['candidate', 'ignored'].includes(candidate.status)) throw fail('SOURCE_CANDIDATE_ALREADY_CONVERTED', candidate.status)
  const evidence = JSON.parse(candidate.discovery_evidence_json)
  const url = new URL(candidate.url)
  const digest = createHash('sha256').update(candidate.url).digest('hex').slice(0, 10)
  const source = {
    id: `source-${digest}`,
    name: candidate.name,
    type: 'tender_aggregation',
    role: evidence.role === 'original_publisher' ? 'original_publisher' : 'aggregator',
    adapter: 'static-html',
    baseUrl: url.origin,
    listUrl: candidate.url,
    allowedHosts: [url.hostname],
    originalPublisher: evidence.role !== 'original_publisher' ? false : true,
    enabled: false,
    status: 'candidate_draft',
    accessReview: { status: 'pending_review', robots: evidence.robots ?? 'not_checked', reviewedBy: null, note: '由候选来源转换；启用前必须完成人工访问审核。' },
    request: { intervalMs: 2000, timeoutMs: 30000, maxBytes: 3000000 },
    exampleNoticeUrls: evidence.sampleUrl ? [evidence.sampleUrl] : [],
    note: `由候选来源 ${candidateId} 转换`,
  }
  const listed = await listManagedSources({ storeDir, sourceConfigDir })
  const existing = listed.sources.find(item => item.id === source.id)
  const result = existing ? { ...listed, sourceId: source.id, version: null } : await saveManagedSource({ sourceConfigDir, storeDir, source, actor, expectedCurrentVersionId })
  try {
    store.db.prepare('UPDATE source_candidates SET status=?,quality_json=?,updated_at=? WHERE id=?')
      .run('converted', JSON.stringify({ convertedSourceId: source.id, convertedBy: actor }), new Date().toISOString(), candidateId)
  } catch (error) {
    if (result.version) {
      await rollbackConfigVersion({ storeDir, versionId: result.version.baseVersionId, requestedBy: actor, rationale: '候选来源转换失败，恢复原配置', expectedCurrentVersionId: result.version.targetVersionId }).catch(() => {})
    }
    throw error
  }
  return { ...result, sourceId: source.id }
}

export {
  listManagedSources,
  saveManagedSource,
  archiveManagedSource,
  convertSourceCandidate,
  rollbackConfigVersion,
}
