import {
  approveCompanionProposal,
  createCompanionProposal,
  decideCompanionReview,
  getCompanionBootstrap,
  rollbackCompanionVersion,
  runCompanionTask,
} from '../core/companion.mjs'
import { errorInfo } from '../core/util.mjs'

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' }

function send(res, status, value) {
  res.writeHead(status, JSON_HEADERS)
  res.end(JSON.stringify(value))
}

async function readJsonBody(req) {
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (Buffer.byteLength(body) > 1024 * 1024) throw Object.assign(new Error('body_too_large'), { statusCode: 413, code: 'BODY_TOO_LARGE' })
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
  if (/CONFLICT|NOT_PENDING|STALE/.test(error.code ?? '')) return 409
  if (/INVALID|REQUIRED|INVALID_ARG/.test(error.code ?? '')) return 400
  return 500
}

export function registerCompanionApi(ctx, { getRuntime, getConfigStoreDir, packageRoot }) {
  const register = (path, method, handler) => ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path,
    handler: async (req, res) => {
      const rejection = ctx.connection.requestRejection({ headers: req.headers })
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
        const value = await handler(body)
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

  register('/api/tender/companion/decisions', 'POST', async body => {
    const { store } = await getRuntime()
    return decideCompanionReview({
      store,
      reviewItemId: required(body.reviewItemId, 'reviewItemId'),
      decision: required(body.decision, 'decision'),
      decidedBy: required(body.decidedBy, 'decidedBy'),
      rationale: required(body.rationale, 'rationale'),
      supersedesId: body.supersedesId ?? null,
    })
  })
}
