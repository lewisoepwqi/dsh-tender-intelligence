import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { apply } from '../src/plugin/index.mjs'
import { ALLOWED_BY_MODE, DANGEROUS_TOOLS, createRoleGuard, enumerateVisibleTools, installRoleGuard } from '../src/plugin/role-guard.mjs'

const root = new URL('../', import.meta.url).pathname

test('role allowlists are fail-closed and expose only structured output', () => {
  for (const mode of ['searcher', 'extractor', 'reviewer']) {
    assert.deepEqual(ALLOWED_BY_MODE[mode], ['structured_output'])
    for (const name of DANGEROUS_TOOLS) assert.equal(ALLOWED_BY_MODE[mode].includes(name), false)
  }
  const { guardFn, getDenied } = createRoleGuard({ mode: 'extractor' })
  assert.equal(guardFn({ name: 'structured_output' }), undefined)
  const denied = guardFn({ name: 'bash' })
  assert.equal(denied.info.code, 'UNAUTHORIZED')
  assert.equal(guardFn({}).info.code, 'UNAUTHORIZED')
  assert.deepEqual(getDenied(), ['bash'])
})

test('installRoleGuard adds restrict and guard layers and disposes both', () => {
  const restricted = []
  const guards = []
  const ctx = {
    tools: {
      restrict: options => { restricted.push(options); return () => restricted.push('restrict-disposed') },
      guard: fn => { guards.push(fn); return () => guards.push('guard-disposed') },
      get: () => undefined,
    },
    on: () => {},
  }
  const installed = installRoleGuard(ctx, 'reviewer')
  assert.ok(restricted.some(options => options.deny?.includes('bash')))
  assert.ok(restricted.some(options => options.deny?.includes('web_fetch')))
  assert.equal(guards.length, 1)
  assert.equal(guards[0]({ name: 'read' }).info.code, 'UNAUTHORIZED')
  assert.equal(guards[0]({ name: 'structured_output' }), undefined)
  installed.dispose()
  assert.ok(restricted.includes('restrict-disposed'))
  assert.ok(guards.includes('guard-disposed'))
})

test('role mode mounts no business tools through the plugin entrypoint', () => {
  const registered = []
  const guards = []
  const ctx = {
    tools: {
      register: definition => registered.push(definition.name),
      restrict: () => () => {},
      guard: fn => { guards.push(fn); return () => {} },
      get: () => undefined,
    },
    on: () => {},
  }
  apply(ctx, { mode: 'extractor' })
  assert.deepEqual(registered, [])
  assert.equal(guards.length, 1)
  assert.throws(() => apply(ctx, { mode: 'invented' }), /ROLE_MODE_INVALID/)
})

test('enumerateVisibleTools falls back when the registry cannot be enumerated', () => {
  const ctx = {
    tools: {
      schemas: () => { throw new Error('unavailable') },
      list: () => [],
      get: name => name === 'structured_output' ? { name } : null,
    },
  }
  const result = enumerateVisibleTools(ctx, {}, ['structured_output', 'bash'])
  assert.deepEqual(result, { tools: ['structured_output'], enumerated: false })
})

test('every delegated preset carries a role guard row', () => {
  const patch = parse(readFileSync(join(root, 'cordis.patch.yml'), 'utf8'))
  const rows = patch.find(entry => Array.isArray(entry.insert))?.insert ?? []
  const expected = { 'preset-tender-searcher': 'searcher', 'preset-tender-extractor': 'extractor', 'preset-tender-reviewer': 'reviewer' }
  for (const [id, mode] of Object.entries(expected)) {
    const preset = rows.find(row => row.id === id)
    assert.ok(preset, `${id} must exist`)
    assert.ok(preset.config.plugins.some(plugin => plugin.name === 'dsh-tender-intelligence' && plugin.config?.mode === mode), `${id} must mount the ${mode} guard`)
  }
})
