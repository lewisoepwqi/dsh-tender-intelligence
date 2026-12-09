import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../src/core/config.mjs'
import { openStore } from '../src/core/store.mjs'
import { runFixtureReplay } from '../src/core/runner.mjs'
import { getDeliverable, listDeliverables, saveDeliverable } from '../src/core/deliverables.mjs'
import { buildCoverageReport } from '../src/core/coverage.mjs'
import { recordHumanDecision } from '../src/core/review-decisions.mjs'

const root = new URL('../', import.meta.url).pathname

async function harness() {
  const dir = await mkdtemp(join(tmpdir(), 'ti-deliverable-'))
  const config = await loadConfig(join(root, 'config/examples'))
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  await runFixtureReplay({ store, config, task: config.tasks.get('public-fixture-smoke'), workspaceRoot: root })
  return { dir, config, store }
}

function reviewItem(store, id, entityType, entityId) {
  const timestamp = new Date().toISOString()
  store.db.prepare(`INSERT INTO review_items(id,kind,entity_type,entity_id,reason,details_json,status,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(id, 'semantic_relevance', entityType, entityId, 'test review', '{}', 'open', timestamp, timestamp)
}

test('a deliverable version is content-hashed, referenced and client-ready checked', async () => {
  const { store } = await harness()
  try {
    const project = store.db.prepare('SELECT id FROM projects LIMIT 1').get()
    const first = saveDeliverable({
      store,
      title: '客户简报',
      kind: 'brief',
      contentMd: '# 客户简报\n\n这是正文。',
      refs: [`project:${project.id}`],
      createdBy: 'tester',
    })
    assert.equal(first.version, 1)
    assert.equal(first.clientReady, true)
    assert.equal(first.blockers.length, 0)
    assert.equal(first.contentHash.length, 64)
    const detail = getDeliverable({ store, deliverableId: first.deliverableId })
    assert.equal(detail.contentMd, '# 客户简报\n\n这是正文。')
    assert.equal(detail.selectedVersion, 1)
    assert.equal(detail.refs.length, 1)
    assert.equal(detail.refs[0].entity_id, project.id)
    const listed = listDeliverables({ store })
    assert.equal(listed.items.length, 1)
    assert.equal(listed.items[0].clientReady, true)

    const second = saveDeliverable({
      store,
      deliverableId: first.deliverableId,
      title: '客户简报',
      contentMd: '# 客户简报 v2',
      refs: [`project:${project.id}`],
      createdBy: 'tester',
      expectedVersion: 1,
    })
    assert.equal(second.version, 2)
    assert.equal(getDeliverable({ store, deliverableId: first.deliverableId }).versions.length, 2)
    assert.throws(
      () => saveDeliverable({ store, deliverableId: first.deliverableId, title: 'x', contentMd: 'x', refs: [`project:${project.id}`], createdBy: 'tester', expectedVersion: 1 }),
      error => error.code === 'DELIVERABLE_VERSION_CONFLICT',
    )
  } finally { store.close() }
})

test('open reviews, missing references and missing verified humans block client-ready', async () => {
  const { store } = await harness()
  try {
    const project = store.db.prepare('SELECT id FROM projects LIMIT 1').get()
    reviewItem(store, 'review_deliverable', 'project', project.id)
    const blocked = saveDeliverable({
      store,
      title: '带未处理复核的简报',
      contentMd: '正文',
      refs: [`project:${project.id}`],
      createdBy: 'tester',
    })
    assert.equal(blocked.clientReady, false)
    assert.ok(blocked.blockers.some(item => item.code === 'DELIVERABLE_REF_REVIEW_OPEN'))
    assert.ok(blocked.blockers.some(item => item.code === 'DELIVERABLE_REF_HUMAN_REQUIRED') === false)

    const missing = saveDeliverable({
      store,
      title: '引用缺失',
      contentMd: '正文',
      refs: ['project:missing-project'],
      createdBy: 'tester',
    })
    assert.equal(missing.clientReady, false)
    assert.ok(missing.blockers.some(item => item.code === 'DELIVERABLE_REF_NOT_FOUND'))

    const humanRequired = saveDeliverable({
      store,
      title: '需要真人确认',
      contentMd: '正文',
      refs: [`project:${project.id}`],
      createdBy: 'tester',
      requireVerifiedHuman: true,
    })
    assert.equal(humanRequired.clientReady, false)
    assert.ok(humanRequired.blockers.some(item => item.code === 'DELIVERABLE_REF_HUMAN_REQUIRED'))

    recordHumanDecision({
      store,
      reviewItemId: 'review_deliverable',
      decision: 'resolve',
      decidedBy: 'local-operator',
      rationale: 'Checked the source.',
      channel: 'cli_command',
      identityAssurance: 'verified_human',
      authMethod: 'local_operator',
      sessionPrincipal: 'local-user',
    })
    const ready = saveDeliverable({
      store,
      title: '真人确认后',
      contentMd: '正文',
      refs: [`project:${project.id}`],
      createdBy: 'tester',
      requireVerifiedHuman: true,
    })
    assert.equal(ready.clientReady, true)
    assert.equal(ready.blockers.length, 0)
  } finally { store.close() }
})

test('coverage reports operational counts, explicit gaps and unknown accuracy/cost', async () => {
  const { store, config } = await harness()
  try {
    const report = buildCoverageReport({ store, config })
    assert.equal(report.coverage.business.projects, 2)
    assert.ok(report.coverage.evidence.total > 0)
    assert.ok(report.coverage.evidence.verified > 0)
    assert.equal(report.coverage.accuracy.status, 'not_evaluated')
    assert.equal(report.coverage.cost.amountCny, null)
    assert.equal(report.coverage.cost.status, 'unknown')
    assert.ok(Array.isArray(report.gaps))
    reviewItem(store, 'review_coverage', 'project', store.db.prepare('SELECT id FROM projects LIMIT 1').get().id)
    const after = buildCoverageReport({ store, config })
    assert.ok(after.gaps.some(gap => gap.code === 'REVIEW_OPEN'))
    assert.equal(after.coverage.review.open, 1)
    assert.throws(() => buildCoverageReport({ store, config, runId: 'missing-run' }), /RUN_NOT_FOUND/)
  } finally { store.close() }
})
