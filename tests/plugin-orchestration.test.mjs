import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse } from 'yaml'
import { apply } from '../src/plugin/index.mjs'
import { createSubagentDispatch } from '../src/plugin/dispatch.mjs'
import { registerCompanionApi } from '../src/plugin/companion-api.mjs'
import { loadConfig } from '../src/core/config.mjs'
import { openStore } from '../src/core/store.mjs'

const root = new URL('../', import.meta.url).pathname

function responseRecorder() {
  return {
    status: null,
    body: null,
    writeHead(status) { this.status = status },
    end(text) { this.body = text ? JSON.parse(text) : null },
  }
}

function pluginHarness(dataDir, { subagents = null } = {}) {
  const tools = new Map()
  const ctx = {
    tools: { register: definition => { tools.set(definition.name, definition) } },
    skills: { register: () => {} },
    on: () => () => {},
    inject: (services, callback) => { if (subagents && services.includes('subagents')) callback({ subagents }) },
  }
  apply(ctx, { configDir: join(root, 'config/examples'), dataDir })
  return { tools }
}

test('tender_run_query exists and reports SUBAGENTS_UNAVAILABLE without the host service', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ti-plugin-orchestration-'))
  const { tools } = pluginHarness(dataDir)
  const definition = tools.get('tender_run_query')
  assert.ok(definition)
  await assert.rejects(
    definition.execute({ searchId: 'search-x', sourceId: 'ccgp', query: 'q', reason: 'r' }, { signal: new AbortController().signal, agent: { id: 'sess-agent' } }),
    error => error.code === 'SUBAGENTS_UNAVAILABLE',
  )
})

test('the dispatch adapter maps one activation, aggregates child usage and always disposes', async () => {
  const listeners = []
  const lifecycle = { removed: false, disposed: false, spec: null }
  const subagents = {
    startActivation: async spec => {
      lifecycle.spec = spec
      setTimeout(() => {
        const emit = (sessionId, usage) => listeners.forEach(listener => listener({ id: sessionId }, { type: 'assistant/message', data: { usage } }))
        emit(spec.parent.id, { inputTokens: 999, outputTokens: 999, totalTokens: 1998 })
        emit('child-1', { inputTokens: 10, outputTokens: 5, totalTokens: 15 })
        emit('child-1', { inputTokens: 7, outputTokens: 3, totalTokens: 10 })
        emit('child-1', { inputTokens: 1 })
      }, 1)
      return { childId: 'child-1', result: new Promise(resolve => setTimeout(() => resolve({ stopReason: 'completed', structured: { ok: 1 }, output: [] }), 10)), dispose: async () => { lifecycle.disposed = true } }
    },
  }
  const ctx = { subagents, on: (_event, listener) => { listeners.push(listener); return () => { lifecycle.removed = true } } }
  const dispatch = createSubagentDispatch(ctx, { roleLabels: { extractor: 'extract' } })
  const handle = await dispatch({ role: 'extractor', preset: 'tender-extractor', prompt: 'page', outputSchema: { type: 'object' }, maxTokens: 1500, parent: { id: 'sess-lead' } })
  const settled = await handle.result
  assert.equal(handle.childId, 'child-1')
  assert.equal(settled.usage.inputTokens, 18)
  assert.equal(settled.usage.outputTokens, 8)
  assert.equal(settled.usage.totalTokens, 25)
  assert.equal(settled.usage.messages, 3)
  assert.equal(lifecycle.spec.provider, 'spawn')
  assert.equal(lifecycle.spec.delivery, 'caller')
  assert.equal(lifecycle.spec.agentPreset, 'tender-extractor')
  assert.equal(lifecycle.spec.maxDepth, 1)
  assert.deepEqual(lifecycle.spec.agentOptions, { maxTokens: 1500 })
  assert.equal(lifecycle.spec.label, 'extract')
  assert.equal(lifecycle.spec.prompt[0].type, 'text')
  assert.equal(lifecycle.spec.prompt[0].text, 'page')
  await handle.dispose()
  assert.equal(lifecycle.removed, true)
  assert.equal(lifecycle.disposed, true)
  await assert.rejects(dispatch({ role: 'extractor', preset: 'tender-extractor', prompt: 'p', outputSchema: { type: 'object' } }), error => error.code === 'DELEGATION_PARENT_REQUIRED')
  assert.throws(() => createSubagentDispatch({}), error => error.code === 'SUBAGENTS_UNAVAILABLE')
})

