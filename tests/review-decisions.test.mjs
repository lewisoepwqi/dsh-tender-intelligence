import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { openStore } from '../src/core/store.mjs'
import { recordHumanDecision } from '../src/core/review-decisions.mjs'

const execute = promisify(execFile)
const root = new URL('../', import.meta.url).pathname

function reviewStore(dir) {
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  const now = new Date().toISOString()
  store.db.prepare(`INSERT INTO review_items(id,kind,entity_type,entity_id,reason,details_json,status,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run('review_one', 'semantic_relevance', 'lot', 'lot_one', 'needs review', '{}', 'open', now, now)
  return store
}

test('human decisions are append-only, attributed and update review status', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-decision-'))
  const store = reviewStore(dir)
  try {
    const first = recordHumanDecision({ store, reviewItemId: 'review_one', decision: 'resolve', decidedBy: 'reviewer-a', rationale: 'Checked original notice.' })
    assert.equal(first.origin, 'human')
    assert.equal(first.decidedBy, 'reviewer-a')
    assert.equal(store.get('review_items', 'id', 'review_one').status, 'resolved')
    const second = recordHumanDecision({ store, reviewItemId: 'review_one', decision: 'reopen', decidedBy: 'reviewer-b', rationale: 'New evidence needs review.', supersedesId: first.id })
    assert.equal(second.supersedesId, first.id)
    assert.equal(store.get('review_items', 'id', 'review_one').status, 'open')
    assert.equal(store.count('review_decisions'), 2)
    assert.equal(store.get('review_decisions', 'id', first.id).decision, 'resolve')
  } finally {
    store.close()
  }
})

test('the CLI records an explicit human decision without exposing a DSH agent tool', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-decision-cli-'))
  const store = reviewStore(dir)
  store.close()
  const { stdout } = await execute(process.execPath, [
    join(root, 'src/cli/main.mjs'), 'review-decide',
    '--data-dir', dir, '--config-dir', join(root, 'config/examples'),
    '--review-item', 'review_one', '--decision', 'resolve',
    '--decided-by', 'cli-reviewer', '--rationale', 'Checked the original source.',
  ])
  const decision = JSON.parse(stdout)
  assert.equal(decision.origin, 'human')
  assert.equal(decision.decidedBy, 'cli-reviewer')
  const reopened = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  try {
    assert.equal(reopened.get('review_items', 'id', 'review_one').status, 'resolved')
    assert.equal(reopened.count('review_decisions'), 1)
  } finally {
    reopened.close()
  }
})

test('human decisions require an actor, rationale and valid supersedes reference', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-decision-invalid-'))
  const store = reviewStore(dir)
  try {
    assert.throws(() => recordHumanDecision({ store, reviewItemId: 'review_one', decision: 'resolve', decidedBy: '', rationale: 'x' }), /DECIDED_BY_REQUIRED/)
    assert.throws(() => recordHumanDecision({ store, reviewItemId: 'review_one', decision: 'resolve', decidedBy: 'a', rationale: '' }), /RATIONALE_REQUIRED/)
    assert.throws(() => recordHumanDecision({ store, reviewItemId: 'review_one', decision: 'invented', decidedBy: 'a', rationale: 'x' }), /DECISION_INVALID/)
    assert.throws(() => recordHumanDecision({ store, reviewItemId: 'missing', decision: 'resolve', decidedBy: 'a', rationale: 'x' }), /REVIEW_ITEM_NOT_FOUND/)
    const first = recordHumanDecision({ store, reviewItemId: 'review_one', decision: 'resolve', decidedBy: 'a', rationale: 'x' })
    store.db.prepare(`INSERT INTO review_items(id,kind,entity_type,entity_id,reason,details_json,status,created_at,updated_at)
      VALUES ('review_two','test','lot','lot_two','test','{}','open',?,?)`).run(new Date().toISOString(), new Date().toISOString())
    assert.throws(() => recordHumanDecision({ store, reviewItemId: 'review_two', decision: 'reopen', decidedBy: 'b', rationale: 'x', supersedesId: first.id }), /SUPERSEDES_REVIEW_ITEM_MISMATCH/)
    assert.equal(store.count('review_decisions'), 1)
  } finally {
    store.close()
  }
})
