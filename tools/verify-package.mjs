#!/usr/bin/env node
// Verify the artifact that the DSH Plugins page installs, not just the checkout.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse as parseYaml } from 'yaml'

const root = fileURLToPath(new URL('../', import.meta.url))
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'))
const { SCHEMA_VERSION } = await import(new URL('../src/core/schema.mjs', import.meta.url))

assert.equal(manifest.name, 'dsh-tender-intelligence')
assert.equal(lock.version, manifest.version, 'package-lock version must match package.json')
assert.equal(lock.packages[''].version, manifest.version, 'package-lock root version must match package.json')
assert.equal(manifest.type, 'module')
assert.equal(manifest.private, true, 'this package is distributed as a tarball/link, not published to npm')
assert.equal(manifest.exports['.'], './src/plugin/index.mjs')
assert.equal(manifest.exports['./client'], './src/client/client.js')
assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
assert.equal(manifest.dsh.client.platform, 'web')
assert.ok(manifest.engines.dsh.includes('0.2.2-rc.5'))
assert.ok(manifest.engines.node.includes('24'))

const forbiddenPath = path => [
  /(^|\/)(?:AGENTS|CLAUDE)\.md$/,
  /^docs\/(?:adr|design|history|metrics|planning|research|reviews)\//,
  /^docs\/(?:STATUS|VALIDATION)\.md$/,
  /(^|\/)\.runtime(?:\/|$)/,
  /(^|\/)node_modules(?:\/|$)/,
  /(^|\/)business-input(?:\/|$)/,
  /(^|\/)\.env(?:\.|$)/,
  /\.(?:sqlite|sqlite-wal|sqlite-shm|log|pem|key)$/,
].some(pattern => pattern.test(path))

for (const path of manifest.files) {
  assert.ok(!forbiddenPath(path), `Forbidden packaged path: ${path}`)
  if (path.endsWith('/')) assert.ok(existsSync(join(root, path)), `Missing packaged directory: ${path}`)
  else assert.ok(existsSync(join(root, path)), `Missing packaged file: ${path}`)
}

for (const required of [
  'package.json', 'README.md', 'CHANGELOG.md', 'LICENSE',
  'cordis.patch.yml', 'cordis.registry.patch.yml',
  'src/plugin/index.mjs', 'src/plugin/skill.md', 'src/client/client.js', 'src/cli/main.mjs',
  'docs/README.md', 'docs/INSTALL.md', 'docs/architecture/domain-model.md', 'docs/maintenance.md',
  'config/examples/sources.yaml', 'config/examples/target-profiles.yaml',
  'config/examples/output-profiles.yaml', 'config/examples/tasks.yaml', 'config/examples/rule-pack.yaml',
  'fixtures/public/manifest.json', 'eval/datasets/tender-eval-v1/manifest.json',
  'spec/v1/domain.schema.json', 'spec/v1/tools.json', 'spec/v1/README.md',
  'tools/legacy_excel.py', 'tools/verify-package.mjs', 'tools/verify-spec.mjs',
]) {
  assert.ok(existsSync(join(root, required)), `Missing required file: ${required}`)
}

const registryPatch = parseYaml(readFileSync(join(root, 'cordis.registry.patch.yml'), 'utf8'))
const registryRows = registryPatch?.find?.(entry => Array.isArray(entry.insert))?.insert ?? []
assert.ok(registryRows.some(row => row.name === '@deepseek-ai/dsh-agent-preset-registry'), 'registry overlay must insert agent-preset-registry')

const status = readFileSync(join(root, 'docs/STATUS.md'), 'utf8')
assert.match(status, new RegExp(`当前 Schema：v${SCHEMA_VERSION}`), 'STATUS must name the current schema')
const maintenance = readFileSync(join(root, 'docs/maintenance.md'), 'utf8')
assert.match(maintenance, new RegExp(`SCHEMA_VERSION=${SCHEMA_VERSION}`), 'maintenance must name the current SCHEMA_VERSION')

const client = readFileSync(join(root, 'src/client/client.js'), 'utf8')
assert.match(client, /id:\s*'dsh-tender-intelligence'/)
assert.doesNotMatch(client, /require\(['"]@deepseek-ai\/dsh-client-/)

const pack = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
  cwd: root,
  encoding: 'utf8',
  shell: process.platform === 'win32',
  timeout: 60_000,
})
assert.equal(pack.status, 0, pack.stderr || pack.stdout)
const [artifact] = JSON.parse(pack.stdout)
assert.ok(artifact.entryCount > 0, 'packed artifact must not be empty')
assert.ok(artifact.size > 0, 'packed artifact must not be empty')
const paths = new Set(artifact.files.map(file => file.path))
assert.equal(paths.size, artifact.files.length, 'packed artifact must not contain duplicate paths')
for (const required of [
  'package.json', 'README.md', 'CHANGELOG.md', 'LICENSE',
  'cordis.patch.yml', 'cordis.registry.patch.yml',
  'src/plugin/index.mjs', 'src/client/client.js', 'src/cli/main.mjs',
  'docs/README.md', 'docs/INSTALL.md', 'docs/architecture/domain-model.md', 'docs/maintenance.md',
  'config/examples/sources.yaml', 'eval/datasets/tender-eval-v1/manifest.json',
  'spec/v1/domain.schema.json', 'spec/v1/tools.json', 'spec/v1/README.md',
  'tools/legacy_excel.py', 'tools/verify-spec.mjs',
]) {
  assert.ok(paths.has(required), `packed artifact is missing ${required}`)
}
for (const path of paths) {
  assert.ok(!forbiddenPath(path), `packed artifact contains forbidden path: ${path}`)
  assert.ok(!path.startsWith('node_modules/'), `packed artifact contains node_modules: ${path}`)
  assert.ok(!path.startsWith('src/ui/'), `legacy /ik assets must not be packed: ${path}`)
}

console.log(JSON.stringify({
  status: 'valid',
  package: manifest.name,
  version: manifest.version,
  schema: SCHEMA_VERSION,
  artifact: { files: artifact.entryCount, bytes: artifact.size },
  dsh: manifest.engines.dsh,
}))
