import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../../src/core/config.mjs'
import { openStore } from '../../src/core/store.mjs'
import { runOnlineDiscovery } from '../../src/core/online.mjs'
import { buildCcgpSearchUrl } from '../../src/core/sources.mjs'

const root = new URL('../../', import.meta.url).pathname

async function fixtureServer({ robots = 'User-agent: *\nAllow: /\n' } = {}) {
  const [list, notice] = await Promise.all([
    readFile(join(root, 'fixtures/public/csg-list.html'), 'utf8'),
    readFile(join(root, 'fixtures/public/csg-notice-example.html'), 'utf8'),
  ])
  const requests = []
  const server = createServer((req, res) => {
    requests.push(req.url)
    if (req.url === '/robots.txt') {
      res.writeHead(200, { 'content-type': 'text/plain' })
      res.end(robots)
    } else if (req.url === '/zbgg/index.jhtml') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(list)
    } else if (/^\/zbgg\/\d+\.jhtml$/.test(req.url)) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(notice)
    } else {
      res.writeHead(404)
      res.end('not found')
    }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${server.address().port}`
  return { server, origin, requests }
}

function onlineConfig(source) {
  return {
    configHash: 'test-config',
    sources: new Map([['csg', source]]),
    targetProfiles: {
      version: 'test-profile',
      profiles: [{ id: 'test-profile', enabled: true }],
      modules: [{ id: 'research', profileId: 'test-profile', keywords: ['数据核查'] }],
    },
  }
}

function source(origin) {
  return {
    id: 'csg', name: 'Controlled CSG fixture', adapter: 'csg', enabled: true,
    baseUrl: origin, listUrl: `${origin}/zbgg/index.jhtml`, allowedHosts: ['127.0.0.1'], allowInsecureHttp: true,
    accessReview: { status: 'approved_for_conservative_public_poc' },
    request: { intervalMs: 0, timeoutMs: 5000, maxBytes: 3000000 },
  }
}

test('online discovery respects robots, stores list and detail, and is idempotent', async () => {
  const fixture = await fixtureServer()
  const dir = await mkdtemp(join(tmpdir(), 'ti-online-'))
  const store = openStore(join(dir, 'db.sqlite'), join(dir, 'snapshots'))
  try {
    const config = onlineConfig(source(fixture.origin))
    const task = { id: 'controlled-online', enabled: true, sources: ['csg'], keywords: ['数据核查'], maxPagesPerSource: 1, maxDetailsPerSource: 1, lookbackHours: 100000, maxDurationSeconds: 30 }
    const first = await runOnlineDiscovery({ store, config, task, now: new Date('2026-12-09T02:00:00Z') })
    const second = await runOnlineDiscovery({ store, config, task, now: new Date('2026-12-09T03:00:00Z') })
    assert.equal(first.summary.status, 'completed', JSON.stringify(first.errors))
    assert.equal(first.summary.noticesNew, 1)
    assert.equal(first.summary.lotsNew, 12)
    assert.equal(second.summary.rawDocumentsNew, 0)
    assert.equal(second.summary.noticesNew, 0)
    assert.equal(store.count('notices'), 1)
    assert.equal(store.count('raw_documents'), 2)
    const run = store.get('collection_runs', 'run_id', first.runId)
    const metrics = JSON.parse(run.metrics_json)
    assert.equal(metrics.search.status, 'measured')
    assert.equal(metrics.search.requests, 2)
    assert.equal(metrics.search.costCny, null)
    assert.equal(metrics.sources.csg.fetchedCount, 2)
    assert.equal(metrics.sources.csg.parsedCount, 2)
    assert.equal(metrics.sources.csg.ingestedCount, 2)
    assert.ok(fixture.requests.includes('/robots.txt'))
    assert.ok(fixture.requests.includes('/zbgg/index.jhtml'))
  } finally {
    store.close()
    await new Promise(resolve => fixture.server.close(resolve))
  }
})

test('robots disallow fails closed and is not reported as no opportunity', async () => {
  const fixture = await fixtureServer({ robots: 'User-agent: *\nDisallow: /\n' })
  const dir = await mkdtemp(join(tmpdir(), 'ti-online-blocked-'))
  const store = openStore(join(dir, 'db.sqlite'), join(dir, 'snapshots'))
  try {
    const config = onlineConfig(source(fixture.origin))
    const task = { id: 'blocked-online', enabled: true, sources: ['csg'], keywords: [], maxPagesPerSource: 1, maxDetailsPerSource: 1, maxDurationSeconds: 30 }
    const result = await runOnlineDiscovery({ store, config, task })
    assert.equal(result.summary.status, 'failed')
    assert.equal(result.summary.sourcesFailed, 1)
    assert.equal(store.count('notices'), 0)
    assert.ok(result.errors.some(error => error.code === 'ROBOTS_DISALLOWED'))
    const run = store.get('collection_runs', 'run_id', result.runId)
    const metrics = JSON.parse(run.metrics_json)
    assert.equal(metrics.failures.fetch, 1)
    assert.equal(metrics.sources.csg.fetchedCount, 1)
    assert.equal(metrics.sources.csg.parsedCount, 0)
    assert.equal(store.get('sources', 'id', 'csg').health_status, 'failed')
    assert.ok(!fixture.requests.includes('/zbgg/index.jhtml'))
  } finally {
    store.close()
    await new Promise(resolve => fixture.server.close(resolve))
  }
})

test('CCGP search URL preserves keyword and explicit overlapping time window', () => {
  const url = new URL(buildCcgpSearchUrl({ source: { searchUrl: 'https://search.ccgp.gov.cn/bxsearch' }, keyword: '人力资源咨询', page: 2, start: new Date('2026-11-09T00:00:00Z'), end: new Date('2026-12-09T00:00:00Z') }))
  assert.equal(url.searchParams.get('kw'), '人力资源咨询')
  assert.equal(url.searchParams.get('page_index'), '2')
  assert.equal(url.searchParams.get('start_time'), '2026:11:09')
  assert.equal(url.searchParams.get('end_time'), '2026:12:09')
})
