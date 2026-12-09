import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'))
assert.equal(manifest.name, 'dsh-tender-intelligence')
assert.equal(lock.version, manifest.version, 'package-lock version must match package.json')
assert.equal(lock.packages[''].version, manifest.version, 'package-lock root version must match package.json')
assert.equal(manifest.type, 'module')
assert.equal(manifest.dsh.client.platform, 'web')
assert.ok(manifest.exports['./client'])
assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
assert.ok(manifest.engines.dsh.includes('0.2.2-rc.5'))
for (const path of manifest.files) {
  assert.ok(!/(^|\/)(?:\.runtime|business-input|node_modules|\.git)(?:\/|$)/.test(path), `Forbidden packaged path: ${path}`)
  assert.ok(!/\.(?:sqlite|sqlite-wal|sqlite-shm|pem|key|log)$/.test(path), `Forbidden packaged file type: ${path}`)
  if (path.endsWith('/')) assert.ok(existsSync(join(root, path)), `Missing packaged directory: ${path}`)
  else assert.ok(existsSync(join(root, path)), `Missing packaged file: ${path}`)
}
for (const required of ['src/plugin/index.mjs', 'src/plugin/skill.md', 'src/client/client.js', 'src/cli/main.mjs', 'config/examples/sources.yaml', 'eval/datasets/tender-eval-v1/manifest.json']) {
  assert.ok(existsSync(join(root, required)), `Missing ${required}`)
}
console.log(JSON.stringify({ status: 'valid', package: manifest.name, version: manifest.version, dsh: manifest.engines.dsh }))
