import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../src/core/config.mjs'
import { openStore } from '../src/core/store.mjs'
import { runFixtureReplay } from '../src/core/runner.mjs'
import { applyAgentReview } from '../src/core/agent-review.mjs'

const root = new URL('../', import.meta.url).pathname

test('agent semantic review is evidence-bound and remains inference, not human confirmation', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-agent-review-'))
  const config = await loadConfig(`${root}config/examples`)
  const store = openStore(join(dir, 'db.sqlite'), join(dir, 'snapshots'))
  try {
    await runFixtureReplay({ store, config, task: config.tasks.get('public-fixture-smoke'), workspaceRoot: root })
    const lot = store.db.prepare("SELECT * FROM lots WHERE lot_name='钳工实训基地建设(二次)'").get()
    const result = applyAgentReview({ store, config, input: {
      entityType: 'lot', entityId: lot.id, relevant: false,
      matchedModuleIds: ['management-consulting'], matchDegree: 'high',
      reason: '公开内容为实训设备采购，不是管理咨询服务。',
      evidenceQuotes: ['钳工实训基地建设(二次)'], confidence: 0.98,
      uncertainty: '', needsHumanReview: false,
    } })
    assert.equal(result.summary.disposition, 'agent_excluded')
    assert.equal(result.summary.claimType, 'agent_inferred')
    assert.equal(result.summary.humanConfirmed, false)
    const match = store.db.prepare("SELECT * FROM match_results WHERE entity_type='lot' AND entity_id=?").get(lot.id)
    assert.equal(match.disposition, 'agent_excluded')
    const evidence = store.db.prepare("SELECT * FROM evidence WHERE entity_type='lot' AND entity_id=? AND claim_type='agent_inferred'").all(lot.id)
    assert.equal(evidence.length, 1)
    assert.equal(evidence[0].verification_status, 'quote_verified_inference_unreviewed')
  } finally {
    store.close()
  }
})

test('agent semantic review rejects unknown modules and evidence not present in source', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-agent-review-invalid-'))
  const config = await loadConfig(`${root}config/examples`)
  const store = openStore(join(dir, 'db.sqlite'), join(dir, 'snapshots'))
  try {
    await runFixtureReplay({ store, config, task: config.tasks.get('public-fixture-smoke'), workspaceRoot: root })
    const lot = store.db.prepare('SELECT * FROM lots LIMIT 1').get()
    assert.throws(() => applyAgentReview({ store, config, input: { entityType: 'lot', entityId: lot.id, relevant: true, matchedModuleIds: ['invented-module'], reason: 'test', evidenceQuotes: [lot.lot_name] } }), /UNKNOWN_BUSINESS_MODULE/)
    assert.throws(() => applyAgentReview({ store, config, input: { entityType: 'lot', entityId: lot.id, relevant: true, matchedModuleIds: ['ai-knowledge-digital'], reason: 'test', evidenceQuotes: ['THIS_QUOTE_IS_NOT_IN_THE_NOTICE'] } }), /EVIDENCE_QUOTE_NOT_FOUND/)
    assert.equal(store.count('agent_reviews'), 0)
  } finally {
    store.close()
  }
})
