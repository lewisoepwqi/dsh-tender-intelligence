import {
  approveCompanionProposal,
  createCompanionProposal,
  decideCompanionReview,
  getCompanionBootstrap,
  rollbackCompanionVersion,
  runCompanionTask,
} from '../core/companion.mjs'
import { errorInfo } from '../core/util.mjs'
import {
  archiveManagedSource,
  convertSourceCandidate,
  listManagedSources,
  rollbackConfigVersion,
  saveManagedSource,
} from '../core/source-admin.mjs'
import {
  listManagedProfiles,
  rematchProfiles,
  rollbackConfigVersion as rollbackProfileVersion,
  saveManagedProfile,
  saveProfileDictionary,
} from '../core/profile-admin.mjs'
import { getProjectDetail, listProjects } from '../core/project-query.mjs'
import { mergeProjects, setProjectTracking, splitProject } from '../core/lifecycle.mjs'
import { exportProjects } from '../core/project-export.mjs'
import { getAgentSearchConfig, saveAgentSearchConfig } from '../core/agent-search-config.mjs'
import { finishAgentSearch, getAgentSearchStatus, startAgentSearch } from '../core/search-loop.mjs'
import { importVerifiedSnapshot } from '../core/snapshot-import.mjs'
import { applyConfigImport, confirmExcelImport, previewConfigImport, previewExcelImport } from '../core/config-import.mjs'
import { getDeliverable, listDeliverables, saveDeliverable } from '../core/deliverables.mjs'
import { buildCoverageReport } from '../core/coverage.mjs'
import { newId } from '../core/util.mjs'

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' }

function send(res, status, value) {
  res.writeHead(status, JSON_HEADERS)
  res.end(JSON.stringify(value))
}

async function readJsonBody(req) {
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (Buffer.byteLength(body) > 8 * 1024 * 1024) throw Object.assign(new Error('body_too_large'), { statusCode: 413, code: 'BODY_TOO_LARGE' })
  }
  try {
    return JSON.parse(body || '{}')
  } catch {
    throw Object.assign(new Error('invalid_json'), { statusCode: 400, code: 'INVALID_JSON' })
  }
}

function required(value, name) {
  if (typeof value !== 'string' || !value.trim()) throw Object.assign(new Error(`${name}_required`), { statusCode: 400, code: `${name}_required` })
  return value.trim()
}

function errorStatus(error) {
  if (error.statusCode) return error.statusCode
  if (/NOT_FOUND|UNREADABLE/.test(error.code ?? '')) return 404
  if (/TOO_LARGE/.test(error.code ?? '')) return 413
  if (/NOT_ENABLED|PROTOCOL_NOT_ALLOWED|HOST_NOT_ALLOWED|URL_CREDENTIALS/.test(error.code ?? '')) return 400
  if (/CONFLICT|NOT_PENDING|STALE|VERSION_NOT_APPLIED|LOCKED|BUSY|DUPLICATE/.test(error.code ?? '')) return 409
  if (/INVALID|REQUIRED|INVALID_ARG|NOT_ALLOWED/.test(error.code ?? '')) return 400
  if (/FORBIDDEN/.test(error.code ?? '')) return 403
  return 500
}

