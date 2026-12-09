import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../src/core/config.mjs'
import { openStore } from '../src/core/store.mjs'
import { getCurrentConfigVersion, initializeConfigStore } from '../src/core/config-proposals.mjs'
import {
  listManagedSources,
  saveManagedSource,
  archiveManagedSource,
  convertSourceCandidate,
} from '../src/core/source-admin.mjs'

const root = new URL('../', import.meta.url).pathname

async function harness() {
  const dir = await mkdtemp(join(tmpdir(), 'ti-source-admin-'))
  const config = await loadConfig(join(root, 'config/examples'))
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  const sourceConfigDir = config.root
  const configStoreDir = join(dir, 'config-store')
  await initializeConfigStore({ sourceConfigDir, storeDir: configStoreDir, createdBy: 'test-admin' })
  return { store, sourceConfigDir, configStoreDir }
}

function newSource(overrides = {}) {
  return {
    id: 'generic-example', name: '通用公开来源', type: 'government_procurement',
    role: 'original_publisher', adapter: 'static-html', baseUrl: 'https://example.com',
    listUrl: 'https://example.com/notices/', allowedHosts: ['example.com'], enabled: false,
    accessReview: { status: 'pending_review', robots: 'not_checked', reviewedBy: null },
    request: { intervalMs: 1500, timeoutMs: 30000, maxBytes: 3000000 },
    ...overrides,
  }
}

test('managed sources expose the complete editable configuration and active version', async () => {
  const { store, configStoreDir } = await harness()
  try {
    const current = await getCurrentConfigVersion(configStoreDir)
    const listed = await listManagedSources({ storeDir: configStoreDir })
    assert.equal(listed.currentVersionId, current.versionId)
    assert.equal(listed.sources.find(source => source.id === 'ccgp').adapter, 'ccgp')
    assert.ok(listed.sources.find(source => source.id === 'ccgp').request.intervalMs > 0)
  } finally { store.close() }
})

test('opening source management initializes a versioned copy without changing source files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-source-first-open-'))
  const config = await loadConfig(join(root, 'config/examples'))
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  const storeDir = join(dir, 'config-store')
  try {
    const listed = await listManagedSources({ storeDir, sourceConfigDir: config.root })
    assert.equal(listed.sources.length, 3)
    assert.equal((await getCurrentConfigVersion(storeDir)).versionId, listed.currentVersionId)
  } finally { store.close() }
})

test('human source save applies immediately as a new audited version and can roll back', async () => {
  const { store, sourceConfigDir, configStoreDir } = await harness()
  try {
    const before = await getCurrentConfigVersion(configStoreDir)
    const saved = await saveManagedSource({ sourceConfigDir, storeDir: configStoreDir, source: newSource(), actor: 'admin', expectedCurrentVersionId: before.versionId })
    assert.equal(saved.version.status, 'applied')
    assert.notEqual(saved.version.versionId, before.versionId)
    assert.equal(saved.version.kind, 'human_source_edit')
    const listed = await listManagedSources({ storeDir: configStoreDir })
    assert.equal(listed.sources.find(source => source.id === 'generic-example').enabled, false)
    const rolled = await rollbackManagedSourceForTest(configStoreDir, before.versionId)
    assert.equal((await listManagedSources({ storeDir: configStoreDir })).sources.some(source => source.id === 'generic-example'), false)
    assert.equal(rolled.versionId !== before.versionId, true)
    assert.equal(rolled.kind, 'rollback')
  } finally { store.close() }
})

async function rollbackManagedSourceForTest(storeDir, versionId) {
  const { rollbackConfigVersion } = await import('../src/core/config-proposals.mjs')
  return rollbackConfigVersion({ storeDir, versionId, requestedBy: 'admin', rationale: 'test rollback' })
}

test('source edits reject stale revisions without changing current config', async () => {
  const { store, sourceConfigDir, configStoreDir } = await harness()
  try {
    await assert.rejects(saveManagedSource({ sourceConfigDir, storeDir: configStoreDir, source: newSource(), actor: 'admin', expectedCurrentVersionId: 'stale' }), error => error.code === 'CONFIG_REVISION_CONFLICT')
  } finally { store.close() }
})

