import test from 'node:test'
import assert from 'node:assert/strict'
import { registerCompanionApi } from '../src/plugin/companion-api.mjs'

function responseRecorder() {
  return {
    status: null,
    body: null,
    writeHead(status) { this.status = status },
    end(body) { this.body = body ? JSON.parse(body) : null },
  }
}

function harness(rejection = null, sessionController = null) {
  const routes = new Map()
  const ctx = {
    webServer: { register: route => { routes.set(route.path, route); return () => routes.delete(route.path) } },
    connection: { requestRejection: () => rejection },
    effect: factory => factory(),
  }
  const runtime = {
    store: { db: { prepare: () => ({ all: () => [] }) } },
    config: { root: '/tmp/config', configHash: 'hash', sources: new Map(), targetProfiles: { version: 1, modules: [] }, tasks: new Map() },
    dataDir: '/tmp/data',
  }
  registerCompanionApi(ctx, { getRuntime: async () => runtime, getConfigStoreDir: () => '/tmp/config-store', getSessionController: () => sessionController, packageRoot: '/tmp/package' })
  return routes
}

test('companion HTTP routes reject unauthenticated requests before dispatch', async () => {
  const routes = harness(401)
  const route = routes.get('/api/tender/companion/bootstrap')
  const res = responseRecorder()
  await route.handler({ method: 'GET', headers: {} }, res)
  assert.equal(res.status, 401)
  assert.equal(res.body.ok, false)
})

test('source management routes exist and require authentication', async () => {
  const routes = harness(401)
  for (const path of ['/api/tender/companion/sources', '/api/tender/companion/sources/save', '/api/tender/companion/sources/archive', '/api/tender/companion/sources/convert-candidate', '/api/tender/companion/sources/rollback', '/api/tender/companion/sources/import-snapshot', '/api/tender/companion/config-import/preview', '/api/tender/companion/config-import/apply', '/api/tender/companion/imports/excel/preview', '/api/tender/companion/imports/excel/confirm', '/api/tender/companion/profiles', '/api/tender/companion/profiles/save', '/api/tender/companion/profiles/dictionaries', '/api/tender/companion/profiles/rollback', '/api/tender/companion/profiles/rematch', '/api/tender/companion/projects', '/api/tender/companion/projects/detail', '/api/tender/companion/projects/merge', '/api/tender/companion/projects/split', '/api/tender/companion/projects/tracking', '/api/tender/companion/projects/export', '/api/tender/companion/agent-search/config', '/api/tender/companion/agent-search/config/save', '/api/tender/companion/agent-search/runs', '/api/tender/companion/agent-search/status', '/api/tender/companion/agent-search/run', '/api/tender/companion/decisions', '/api/tender/companion/coverage', '/api/tender/companion/deliverables', '/api/tender/companion/deliverables/detail', '/api/tender/companion/deliverables/save']) {
    const route = routes.get(path)
    assert.ok(route, path)
    const res = responseRecorder()
    await route.handler({ method: path.endsWith('/sources') ? 'GET' : 'POST', headers: {} }, res)
    assert.equal(res.status, 401)
  }
})

test('authenticated bootstrap route returns the companion service payload', async () => {
  const routes = harness(null)
  const route = routes.get('/api/tender/companion/bootstrap')
  const res = responseRecorder()
  await route.handler({ method: 'GET', headers: {} }, res)
  assert.equal(res.status, 200)
  assert.equal(res.body.ok, true)
  assert.equal(res.body.value.configStoreInitialized, false)
})

test('write routes require the JSON content type and tender request header', async () => {
  const routes = harness(null)
  const route = routes.get('/api/tender/companion/proposals')
  const res = responseRecorder()
  const req = { method: 'POST', headers: {}, async *[Symbol.asyncIterator]() { yield '{}' } }
  await route.handler(req, res)
  assert.equal(res.status, 400)
  assert.equal(res.body.error.code, 'json_and_tender_header_required')
})