export function registerCompanionApi(ctx, { getRuntime, getConfigStoreDir, getSessionController, packageRoot }) {
  const register = (path, method, handler) => ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path,
    handler: async (req, res) => {
      let admission = null
      try { admission = typeof ctx.connection.admit === 'function' ? ctx.connection.admit({ headers: req.headers }) : null } catch { admission = null }
      const rejection = admission?.rejection ?? ctx.connection.requestRejection({ headers: req.headers })
      if (rejection) {
        send(res, rejection, { ok: false, error: { code: rejection === 401 ? 'unauthorized' : 'forbidden', message: 'Authentication or request trust check failed.' } })
        return
      }
      if (req.method !== method) {
        send(res, 405, { ok: false, error: { code: 'method_not_allowed', message: `Use ${method}.` } })
        return
      }
      try {
        const body = method === 'POST' ? await readJsonBody(req) : {}
        if (method === 'POST' && (req.headers['content-type'] !== 'application/json' || req.headers['x-dsh-tender-request'] !== '1')) {
          throw Object.assign(new Error('json_and_tender_header_required'), { statusCode: 400, code: 'json_and_tender_header_required' })
        }
        const context = { principal: admission?.peer?.principal ?? null }
        const value = await handler(body, req, context)
        send(res, 200, { ok: true, value })
      } catch (error) {
        send(res, errorStatus(error), { ok: false, error: errorInfo(error) })
      }
    },
  }), `tender-companion:${path}`)

  register('/api/tender/companion/bootstrap', 'GET', async () => {
    const { store, config } = await getRuntime()
    return getCompanionBootstrap({ store, config, configStoreDir: getConfigStoreDir() })
  })

  register('/api/tender/companion/agent-search/config', 'GET', async () => {
    const { config } = await getRuntime()
    return getAgentSearchConfig({ sourceConfigDir: config.root, storeDir: getConfigStoreDir() })
  })

  register('/api/tender/companion/agent-search/config/save', 'POST', async body => {
    const { config } = await getRuntime()
    return saveAgentSearchConfig({ sourceConfigDir: config.root, storeDir: getConfigStoreDir(), actor: required(body.actor, 'actor'), expectedCurrentVersionId: required(body.expectedCurrentVersionId, 'expectedCurrentVersionId'), budget: body.budget })
  })

  register('/api/tender/companion/agent-search/runs', 'GET', async () => {
    const { store } = await getRuntime()
    return { items: store.db.prepare('SELECT * FROM agent_search_runs ORDER BY created_at DESC LIMIT 20').all().map(row => ({ searchId: row.search_id, runId: row.collection_run_id, status: row.status, requestKey: row.request_key ?? null, sessionId: row.session_id ?? null, receipt: row.receipt_json ? JSON.parse(row.receipt_json) : null, budget: JSON.parse(row.budget_json), spent: JSON.parse(row.spent_json), trace: JSON.parse(row.trace_json), createdAt: row.created_at })) }
  })

  register('/api/tender/companion/agent-search/status', 'GET', async (_body, req) => {
    const { store } = await getRuntime()
    const url = new URL(req.url ?? '/', 'http://localhost')
    return getAgentSearchStatus({ store, searchId: required(url.searchParams.get('searchId'), 'searchId') })
  })

  register('/api/tender/companion/coverage', 'GET', async (_body, req) => {
    const { store, config } = await getRuntime()
    const url = new URL(req.url ?? '/', 'http://localhost')
    return buildCoverageReport({ store, config, runId: url.searchParams.get('runId') || null })
  })

  register('/api/tender/companion/deliverables', 'GET', async (_body, req) => {
    const { store } = await getRuntime()
    const url = new URL(req.url ?? '/', 'http://localhost')
    return listDeliverables({ store, limit: Number(url.searchParams.get('limit')) || 20 })
  })

  register('/api/tender/companion/deliverables/detail', 'GET', async (_body, req) => {
    const { store } = await getRuntime()
    const url = new URL(req.url ?? '/', 'http://localhost')
    return getDeliverable({
      store,
      deliverableId: required(url.searchParams.get('id'), 'id'),
      version: url.searchParams.get('version') ? Number(url.searchParams.get('version')) : null,
    })
  })

  register('/api/tender/companion/deliverables/save', 'POST', async body => {
    const { store } = await getRuntime()
    return saveDeliverable({
      store,
      deliverableId: body.deliverableId ?? null,
      title: required(body.title, 'title'),
      kind: body.kind ?? 'brief',
      contentMd: required(body.contentMd, 'contentMd'),
      refs: Array.isArray(body.refs) ? body.refs : [],
      createdBy: required(body.createdBy, 'createdBy'),
      expectedVersion: body.expectedVersion ?? null,
      requireVerifiedHuman: body.requireVerifiedHuman === true,
    })
  })

  register('/api/tender/companion/agent-search/run', 'POST', async body => {
    if (!getSessionController) throw Object.assign(new Error('session_unavailable'), { statusCode: 503, code: 'SESSION_UNAVAILABLE' })
    const { store, config } = await getRuntime()
    const plan = startAgentSearch({
      store,
      config,
      actor: required(body.actor, 'actor'),
      profileIds: Array.isArray(body.profileIds) ? body.profileIds : [],
      projectId: body.projectId ?? null,
      sourceIds: Array.isArray(body.sourceIds) ? body.sourceIds : [],
      mode: body.mode ?? 'discovery',
      budget: body.budget ?? {},
      requestKey: body.requestKey ?? null,
    })
    if (plan.idempotent && (plan.sessionId || plan.status !== 'running')) {
      return { ...plan, status: plan.status ?? 'completed' }
    }
    const controller = getSessionController()
    let session
    try {
      session = await controller.create({ cwd: packageRoot, agentPreset: 'tender-lead' })
      const prompt = `继续已有的招投标 Agent 检索运行 searchId=${plan.searchId}。先调用 tender_search_status 读取预算和 trace，再按 tender-intelligence skill 执行。本次模式=${plan.mode}，项目=${plan.projectId ?? '无'}，允许来源=${plan.sources.map(source => source.id).join(',')}，计划查询=${JSON.stringify(plan.queries)}。${plan.mode === 'project' ? '只围绕该项目补充后续阶段和原始信息，不做无关项目发现。' : '优先检索跟踪中的项目后续公告，再发现新项目。'}每个查询调用一次 tender_run_query，并写明改写原因；两轮无增益或预算耗尽即停止。只有 tender_run_query 返回 SUBAGENTS_UNAVAILABLE 时，才改用 tender_search_source、tender_fetch_page 和 tender_submit_extraction。最后调用 tender_search_finish。不要创建定时任务或外部通知。`
      await controller.prompt({ requestId: newId('web-search'), sessionId: session.sessionId, mode: 'queue', content: [{ type: 'text', text: prompt }] }, new AbortController().signal)
      store.db.prepare('UPDATE agent_search_runs SET session_id=?,updated_at=? WHERE search_id=?').run(session.sessionId, new Date().toISOString(), plan.searchId)
    } catch (error) {
      finishAgentSearch({ store, searchId: plan.searchId, status: 'failed', reason: error.message })
      throw error
    }
    return { ...plan, sessionId: session.sessionId, status: 'queued', idempotent: plan.idempotent === true }
  })

  register('/api/tender/companion/projects', 'GET', async (_body, req) => {
    const { store } = await getRuntime()
    const url = new URL(req.url ?? '/', 'http://localhost')
    let filters
    try { filters = JSON.parse(url.searchParams.get('filters') ?? '{}') } catch { throw Object.assign(new Error('invalid_filters'), { statusCode: 400, code: 'INVALID_FILTERS' }) }
    if (!filters || typeof filters !== 'object' || Array.isArray(filters)) throw Object.assign(new Error('invalid_filters'), { statusCode: 400, code: 'INVALID_FILTERS' })
    return listProjects({ store, filters, page: filters.page ?? 1, pageSize: filters.pageSize ?? 20, sort: filters.sort ?? 'latest' })
  })
  register('/api/tender/companion/projects/detail', 'GET', async (_body, req) => {
    const { store } = await getRuntime()
    const url = new URL(req.url ?? '/', 'http://localhost')
    return getProjectDetail({ store, projectId: required(url.searchParams.get('id'), 'id') })
  })

  register('/api/tender/companion/projects/merge', 'POST', async body => {
    const { store } = await getRuntime()
    return mergeProjects({ store, sourceProjectId: required(body.sourceProjectId, 'sourceProjectId'), targetProjectId: required(body.targetProjectId, 'targetProjectId'), actor: required(body.actor, 'actor'), rationale: required(body.rationale, 'rationale') })
  })

  register('/api/tender/companion/projects/split', 'POST', async body => {
    const { store } = await getRuntime()
    return splitProject({ store, projectId: required(body.projectId, 'projectId'), actor: required(body.actor, 'actor'), rationale: required(body.rationale, 'rationale') })
  })

  register('/api/tender/companion/projects/tracking', 'POST', async body => {
    const { store } = await getRuntime()
    return setProjectTracking({ store, projectId: required(body.projectId, 'projectId'), status: required(body.status, 'status'), actor: required(body.actor, 'actor') })
  })

  register('/api/tender/companion/projects/export', 'POST', async body => {
    const { store, config, dataDir } = await getRuntime()
    return exportProjects({ store, config, filters: body.filters ?? {}, format: required(body.format, 'format'), actor: required(body.actor, 'actor'), owner: body.owner, outputDir: `${dataDir}/project-exports` })
  })

  register('/api/tender/companion/profiles', 'GET', async () => {
    const { config } = await getRuntime()
    return listManagedProfiles({ storeDir: getConfigStoreDir(), sourceConfigDir: config.root })
  })

  register('/api/tender/companion/profiles/save', 'POST', async body => {
    const { config } = await getRuntime()
    return saveManagedProfile({
      sourceConfigDir: config.root,
      storeDir: getConfigStoreDir(),
      profile: body.profile,
      create: body.create === true,
      actor: required(body.actor, 'actor'),
      expectedCurrentVersionId: required(body.expectedCurrentVersionId, 'expectedCurrentVersionId'),
    })
  })

  register('/api/tender/companion/profiles/dictionaries', 'POST', async body => {
    const { config } = await getRuntime()
    return saveProfileDictionary({
      sourceConfigDir: config.root,
      storeDir: getConfigStoreDir(),
      dictionary: required(body.dictionary, 'dictionary'),
      entries: body.entries,
      actor: required(body.actor, 'actor'),
      expectedCurrentVersionId: required(body.expectedCurrentVersionId, 'expectedCurrentVersionId'),
    })
  })

  register('/api/tender/companion/profiles/rollback', 'POST', async body => {
    return rollbackProfileVersion({
      storeDir: getConfigStoreDir(),
      versionId: required(body.versionId, 'versionId'),
      requestedBy: required(body.requestedBy, 'requestedBy'),
      rationale: required(body.rationale, 'rationale'),
      expectedCurrentVersionId: required(body.expectedCurrentVersionId, 'expectedCurrentVersionId'),
    })
  })

  register('/api/tender/companion/profiles/rematch', 'POST', async body => {
    const { store, config } = await getRuntime()
    return rematchProfiles({
      store,
      sourceConfigDir: config.root,
      storeDir: getConfigStoreDir(),
      actor: required(body.actor, 'actor'),
      expectedCurrentVersionId: required(body.expectedCurrentVersionId, 'expectedCurrentVersionId'),
    })
  })

  register('/api/tender/companion/sources', 'GET', async () => {
    const { store, config } = await getRuntime()
    return {
      ...await listManagedSources({ storeDir: getConfigStoreDir(), sourceConfigDir: config.root }),
      candidates: store.db.prepare(`SELECT id,name,url,discovery_evidence_json,quality_json,status,created_at FROM source_candidates ORDER BY created_at DESC LIMIT 100`).all().map(candidate => ({
        ...candidate,
        discoveryEvidence: JSON.parse(candidate.discovery_evidence_json),
        convertedSourceId: JSON.parse(candidate.quality_json).convertedSourceId ?? null,
      })),
    }
  })

  register('/api/tender/companion/sources/save', 'POST', async body => {
    const { config } = await getRuntime()
    return saveManagedSource({
      sourceConfigDir: config.root,
      storeDir: getConfigStoreDir(),
      source: body.source,
      actor: required(body.actor, 'actor'),
      expectedCurrentVersionId: required(body.expectedCurrentVersionId, 'expectedCurrentVersionId'),
    })
  })

  register('/api/tender/companion/sources/archive', 'POST', async body => {
    const { config } = await getRuntime()
    return archiveManagedSource({
      sourceConfigDir: config.root,
      storeDir: getConfigStoreDir(),
      sourceId: required(body.sourceId, 'sourceId'),
      actor: required(body.actor, 'actor'),
      expectedCurrentVersionId: required(body.expectedCurrentVersionId, 'expectedCurrentVersionId'),
    })
  })

  register('/api/tender/companion/sources/convert-candidate', 'POST', async body => {
    const { store, config } = await getRuntime()
    return convertSourceCandidate({
      store,
      sourceConfigDir: config.root,
      storeDir: getConfigStoreDir(),
      candidateId: required(body.candidateId, 'candidateId'),
      actor: required(body.actor, 'actor'),
      expectedCurrentVersionId: required(body.expectedCurrentVersionId, 'expectedCurrentVersionId'),
    })
  })

  register('/api/tender/companion/config-import/preview', 'POST', async body => {
    const { config } = await getRuntime()
    return previewConfigImport({ configDir: config.root, kind: required(body.kind, 'kind'), document: typeof body.document === 'string' ? body.document : '' })
  })

  register('/api/tender/companion/config-import/apply', 'POST', async body => {
    const { config } = await getRuntime()
    return applyConfigImport({ storeDir: getConfigStoreDir(), configDir: config.root, kind: required(body.kind, 'kind'), document: typeof body.document === 'string' ? body.document : '', actor: required(body.actor, 'actor'), expectedCurrentVersionId: required(body.expectedCurrentVersionId, 'expectedCurrentVersionId') })
  })

  register('/api/tender/companion/imports/excel/preview', 'POST', async body => {
    const { dataDir } = await getRuntime()
    return previewExcelImport({ dataDir, packageRoot, fileName: required(body.fileName, 'fileName'), base64: typeof body.base64 === 'string' ? body.base64 : '' })
  })

  register('/api/tender/companion/imports/excel/confirm', 'POST', async body => {
    const { store, config, dataDir } = await getRuntime()
    return confirmExcelImport({ store, config, dataDir, previewId: required(body.previewId, 'previewId'), actor: required(body.actor, 'actor') })
  })

  register('/api/tender/companion/sources/import-snapshot', 'POST', async body => {
    const { store, config, dataDir } = await getRuntime()
    return importVerifiedSnapshot({
      store, config, dataDir,
      sourceId: required(body.sourceId, 'sourceId'),
      url: required(body.url, 'url'),
      html: typeof body.html === 'string' ? body.html : '',
      finalUrl: body.finalUrl,
      retrievedAt: body.retrievedAt,
      contentType: body.contentType,
      httpStatus: body.httpStatus,
      actor: required(body.actor, 'actor'),
      mode: 'human_upload',
    })
  })

  register('/api/tender/companion/sources/rollback', 'POST', async body => {
    return rollbackConfigVersion({
      storeDir: getConfigStoreDir(),
      versionId: required(body.versionId, 'versionId'),
      requestedBy: required(body.requestedBy, 'requestedBy'),
      rationale: required(body.rationale, 'rationale'),
      expectedCurrentVersionId: required(body.expectedCurrentVersionId, 'expectedCurrentVersionId'),
    })
  })

  register('/api/tender/companion/proposals', 'POST', async body => {
    const { store, config } = await getRuntime()
    return createCompanionProposal({
      store,
      config,
      configStoreDir: getConfigStoreDir(),
      description: required(body.description, 'description'),
      keywords: Array.isArray(body.keywords) ? body.keywords : [],
      excludeTerms: Array.isArray(body.excludeTerms) ? body.excludeTerms : [],
      actor: required(body.actor, 'actor'),
    })
  })

  register('/api/tender/companion/proposals/approve', 'POST', async body => {
    return approveCompanionProposal({
      configStoreDir: getConfigStoreDir(),
      proposalId: required(body.proposalId, 'proposalId'),
      approvedBy: required(body.approvedBy, 'approvedBy'),
      expectedCurrentVersionId: required(body.expectedCurrentVersionId, 'expectedCurrentVersionId'),
    })
  })

  register('/api/tender/companion/rollback', 'POST', async body => {
    return rollbackCompanionVersion({
      configStoreDir: getConfigStoreDir(),
      versionId: required(body.versionId, 'versionId'),
      requestedBy: required(body.requestedBy, 'requestedBy'),
      rationale: required(body.rationale, 'rationale'),
    })
  })

  register('/api/tender/companion/run', 'POST', async body => {
    const { store, config, dataDir } = await getRuntime()
    return runCompanionTask({
      store,
      config,
      configStoreDir: getConfigStoreDir(),
      packageRoot,
      taskId: required(body.taskId, 'taskId'),
      sourceIds: Array.isArray(body.sourceIds) ? body.sourceIds : [],
      online: body.online === true,
      outputDir: `${dataDir}/companion-exports`,
    })
  })

  register('/api/tender/companion/decisions', 'POST', async (body, _req, context) => {
    const { store } = await getRuntime()
    const principal = context?.principal?.kind ?? null
    return decideCompanionReview({
      store,
      reviewItemId: required(body.reviewItemId, 'reviewItemId'),
      decision: required(body.decision, 'decision'),
      decidedBy: required(body.decidedBy, 'decidedBy'),
      rationale: required(body.rationale, 'rationale'),
      supersedesId: body.supersedesId ?? null,
      channel: 'web_ui',
      identityAssurance: 'agent_capable_channel',
      authMethod: principal ? 'session_principal' : 'unverified_http',
      sessionPrincipal: principal,
    })
  })
}
