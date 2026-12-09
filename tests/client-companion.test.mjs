import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

let registration
globalThis.window = { __ModuleLoader__: { load: value => { registration = value } } }
globalThis.document = { createElement: () => ({ textContent: '', remove() {} }), head: { appendChild() {} } }
await import('../src/client/client.js')

const React = { createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }) }
const exports = registration.factory(() => React)

test('the companion styles consume DSH theme tokens and include a dark fallback', () => {
  const source = readFileSync(new URL('../src/client/client.js', import.meta.url), 'utf8')
  assert.ok(source.includes('var(--dsw-alias-bg-base'))
  assert.ok(source.includes('var(--dsw-alias-label-primary'))
  assert.ok(source.includes('var(--dsw-alias-border-l2'))
  assert.ok(source.includes('@media(prefers-color-scheme:dark)'))
  assert.ok(source.includes('--ti-bg:#151517'))
  assert.equal(source.includes('background:#fff'), false)
})

test('the companion client registers the Plugins page and business summary', () => {
  assert.equal(registration.id, 'dsh-tender-intelligence')
  assert.deepEqual(exports.inject, ['slots'])
  let definition
  let component
  const ctx = {
    effect: factory => factory(),
    slots: {
      inject: (name, factory) => { assert.equal(name, 'plugins.item'); return factory() },
      register: (value, view) => { definition = value; component = view; return () => {} },
    },
  }
  exports.apply(ctx)
  assert.equal(definition.id, 'tender-intelligence-companion')
  assert.equal(definition.label(), '招投标助手')
  const summary = component({ view: 'summary' })
  assert.ok(JSON.stringify(summary).includes('四步完成首次试跑'))
})
