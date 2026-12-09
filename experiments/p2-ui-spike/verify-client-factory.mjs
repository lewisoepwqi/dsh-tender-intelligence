import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'

let registration
globalThis.window = {
  __ModuleLoader__: {
    load: value => { registration = value },
  },
}
await import('./client.js')
assert.equal(registration.id, '@local/dsh-p2-ui-spike')

const React = {
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
}
const exports = registration.factory(specifier => {
  if (specifier === 'react') return React
  throw new Error(`Unexpected module request: ${specifier}`)
})
assert.deepEqual(exports.inject, ['slots'])

let slotDefinition
let slotComponent
const ctx = {
  effect: factory => factory(),
  slots: {
    inject: (name, factory) => {
      assert.equal(name, 'plugins.item')
      return factory()
    },
    register: (definition, component) => {
      slotDefinition = definition
      slotComponent = component
      return () => {}
    },
  },
}
exports.apply(ctx)
assert.equal(slotDefinition.name, 'plugins.item')
assert.equal(slotDefinition.id, 'dsh-p2-ui-spike')
assert.equal(slotDefinition.label(), '招投标助手')
const summary = slotComponent({ view: 'summary' })
const page = slotComponent({ view: 'page' })
const text = JSON.stringify(page)
assert.ok(text.includes('招投标助手'))
assert.ok(text.includes('P2 原生伴生页 spike 已加载'))
assert.ok(text.includes('测试认证写通道'))
assert.ok(JSON.stringify(summary).includes('P2 首次使用伴生页技术验证'))

const evidence = {
  schemaVersion: 1,
  observedAt: new Date().toISOString(),
  registrationId: registration.id,
  inject: exports.inject,
  slot: { name: slotDefinition.name, id: slotDefinition.id, label: slotDefinition.label() },
  summaryRendered: true,
  pageRendered: true,
  passed: true,
  note: 'Factory and slot registration verified with a mock Cordis context; real rc.5 boot graph separately reported spikeEntry=true.',
}
writeFileSync(process.argv[2] ?? '.runtime/evidence/p2-ui-spike-client-factory.json', `${JSON.stringify(evidence, null, 2)}\n`, { mode: 0o600 })
console.log(JSON.stringify(evidence, null, 2))
