import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
assert.equal(manifest.name, 'dsh-tender-intelligence')
assert.equal(manifest.type, 'module')
assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
assert.ok(manifest.engines.dsh.includes('0.2.2-rc.5'))
for (const path of manifest.files) {
  if (path.endsWith('/')) assert.ok(existsSync(join(root, path)), `Missing packaged directory: ${path}`)
  else assert.ok(existsSync(join(root, path)), `Missing packaged file: ${path}`)
}
for (const required of ['src/plugin/index.mjs', 'src/plugin/skill.md', 'src/cli/main.mjs', 'config/examples/sources.yaml', 'eval/datasets/tender-eval-v1/manifest.json']) {
  assert.ok(existsSync(join(root, required)), `Missing ${required}`)
}
console.log(JSON.stringify({ status: 'valid', package: manifest.name, version: manifest.version, dsh: manifest.engines.dsh }))