test('source rollback also rejects stale revisions', async () => {
  const { store, sourceConfigDir, configStoreDir } = await harness()
  try {
    const before = await getCurrentConfigVersion(configStoreDir)
    const { rollbackConfigVersion } = await import('../src/core/config-proposals.mjs')
    await assert.rejects(rollbackConfigVersion({ storeDir: configStoreDir, versionId: before.versionId, requestedBy: 'admin', rationale: 'stale test', expectedCurrentVersionId: 'stale' }), error => error.code === 'CONFIG_REVISION_CONFLICT')
    assert.equal((await getCurrentConfigVersion(configStoreDir)).versionId, before.versionId)
  } finally { store.close() }
})

test('source management rejects unsafe enablement and preserves current config', async () => {
  const { store, sourceConfigDir, configStoreDir } = await harness()
  try {
    await assert.rejects(saveManagedSource({ sourceConfigDir, storeDir: configStoreDir, source: newSource({ enabled: true, accessReview: { status: 'pending_review' } }), actor: 'admin', expectedCurrentVersionId: (await getCurrentConfigVersion(configStoreDir)).versionId }), error => error.code === 'SOURCE_ACCESS_NOT_APPROVED')
    await assert.rejects(saveManagedSource({ sourceConfigDir, storeDir: configStoreDir, source: newSource({ baseUrl: 'file:///etc/passwd', allowedHosts: ['example.com'] }), actor: 'admin', expectedCurrentVersionId: (await getCurrentConfigVersion(configStoreDir)).versionId }), error => error.code === 'CONFIG_INVALID')
  } finally { store.close() }
})

test('source management requires a named reviewer and completed robots check before enablement', async () => {
  const { store, sourceConfigDir, configStoreDir } = await harness()
  try {
    const source = newSource({ enabled: true, accessReview: { status: 'approved_for_conservative_public_poc', robots: 'allowed', reviewedBy: '' } })
    await assert.rejects(saveManagedSource({ sourceConfigDir, storeDir: configStoreDir, source, actor: 'admin', expectedCurrentVersionId: (await getCurrentConfigVersion(configStoreDir)).versionId }), error => error.code === 'SOURCE_ACCESS_REVIEW_INCOMPLETE')
    await assert.rejects(saveManagedSource({ sourceConfigDir, storeDir: configStoreDir, source: newSource({ apiKey: 'not-a-real-key' }), actor: 'admin', expectedCurrentVersionId: (await getCurrentConfigVersion(configStoreDir)).versionId }), error => error.code === 'SOURCE_CREDENTIALS_FORBIDDEN')
  } finally { store.close() }
})

test('existing insecure HTTP flag is preserved with boolean validation', async () => {
  const { store, sourceConfigDir, configStoreDir } = await harness()
  try {
    const source = newSource({ baseUrl: 'http://example.com', allowInsecureHttp: true })
    const result = await saveManagedSource({ sourceConfigDir, storeDir: configStoreDir, source, actor: 'admin', expectedCurrentVersionId: (await getCurrentConfigVersion(configStoreDir)).versionId })
    assert.equal(result.sources.find(item => item.id === source.id).allowInsecureHttp, true)
    await assert.rejects(saveManagedSource({ sourceConfigDir, storeDir: configStoreDir, source: newSource({ id: 'bad-flag', allowInsecureHttp: 'true' }), actor: 'admin', expectedCurrentVersionId: (await getCurrentConfigVersion(configStoreDir)).versionId }), error => error.code === 'SOURCE_INSECURE_FLAG_INVALID')
  } finally { store.close() }
})

test('archiving disables a source but retains it and its history', async () => {
  const { store, sourceConfigDir, configStoreDir } = await harness()
  try {
    const archived = await archiveManagedSource({ sourceConfigDir, storeDir: configStoreDir, sourceId: 'ccgp', actor: 'admin', expectedCurrentVersionId: (await getCurrentConfigVersion(configStoreDir)).versionId })
    const source = archived.sources.find(item => item.id === 'ccgp')
    assert.equal(source.enabled, false)
    assert.equal(source.status, 'archived')
  } finally { store.close() }
})

