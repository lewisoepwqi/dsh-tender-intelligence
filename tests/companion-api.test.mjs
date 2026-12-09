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

function harness(rejection = null) {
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
  registerCompanionApi(ctx, { getRuntime: async () => runtime, getConfigStoreDir: () => '/tmp/config-store', packageRoot: '/tmp/package' })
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
