import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../src/core/config.mjs'
import { openStore } from '../src/core/store.mjs'
import { runFixtureReplay } from '../src/core/runner.mjs'
import { recordHumanDecision } from '../src/core/review-decisions.mjs'

const root = new URL('../', import.meta.url).pathname

async function fixtureStore() {
  const dir = await mkdtemp(join(tmpdir(), 'ti-decision-state-'))
  const config = await loadConfig(`${root}config/examples`)
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  await runFixtureReplay({ store, config, task: config.tasks.get('public-fixture-smoke'), workspaceRoot: root })
  const match = store.db.prepare('SELECT * FROM match_results LIMIT 1').get()
  const timestamp = new Date().toISOString()
  const review = {
    id: 'review_test_state',
    kind: 'semantic_relevance',
    entity_type: match.entity_type,
    entity_id: match.entity_id,
    reason: 'Synthetic review item for state-contract test.',
    details_json: '{}',
    status: 'open',
    created_at: timestamp,
    updated_at: timestamp,
  }
  store.db.prepare(`INSERT INTO review_items(id,kind,entity_type,entity_id,reason,details_json,status,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(review.id, review.kind, review.entity_type, review.entity_id, review.reason, review.details_json, review.status, review.created_at, review.updated_at)
  return { store, review, match }
}

test('confirm_relevant writes the current match state and keeps run history immutable', async () => {
  const { store, review, match } = await fixtureStore()
  try {
    const historyBefore = store.db.prepare('SELECT * FROM match_run_results WHERE match_id=?').all(match.id)
    const decision = recordHumanDecision({ store, reviewItemId: review.id, decision: 'confirm_relevant', decidedBy: 'reviewer', rationale: 'Confirmed against original notice.' })
    assert.equal(decision.origin, 'human')
    assert.equal(decision.matchDisposition, 'confirmed_relevant')
    assert.equal(store.get('review_items', 'id', review.id).status, 'resolved')
    const updated = store.get('match_results', 'id', match.id)
    assert.equal(updated.disposition, 'confirmed_relevant')
    assert.equal(updated.review_required, 0)
    assert.deepEqual(store.db.prepare('SELECT * FROM match_run_results WHERE match_id=?').all(match.id), historyBefore)
  } finally {
    store.close()
  }
})

test('not_relevant and information_issue map to distinct business states', async () => {
  const { store, review, match } = await fixtureStore()
  try {
    recordHumanDecision({ store, reviewItemId: review.id, decision: 'not_relevant', decidedBy: 'reviewer', rationale: 'Outside business scope.' })
    assert.equal(store.get('match_results', 'id', match.id).disposition, 'human_excluded')
    assert.equal(store.get('review_items', 'id', review.id).status, 'dismissed')
    recordHumanDecision({ store, reviewItemId: review.id, decision: 'reopen', decidedBy: 'reviewer', rationale: 'Needs another look.' })
    assert.equal(store.get('match_results', 'id', match.id).disposition, 'needs_human_review')
    recordHumanDecision({ store, reviewItemId: review.id, decision: 'information_issue', decidedBy: 'reviewer', rationale: 'Source field needs correction.' })
    assert.equal(store.get('match_results', 'id', match.id).disposition, 'needs_human_review')
    assert.equal(store.get('match_results', 'id', match.id).review_required, 1)
    assert.equal(store.get('review_items', 'id', review.id).status, 'open')
  } finally {
    store.close()
  }
})

test('legacy resolve remains review-only and does not pretend to confirm relevance', async () => {
  const { store, review, match } = await fixtureStore()
  try {
    const decision = recordHumanDecision({ store, reviewItemId: review.id, decision: 'resolve', decidedBy: 'reviewer', rationale: 'Handled review item.' })
    assert.equal(decision.matchDisposition, null)
    assert.equal(store.get('match_results', 'id', match.id).disposition, match.disposition)
    assert.equal(store.get('review_items', 'id', review.id).status, 'resolved')
  } finally {
    store.close()
  }
})
