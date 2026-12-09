import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../src/plugin/index.mjs'
import { getCurrentConfigVersion, approveConfigProposal } from '../src/core/config-proposals.mjs'
import { loadConfig } from '../src/core/config.mjs'

const root = new URL('../', import.meta.url).pathname

function harness(configDir) {
  const tools = new Map()
  const ctx = {
    tools: { register: definition => tools.set(definition.name, definition) },
    skills: { register: () => {} },
    on: () => () => {},
    inject: () => () => {},
  }
  apply(ctx, { configDir, dataDir: harness.dataDir })
  return tools
}

async function prepare() {
  const dataDir = await mkdtemp(join(tmpdir(), 'ti-profile-proposal-'))
  harness.dataDir = dataDir
  return { dataDir, tools: harness(join(root, 'config/examples')) }
}

test('an agent can only create a pending profile proposal, never activate it', async () => {
  const { dataDir, tools } = await prepare()
  const exec = { signal: new AbortController().signal }
  const result = await tools.get('tender_propose_profile').execute({ description: '面向国企的数字化战略咨询与组织变革服务', keywords: ['战略咨询', '组织变革', '数字化规划'], excludeTerms: ['工程建设'] }, exec)
  assert.equal(result.status, 'pending_approval')
  assert.equal(result.requiresHumanApproval, true)
  assert.ok(result.proposalId && result.targetVersionId && result.profileId)
  assert.ok(result.summary.includes('战略咨询'))
  const storeDir = join(dataDir, 'config-store')
  const current = await getCurrentConfigVersion(storeDir)
  assert.notEqual(current.versionId, result.targetVersionId)
  const active = await loadConfig(current.configDir)
  assert.equal(active.targetProfiles.profiles.some(profile => profile.id === result.targetVersionId), false)
})

test('a human approval applies the proposed profile exactly once', async () => {
  const { dataDir, tools } = await prepare()
  const exec = { signal: new AbortController().signal }
  const result = await tools.get('tender_propose_profile').execute({ description: '数字化咨询', keywords: ['数字化'] }, exec)
  const storeDir = join(dataDir, 'config-store')
  const before = await getCurrentConfigVersion(storeDir)
  await approveConfigProposal({ storeDir, proposalId: result.proposalId, approvedBy: 'human-reviewer', expectedCurrentVersionId: before.versionId })
  const after = await getCurrentConfigVersion(storeDir)
  const active = await loadConfig(after.configDir)
  const profile = active.targetProfiles.profiles.find(item => item.id === result.profileId)
  assert.ok(profile)
  const module = active.targetProfiles.modules.find(item => item.profileId === result.profileId)
  assert.ok(module)
  assert.equal(module.keywords.includes('数字化'), true)
  await assert.rejects(
    approveConfigProposal({ storeDir, proposalId: result.proposalId, approvedBy: 'human-reviewer', expectedCurrentVersionId: after.versionId }),
    error => /STALE|CONFLICT|NOT_PENDING|NOT_FOUND/.test(error.code ?? error.message),
  )
})

test('profile proposals reject empty descriptions and keywords', async () => {
  const { tools } = await prepare()
  const exec = { signal: new AbortController().signal }
  await assert.rejects(tools.get('tender_propose_profile').execute({ description: '   ', keywords: ['x'] }, exec), error => error.code === 'BUSINESS_DESCRIPTION_REQUIRED')
  await assert.rejects(tools.get('tender_propose_profile').execute({ description: '数字化咨询', keywords: [] }, exec), error => error.code === 'BUSINESS_KEYWORDS_REQUIRED')
})
