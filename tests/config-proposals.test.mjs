import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { loadConfig } from '../src/core/config.mjs'
import {
  approveConfigProposal,
  createConfigProposal,
  getCurrentConfigVersion,
  initializeConfigStore,
  listConfigVersions,
  rollbackConfigVersion,
  runConfigWizard,
} from '../src/core/config-proposals.mjs'

const root = new URL('../', import.meta.url).pathname
const execute = promisify(execFile)
const sourceConfigDir = join(root, 'config/examples')

async function targetDocument(configDir, version) {
  const document = parse(await readFile(join(configDir, 'target-profiles.yaml'), 'utf8'))
  document.version = version
  return document
}

test('a config store initializes atomically and loads through current', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-config-store-'))
  const storeDir = join(dir, 'config-store')
  const initialized = await initializeConfigStore({ sourceConfigDir, storeDir, createdBy: 'tester' })
  assert.equal(initialized.status, 'applied')
  assert.equal(initialized.kind, 'initial')
  const current = await getCurrentConfigVersion(storeDir)
  assert.equal(current.versionId, initialized.versionId)
  const config = await loadConfig(current.configDir)
  assert.equal(config.sources.get('ccgp').adapter, 'ccgp')
  const versions = await listConfigVersions(storeDir)
  assert.equal(versions.length, 1)
})

test('a proposal is validated and does not change the active config before approval', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-config-proposal-'))
  const storeDir = join(dir, 'config-store')
  await initializeConfigStore({ sourceConfigDir, storeDir, createdBy: 'tester' })
  const before = await getCurrentConfigVersion(storeDir)
  const document = await targetDocument(before.configDir, 'business-profile-test-v2')
  const proposal = await createConfigProposal({ storeDir, documents: { 'target-profiles.yaml': document }, createdBy: 'tester', summary: 'Test business scope update' })
  assert.equal(proposal.status, 'pending_approval')
  assert.equal(proposal.baseVersionId, before.versionId)
  const proposedConfig = await loadConfig(proposal.configDir)
  assert.equal(proposedConfig.targetProfiles.version, 'business-profile-test-v2')
  const after = await getCurrentConfigVersion(storeDir)
  assert.equal(after.versionId, before.versionId)
})

test('approval switches current atomically, preserves history and writes audit', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-config-approve-'))
  const storeDir = join(dir, 'config-store')
  await initializeConfigStore({ sourceConfigDir, storeDir, createdBy: 'tester' })
  const before = await getCurrentConfigVersion(storeDir)
  const document = await targetDocument(before.configDir, 'business-profile-approved')
  const proposal = await createConfigProposal({ storeDir, documents: { 'target-profiles.yaml': document }, createdBy: 'tester', summary: 'Approved update' })
  const applied = await approveConfigProposal({ storeDir, proposalId: proposal.proposalId, approvedBy: 'reviewer', expectedCurrentVersionId: before.versionId })
  assert.equal(applied.status, 'applied')
  assert.equal(applied.approvedBy, 'reviewer')
  const current = await getCurrentConfigVersion(storeDir)
  assert.equal(current.versionId, proposal.targetVersionId)
  assert.equal((await loadConfig(current.configDir)).targetProfiles.version, 'business-profile-approved')
  assert.equal((await listConfigVersions(storeDir)).length, 2)
  const auditFiles = await readdir(join(storeDir, 'audit'))
  assert.equal(auditFiles.length, 2)
})

test('stale approvals and invalid proposals are rejected without changing current', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-config-stale-'))
  const storeDir = join(dir, 'config-store')
  await initializeConfigStore({ sourceConfigDir, storeDir, createdBy: 'tester' })
  const before = await getCurrentConfigVersion(storeDir)
  const first = await createConfigProposal({ storeDir, documents: { 'target-profiles.yaml': await targetDocument(before.configDir, 'profile-one') }, createdBy: 'tester', summary: 'one' })
  const second = await createConfigProposal({ storeDir, documents: { 'target-profiles.yaml': await targetDocument(before.configDir, 'profile-two') }, createdBy: 'tester', summary: 'two' })
  await approveConfigProposal({ storeDir, proposalId: first.proposalId, approvedBy: 'reviewer', expectedCurrentVersionId: before.versionId })
  await assert.rejects(() => approveConfigProposal({ storeDir, proposalId: second.proposalId, approvedBy: 'reviewer', expectedCurrentVersionId: before.versionId }), error => error.code === 'CONFIG_REVISION_CONFLICT')
  assert.equal((await getCurrentConfigVersion(storeDir)).versionId, first.targetVersionId)
  await assert.rejects(() => createConfigProposal({ storeDir, documents: { 'sources.yaml': { sources: 'invalid' } }, createdBy: 'tester', summary: 'invalid' }), error => error.code === 'CONFIG_INVALID')
  assert.equal((await getCurrentConfigVersion(storeDir)).versionId, first.targetVersionId)
})

