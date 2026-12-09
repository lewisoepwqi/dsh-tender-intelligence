import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../src/core/config.mjs'
import { openStore } from '../src/core/store.mjs'
import { runFixtureReplay } from '../src/core/runner.mjs'
import {
  approveCompanionProposal,
  createCompanionProposal,
  decideCompanionReview,
  getCompanionBootstrap,
  runCompanionTask,
} from '../src/core/companion.mjs'

const root = new URL('../', import.meta.url).pathname

async function harness() {
  const dir = await mkdtemp(join(tmpdir(), 'ti-companion-'))
  const config = await loadConfig(join(root, 'config/examples'))
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  const configStoreDir = join(dir, 'config-store')
  await runFixtureReplay({ store, config, task: config.tasks.get('public-fixture-smoke'), workspaceRoot: root })
  const match = store.db.prepare('SELECT * FROM match_results LIMIT 1').get()
  const timestamp = new Date().toISOString()
  store.db.prepare(`INSERT INTO review_items(id,kind,entity_type,entity_id,reason,details_json,status,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run('review_companion', 'semantic_relevance', match.entity_type, match.entity_id, 'Synthetic companion review item.', '{}', 'open', timestamp, timestamp)
  return { dir, config, store, configStoreDir }
}

test('companion bootstrap returns business-readable configuration, runs and review items', async () => {
  const { config, store, configStoreDir } = await harness()
  try {
    const bootstrap = await getCompanionBootstrap({ store, config, configStoreDir, packageRoot: root })
    assert.equal(bootstrap.configStoreInitialized, false)
    assert.equal(bootstrap.exampleTaskId, 'companion-example')
    assert.equal(bootstrap.sources.length, 3)
    assert.equal(bootstrap.profile.version, 1)
    assert.ok(bootstrap.tasks.some(task => task.id === 'public-fixture-smoke'))
    assert.equal(bootstrap.recentRuns.length, 1)
    assert.equal(bootstrap.reviews.length, 1)
    assert.equal(bootstrap.reviews[0].id, 'review_companion')
  } finally {
    store.close()
  }
})

test('companion proposal and approval use the versioned config store', async () => {
  const { config, store, configStoreDir } = await harness()
  try {
    const proposal = await createCompanionProposal({ store, config, configStoreDir, packageRoot: root, description: '我们做管理咨询', keywords: ['薪酬体系', '绩效体系'], excludeTerms: ['办公家具'], actor: 'business-user' })
    assert.equal(proposal.status, 'pending_approval')
    assert.equal(proposal.summary.includes('薪酬体系'), true)
    const currentBefore = await getCompanionBootstrap({ store, config, configStoreDir, packageRoot: root })
    assert.equal(currentBefore.configStoreInitialized, true)
    const applied = await approveCompanionProposal({ store, configStoreDir, proposalId: proposal.proposalId, approvedBy: 'reviewer', expectedCurrentVersionId: proposal.baseVersionId })
    assert.equal(applied.status, 'applied')
    const bootstrap = await getCompanionBootstrap({ store, config, configStoreDir, packageRoot: root })
    assert.match(bootstrap.profile.version, /^business-profile-/)
    assert.deepEqual(bootstrap.profile.modules[0].keywords, ['薪酬体系', '绩效体系'])
  } finally {
    store.close()
  }
})

test('companion can run the example task and return a business summary', async () => {
  const { config, store, configStoreDir, dir } = await harness()
  try {
    const result = await runCompanionTask({ store, config, configStoreDir, packageRoot: root, taskId: 'public-fixture-smoke', online: false, outputDir: join(dir, 'exports') })
    assert.equal(result.status, 'completed')
    assert.equal(result.documentsSucceeded, 2)
    assert.equal(result.headline, '试跑完成')
    assert.equal(result.canRetry, true)
  } finally {
    store.close()
  }
})

test('companion example task works even when the active config has no public-fixture-smoke task', async () => {
  const { config, store, configStoreDir, dir } = await harness()
  try {
    config.tasks.delete('public-fixture-smoke')
    const result = await runCompanionTask({ store, config, configStoreDir, packageRoot: root, taskId: 'companion-example', online: false, outputDir: join(dir, 'exports') })
    assert.equal(result.status, 'completed')
    assert.equal(result.documentsSucceeded, 2)
  } finally {
    store.close()
  }
})

test('companion human decision writes confirmed_relevant through the authenticated product flow', async () => {
  const { store, configStoreDir } = await harness()
  try {
    const result = await decideCompanionReview({ store, configStoreDir, reviewItemId: 'review_companion', decision: 'confirm_relevant', decidedBy: 'reviewer', rationale: 'Checked original notice.', sessionPrincipal: 'owner' })
    assert.equal(result.matchDisposition, 'confirmed_relevant')
    assert.equal(result.channel, 'web_ui')
    assert.equal(result.identityAssurance, 'agent_capable_channel')
    assert.equal(result.sessionPrincipal, 'owner')
    assert.equal(store.get('review_items', 'id', 'review_companion').status, 'resolved')
  } finally {
    store.close()
  }
})