test('concurrent saves with the same base cannot silently overwrite each other', async () => {
  const { store, sourceConfigDir, configStoreDir } = await harness()
  try {
    const expectedCurrentVersionId = (await getCurrentConfigVersion(configStoreDir)).versionId
    const results = await Promise.allSettled([
      saveManagedSource({ sourceConfigDir, storeDir: configStoreDir, source: newSource({ id: 'concurrent-a' }), actor: 'admin', expectedCurrentVersionId }),
      saveManagedSource({ sourceConfigDir, storeDir: configStoreDir, source: newSource({ id: 'concurrent-b' }), actor: 'admin', expectedCurrentVersionId }),
    ])
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
    assert.equal(results.filter(result => result.status === 'rejected' && result.reason.code === 'CONFIG_REVISION_CONFLICT').length, 1)
    const sources = (await listManagedSources({ storeDir: configStoreDir })).sources
    assert.equal(sources.some(source => source.id === 'concurrent-a') !== sources.some(source => source.id === 'concurrent-b'), true)
  } finally { store.close() }
})

test('robots gate rejects disallow_all, missing and unknown values', async () => {
  const { store, sourceConfigDir, configStoreDir } = await harness()
  try {
    for (const robots of ['disallow_all', undefined, 'probably_ok']) {
      const source = newSource({ enabled: true, accessReview: { status: 'approved_for_conservative_public_poc', robots, reviewedBy: 'admin' } })
      await assert.rejects(saveManagedSource({ sourceConfigDir, storeDir: configStoreDir, source, actor: 'admin', expectedCurrentVersionId: (await getCurrentConfigVersion(configStoreDir)).versionId }), error => error.code === 'SOURCE_ACCESS_REVIEW_INCOMPLETE')
    }
  } finally { store.close() }
})

test('credential variants are rejected and disabled CEB can be archived with no hosts', async () => {
  const { store, sourceConfigDir, configStoreDir } = await harness()
  try {
    await assert.rejects(saveManagedSource({ sourceConfigDir, storeDir: configStoreDir, source: newSource({ headers: { cookie: 'not-real' } }), actor: 'admin', expectedCurrentVersionId: (await getCurrentConfigVersion(configStoreDir)).versionId }), error => error.code === 'SOURCE_CREDENTIALS_FORBIDDEN')
    const result = await archiveManagedSource({ sourceConfigDir, storeDir: configStoreDir, sourceId: 'ceb', actor: 'admin', expectedCurrentVersionId: (await getCurrentConfigVersion(configStoreDir)).versionId })
    assert.equal(result.sources.find(source => source.id === 'ceb').status, 'archived')
  } finally { store.close() }
})

test('pending approval versions are not rollback targets', async () => {
  const { store, configStoreDir } = await harness()
  try {
    const { createConfigProposal, rollbackConfigVersion } = await import('../src/core/config-proposals.mjs')
    const proposal = await createConfigProposal({ storeDir: configStoreDir, documents: {}, createdBy: 'agent', summary: 'pending proposal' })
    assert.equal((await listManagedSources({ storeDir: configStoreDir })).versions.some(version => version.versionId === proposal.targetVersionId), false)
    await assert.rejects(rollbackConfigVersion({ storeDir: configStoreDir, versionId: proposal.targetVersionId, requestedBy: 'admin', rationale: 'must not bypass approval' }), error => error.code === 'VERSION_NOT_APPLIED')
  } finally { store.close() }
})

test('candidate conversion is idempotent after a completed conversion', async () => {
  const { store, sourceConfigDir, configStoreDir } = await harness()
  try {
    const timestamp = new Date().toISOString()
    store.db.prepare(`INSERT INTO source_candidates(id,name,url,discovery_evidence_json,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?)`)
      .run('candidate-idempotent', '发现站点', 'https://example.org/list', '{}', 'candidate', timestamp, timestamp)
    const args = { store, sourceConfigDir, storeDir: configStoreDir, candidateId: 'candidate-idempotent', actor: 'admin' }
    const first = await convertSourceCandidate({ ...args, expectedCurrentVersionId: (await getCurrentConfigVersion(configStoreDir)).versionId })
    const versionCount = (await listManagedSources({ storeDir: configStoreDir })).versions.length
    const second = await convertSourceCandidate({ ...args, expectedCurrentVersionId: (await getCurrentConfigVersion(configStoreDir)).versionId })
    assert.equal(second.version, null)
    assert.equal(second.sourceId, first.sourceId)
    assert.equal((await listManagedSources({ storeDir: configStoreDir })).versions.length, versionCount)
  } finally { store.close() }
})