test('rollback creates a new version and keeps prior versions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-config-rollback-'))
  const storeDir = join(dir, 'config-store')
  const initial = await initializeConfigStore({ sourceConfigDir, storeDir, createdBy: 'tester' })
  const before = await getCurrentConfigVersion(storeDir)
  const proposal = await createConfigProposal({ storeDir, documents: { 'target-profiles.yaml': await targetDocument(before.configDir, 'profile-new') }, createdBy: 'tester', summary: 'new' })
  await approveConfigProposal({ storeDir, proposalId: proposal.proposalId, approvedBy: 'reviewer', expectedCurrentVersionId: before.versionId })
  const rolledBack = await rollbackConfigVersion({ storeDir, versionId: initial.versionId, requestedBy: 'reviewer', rationale: 'Restore baseline' })
  assert.equal(rolledBack.kind, 'rollback')
  assert.equal(rolledBack.status, 'applied')
  assert.notEqual(rolledBack.versionId, initial.versionId)
  const current = await getCurrentConfigVersion(storeDir)
  assert.equal(current.versionId, rolledBack.versionId)
  assert.equal((await loadConfig(current.configDir)).targetProfiles.version, 1)
  assert.equal((await listConfigVersions(storeDir)).length, 3)
})

test('the CLI approves a proposal only with an explicit expected version', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-config-cli-'))
  const storeDir = join(dir, 'config-store')
  await initializeConfigStore({ sourceConfigDir, storeDir, createdBy: 'tester' })
  const before = await getCurrentConfigVersion(storeDir)
  const proposal = await createConfigProposal({ storeDir, documents: { 'target-profiles.yaml': await targetDocument(before.configDir, 'profile-cli') }, createdBy: 'tester', summary: 'CLI approval' })
  const cli = join(root, 'src/cli/main.mjs')
  const { stdout } = await execute(process.execPath, [cli, 'config', 'approve', '--store', storeDir, '--proposal', proposal.proposalId, '--approved-by', 'reviewer', '--expected-version', before.versionId])
  assert.equal(JSON.parse(stdout).status, 'applied')
  const current = JSON.parse((await execute(process.execPath, [cli, 'config', 'current', '--store', storeDir])).stdout)
  assert.equal(current.versionId, proposal.targetVersionId)
  const versions = JSON.parse((await execute(process.execPath, [cli, 'config', 'versions', '--store', storeDir])).stdout)
  assert.equal(versions.length, 2)
})

test('the CLI wizard accepts piped answers without readline closing early', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-config-wizard-pipe-'))
  const storeDir = join(dir, 'config-store')
  const child = spawn(process.execPath, [join(root, 'src/cli/main.mjs'), 'configure', '--store', storeDir, '--from', sourceConfigDir, '--actor', 'pipe-user'], { stdio: ['pipe', 'pipe', 'pipe'] })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', chunk => { stdout += chunk })
  child.stderr.on('data', chunk => { stderr += chunk })
  child.stdin.end('我们做管理咨询\n薪酬体系, 绩效体系\n办公家具\ny\n')
  const code = await new Promise((resolve, reject) => {
    child.on('error', reject)
    child.on('exit', resolve)
  })
  assert.equal(code, 0, stderr)
  assert.equal(JSON.parse(stdout).status, 'applied')
})

test('the CLI reference wizard creates and applies a business-language profile', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-config-wizard-'))
  const storeDir = join(dir, 'config-store')
  const answers = ['我们主要做管理咨询', '薪酬体系, 绩效体系, 组织发展', '办公家具']
  const prompt = async () => answers.shift()
  const result = await runConfigWizard({ sourceConfigDir, storeDir, actor: 'business-user', prompt, confirm: async () => true })
  assert.equal(result.proposal.status, 'applied')
  const config = await loadConfig(result.current.configDir)
  assert.match(config.targetProfiles.version, /^business-profile-/)
  const module = config.targetProfiles.modules[0]
  assert.equal(module.definition, '我们主要做管理咨询')
  assert.deepEqual(module.keywords, ['薪酬体系', '绩效体系', '组织发展'])
  assert.deepEqual(module.excludeTerms, ['办公家具'])
})