test('the plugin bundle patch contributes four presets and leaves shipped presets untouched', async () => {
  const patch = parse(await readFile(join(root, 'cordis.patch.yml'), 'utf8'))
  const rows = patch.flatMap(entry => entry.insert ?? [entry])
  const ids = rows.map(row => row.id)
  assert.ok(ids.includes('tender-intelligence'))
  for (const id of ['preset-tender-lead', 'preset-tender-searcher', 'preset-tender-extractor', 'preset-tender-reviewer']) assert.ok(ids.includes(id), id)
  assert.equal(ids.some(id => ['preset-standard', 'preset-ptc', 'preset-minimal', 'preset-cordis'].includes(id)), false)
  const byId = new Map(rows.map(row => [row.id, row]))
  assert.equal(byId.get('preset-tender-lead').config.id, 'tender-lead')
  const leadPlugins = byId.get('preset-tender-lead').config.plugins.map(plugin => plugin.id)
  assert.ok(leadPlugins.includes('persona') && leadPlugins.includes('tool-skill'))
  assert.equal(leadPlugins.includes('tool-bash'), false)
  for (const [rowId, mode] of [['preset-tender-searcher', 'searcher'], ['preset-tender-extractor', 'extractor'], ['preset-tender-reviewer', 'reviewer']]) {
    const plugins = byId.get(rowId).config.plugins
    assert.deepEqual(plugins.map(plugin => plugin.id), ['persona', `tender-${mode}-guard`])
    assert.equal(plugins[1].name, 'dsh-tender-intelligence')
    assert.equal(plugins[1].config.mode, mode)
  }
  const skill = await readFile(join(root, 'src/plugin/skill.md'), 'utf8')
  assert.ok(skill.includes('tender_run_query'))
  assert.ok(skill.includes('SUBAGENTS_UNAVAILABLE'))
})

test('the companion search route creates sessions with the tender-lead preset', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-companion-preset-'))
  const config = await loadConfig(join(root, 'config/examples'))
  const source = config.sources.get('ccgp')
  source.enabled = true
  source.accessReview = { status: 'approved_for_conservative_public_poc', robots: 'allowed', reviewedBy: 'test-admin' }
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  const routes = new Map()
  const created = []
  const ctx = {
    webServer: { register: route => { routes.set(route.path, route); return () => routes.delete(route.path) } },
    connection: { requestRejection: () => null },
    effect: factory => factory(),
  }
  registerCompanionApi(ctx, {
    getRuntime: async () => ({ store, config, dataDir: dir }),
    getConfigStoreDir: () => join(dir, 'config-store'),
    getSessionController: () => ({
      create: async options => { created.push(options); return { sessionId: 'session-created' } },
      prompt: async () => {},
    }),
    packageRoot: root,
  })
  try {
    const route = routes.get('/api/tender/companion/agent-search/run')
    const body = JSON.stringify({ actor: 'tester', mode: 'discovery', requestKey: 'web-test-0001' })
    const makeRequest = () => ({ method: 'POST', headers: { 'content-type': 'application/json', 'x-dsh-tender-request': '1' }, async *[Symbol.asyncIterator]() { yield body } })
    const res = responseRecorder()
    await route.handler(makeRequest(), res)
    assert.equal(res.status, 200)
    assert.equal(created.length, 1)
    assert.equal(created[0].agentPreset, 'tender-lead')
    assert.equal(res.body.value.status, 'queued')
    const replay = responseRecorder()
    await route.handler(makeRequest(), replay)
    assert.equal(replay.status, 200)
    assert.equal(created.length, 1)
    assert.equal(replay.body.value.searchId, res.body.value.searchId)
    assert.equal(replay.body.value.idempotent, true)
  } finally { store.close() }
})