test('candidate database failure restores the previous active config version', async () => {
  const { store, sourceConfigDir, configStoreDir } = await harness()
  try {
    const timestamp = new Date().toISOString()
    store.db.prepare(`INSERT INTO source_candidates(id,name,url,discovery_evidence_json,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?)`)
      .run('candidate-failure', '发现站点', 'https://example.org/list', '{}', 'candidate', timestamp, timestamp)
    const before = await getCurrentConfigVersion(configStoreDir)
    const beforeSources = (await listManagedSources({ storeDir: configStoreDir })).sources.length
    const originalPrepare = store.db.prepare.bind(store.db)
    store.db.prepare = sql => {
      if (sql.startsWith('UPDATE source_candidates')) throw new Error('SIMULATED_DB_FAILURE')
      return originalPrepare(sql)
    }
    await assert.rejects(convertSourceCandidate({ store, sourceConfigDir, storeDir: configStoreDir, candidateId: 'candidate-failure', actor: 'admin', expectedCurrentVersionId: before.versionId }), /SIMULATED_DB_FAILURE/)
    assert.equal((await getCurrentConfigVersion(configStoreDir)).versionId !== before.versionId, true)
    assert.equal((await listManagedSources({ storeDir: configStoreDir })).sources.length, beforeSources)
    assert.equal(store.get('source_candidates', 'id', 'candidate-failure').status, 'candidate')
  } finally { store.close() }
})

test('unknown nested source fields cannot bypass credential protections', async () => {
  const { store, sourceConfigDir, configStoreDir } = await harness()
  try {
    for (const extra of [{ api: { key: 'not-real' } }, { headers: { auth: 'Bearer not-real' } }]) {
      await assert.rejects(saveManagedSource({ sourceConfigDir, storeDir: configStoreDir, source: newSource(extra), actor: 'admin', expectedCurrentVersionId: (await getCurrentConfigVersion(configStoreDir)).versionId }), error => error.code === 'SOURCE_FIELD_NOT_ALLOWED')
    }
  } finally { store.close() }
})

test('candidate conversion can be retried after its config version is rolled back', async () => {
  const { store, sourceConfigDir, configStoreDir } = await harness()
  try {
    const timestamp = new Date().toISOString()
    store.db.prepare(`INSERT INTO source_candidates(id,name,url,discovery_evidence_json,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?)`)
      .run('candidate-rollback', '发现站点', 'https://example.org/list', '{}', 'candidate', timestamp, timestamp)
    const args = { store, sourceConfigDir, storeDir: configStoreDir, candidateId: 'candidate-rollback', actor: 'admin' }
    const first = await convertSourceCandidate({ ...args, expectedCurrentVersionId: (await getCurrentConfigVersion(configStoreDir)).versionId })
    const { rollbackConfigVersion } = await import('../src/core/config-proposals.mjs')
    await rollbackConfigVersion({ storeDir: configStoreDir, versionId: first.version.baseVersionId, requestedBy: 'admin', rationale: 'test rollback after conversion' })
    assert.equal((await listManagedSources({ storeDir: configStoreDir })).sources.some(source => source.id === first.sourceId), false)
    const retried = await convertSourceCandidate({ ...args, expectedCurrentVersionId: (await getCurrentConfigVersion(configStoreDir)).versionId })
    assert.equal(retried.sourceId, first.sourceId)
    assert.equal((await listManagedSources({ storeDir: configStoreDir })).sources.some(source => source.id === first.sourceId), true)
  } finally { store.close() }
})

test('a discovered candidate converts to a disabled draft source requiring human review', async () => {
  const { store, sourceConfigDir, configStoreDir } = await harness()
  try {
    const timestamp = new Date().toISOString()
    store.db.prepare(`INSERT INTO source_candidates(id,name,url,discovery_evidence_json,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?)`)
      .run('candidate-1', '发现站点', 'https://example.org/list', JSON.stringify({ sampleUrl: 'https://example.org/list/1' }), 'candidate', timestamp, timestamp)
    const result = await convertSourceCandidate({ store, sourceConfigDir, storeDir: configStoreDir, candidateId: 'candidate-1', actor: 'admin', expectedCurrentVersionId: (await getCurrentConfigVersion(configStoreDir)).versionId })
    assert.equal(result.sources.find(source => source.id === result.sourceId).enabled, false)
    assert.equal(result.sources.find(source => source.id === result.sourceId).accessReview.status, 'pending_review')
    assert.equal(store.get('source_candidates', 'id', 'candidate-1').status, 'converted')
  } finally { store.close() }
})
