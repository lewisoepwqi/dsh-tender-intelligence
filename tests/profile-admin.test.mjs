import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../src/core/config.mjs'
import { openStore } from '../src/core/store.mjs'
import { getCurrentConfigVersion, initializeConfigStore, rollbackConfigVersion } from '../src/core/config-proposals.mjs'
import { runFixtureReplay } from '../src/core/runner.mjs'
import { listManagedProfiles, saveManagedProfile, saveProfileDictionary, rematchProfiles } from '../src/core/profile-admin.mjs'
import { makeLegacyConfig } from './helpers/config-fixture.mjs'

const root = new URL('../', import.meta.url).pathname

async function harness() {
  const dir = await mkdtemp(join(tmpdir(), 'ti-profile-admin-'))
  const config = await loadConfig(join(root, 'config/examples'))
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  const sourceConfigDir = config.root
  const storeDir = join(dir, 'config-store')
  await initializeConfigStore({ sourceConfigDir, storeDir, createdBy: 'test-admin' })
  return { store, config, sourceConfigDir, storeDir }
}

function profile(overrides = {}) {
  return {
    id: 'new-profile', name: '新画像', enabled: true, description: '测试画像', priority: 10,
    positiveTerms: ['知识管理'], broadTerms: ['知识库'], serviceTerms: ['建设'], excludeTerms: ['办公家具'],
    regions: ['天津市'], stages: ['招标公告'], minimumAmountCny: null, maximumAmountCny: 1000000,
    moduleIds: ['M1'], industries: ['I1'], unitTypes: ['U1'], tags: ['T1'],
    examples: { positive: ['知识库建设'], negative: ['办公家具'], boundary: ['知识管理系统'] },
    ...overrides,
  }
}

test('profile management exposes multiple profiles and dictionaries', async () => {
  const { store, storeDir } = await harness()
  try {
    const listed = await listManagedProfiles({ storeDir })
    assert.equal(listed.profiles.length, 2)
    assert.equal(listed.profiles[0].positiveTerms.length > 0, true)
    assert.deepEqual(Object.keys(listed.dictionaries).sort(), ['industries', 'modules', 'tags', 'unitTypes'])
  } finally { store.close() }
})

test('human profile save applies immediately, bumps logical version and updates task references', async () => {
  const { store, sourceConfigDir, storeDir } = await harness()
  try {
    const before = await listManagedProfiles({ storeDir })
    const saved = await saveManagedProfile({ sourceConfigDir, storeDir, profile: profile(), actor: 'admin', expectedCurrentVersionId: before.currentVersionId })
    assert.equal(saved.version.status, 'applied')
    assert.notEqual(saved.profileVersion, before.version)
    assert.equal(saved.profiles.find(item => item.id === 'new-profile').maximumAmountCny, 1000000)
    const config = await loadConfig(saved.version.configDir)
    assert.equal(config.targetProfiles.version, saved.profileVersion)
    for (const task of config.tasks.values()) {
      if (task.targetProfiles?.includes(before.version)) assert.ok(task.targetProfiles.includes(saved.version))
      assert.equal(task.targetProfiles?.includes(before.version), false)
    }
    const after = await listManagedProfiles({ storeDir })
    assert.equal(after.currentVersionId, saved.version.targetVersionId)
  } finally { store.close() }
})

test('explicit create rejects an existing profile id without generating a version', async () => {
  const { store, sourceConfigDir, storeDir } = await harness()
  try {
    const before = await listManagedProfiles({ storeDir })
    await assert.rejects(saveManagedProfile({ sourceConfigDir, storeDir, profile: before.profiles[0], actor: 'admin', expectedCurrentVersionId: before.currentVersionId, create: true }), error => error.code === 'PROFILE_ID_DUPLICATE')
    assert.equal((await listManagedProfiles({ storeDir })).currentVersionId, before.currentVersionId)
  } finally { store.close() }
})

test('profile validation rejects bad amounts and stale revisions without changing current config', async () => {
  const { store, sourceConfigDir, storeDir } = await harness()
  try {
    const before = await listManagedProfiles({ storeDir })
    await assert.rejects(saveManagedProfile({ sourceConfigDir, storeDir, profile: profile({ minimumAmountCny: 100, maximumAmountCny: 1 }), actor: 'admin', expectedCurrentVersionId: before.currentVersionId }), error => error.code === 'PROFILE_AMOUNT_RANGE_INVALID')
    await assert.rejects(saveManagedProfile({ sourceConfigDir, storeDir, profile: profile(), actor: 'admin', expectedCurrentVersionId: 'stale' }), error => error.code === 'CONFIG_REVISION_CONFLICT')
    assert.equal((await listManagedProfiles({ storeDir })).currentVersionId, before.currentVersionId)
  } finally { store.close() }
})

test('dictionary edits are versioned and available to profile selection', async () => {
  const { store, sourceConfigDir, storeDir } = await harness()
  try {
    const before = await listManagedProfiles({ storeDir })
    const saved = await saveProfileDictionary({ sourceConfigDir, storeDir, dictionary: 'modules', entries: [{ id: 'M1', name: '知识管理', definition: '知识管理模块', keywords: ['知识库'] }], actor: 'admin', expectedCurrentVersionId: before.currentVersionId })
    assert.equal(saved.dictionaries.modules[0].name, '知识管理')
    assert.equal(saved.profiles.length >= 2, true)
    assert.notEqual(saved.profileVersion, before.version)
  } finally { store.close() }
})

test('legacy standalone modules survive saving the synthetic profile', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-profile-legacy-'))
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  const sourceConfigDir = await makeLegacyConfig(dir)
  const storeDir = join(dir, 'config-store')
  try {
    await initializeConfigStore({ sourceConfigDir, storeDir, createdBy: 'test-admin' })
    const before = await listManagedProfiles({ storeDir })
    assert.equal(before.profiles.length, 1)
    const saved = await saveManagedProfile({ sourceConfigDir, storeDir, profile: { ...before.profiles[0], description: '保留历史模块' }, actor: 'admin', expectedCurrentVersionId: before.currentVersionId })
    const config = await loadConfig(saved.version.configDir)
    assert.equal(config.targetProfiles.modules.length, 3)
    assert.equal(config.targetProfiles.profiles[0].id, before.profiles[0].id)
  } finally { store.close() }
})

test('adding a profile to legacy config preserves the original profile and module ownership', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-profile-legacy-add-'))
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  const sourceConfigDir = await makeLegacyConfig(dir)
  const storeDir = join(dir, 'config-store')
  try {
    await initializeConfigStore({ sourceConfigDir, storeDir, createdBy: 'test-admin' })
    const before = await listManagedProfiles({ storeDir })
    const saved = await saveManagedProfile({ sourceConfigDir, storeDir, profile: profile({ id: 'second-profile' }), actor: 'admin', expectedCurrentVersionId: before.currentVersionId })
    assert.deepEqual(saved.profiles.map(item => item.id).sort(), [before.profiles[0].id, 'second-profile'].sort())
    const config = await loadConfig(saved.version.configDir)
    assert.equal(config.targetProfiles.modules.filter(module => module.profileId === before.profiles[0].id).length, 3)
    assert.equal(config.targetProfiles.modules.filter(module => module.profileId === 'second-profile').length, 1)
  } finally { store.close() }
})

test('legacy module selection and dictionary keyword edits constrain screening', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-profile-legacy-select-'))
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  const sourceConfigDir = await makeLegacyConfig(dir)
  const storeDir = join(dir, 'config-store')
  try {
    await initializeConfigStore({ sourceConfigDir, storeDir, createdBy: 'test-admin' })
    const before = await listManagedProfiles({ storeDir })
    const saved = await saveManagedProfile({ sourceConfigDir, storeDir, profile: { ...before.profiles[0], moduleIds: ['M1'] }, actor: 'admin', expectedCurrentVersionId: before.currentVersionId })
    const { screenEntity } = await import('../src/core/screening.mjs')
    let config = await loadConfig(saved.version.configDir)
    assert.equal(screenEntity({ text: '平台建设', targetProfiles: config.targetProfiles }).disposition, 'no_profile_match')
    const dictionaries = saved.dictionaries
    dictionaries.modules = dictionaries.modules.map(module => module.id === 'M1' ? { ...module, keywords: ['唯一测试词'] } : module)
    const dictionarySaved = await saveProfileDictionary({ sourceConfigDir, storeDir, dictionary: 'modules', entries: dictionaries.modules, actor: 'admin', expectedCurrentVersionId: saved.currentVersionId })
    config = await loadConfig(dictionarySaved.version.configDir)
    assert.equal(screenEntity({ text: '知识库', targetProfiles: config.targetProfiles }).disposition, 'no_profile_match')
    assert.equal(screenEntity({ text: '唯一测试词', targetProfiles: config.targetProfiles }).disposition, 'needs_semantic_review')
  } finally { store.close() }
})

test('existing reviewMode is accepted when saving a profile', async () => {
  const { store, sourceConfigDir, storeDir } = await harness()
  try {
    const before = await listManagedProfiles({ storeDir })
    const saved = await saveManagedProfile({ sourceConfigDir, storeDir, profile: before.profiles[0], actor: 'admin', expectedCurrentVersionId: before.currentVersionId })
    assert.equal(saved.profiles.find(item => item.id === before.profiles[0].id).reviewMode, 'high_recall')
  } finally { store.close() }
})

test('rematching uses the new profile version and preserves previous run snapshots', async () => {
  const { store, config, sourceConfigDir, storeDir } = await harness()
  try {
    await runFixtureReplay({ store, config, task: config.tasks.get('public-fixture-smoke'), workspaceRoot: root })
    const beforeCount = store.db.prepare('SELECT COUNT(*) AS count FROM match_run_results').get().count
    const before = await listManagedProfiles({ storeDir })
    await saveManagedProfile({ sourceConfigDir, storeDir, profile: profile({ id: before.profiles[0].id, positiveTerms: ['资格审查'], regions: [], stages: [], excludeTerms: [], maximumAmountCny: null }), actor: 'admin', expectedCurrentVersionId: before.currentVersionId })
    const current = await listManagedProfiles({ storeDir })
    const { screenEntity } = await import('../src/core/screening.mjs')
    const active = await loadConfig((await getCurrentConfigVersion(storeDir)).configDir)
    assert.ok(screenEntity({ text: '资格审查', targetProfiles: active.targetProfiles }).matches.length > 0)
    const result = await rematchProfiles({ store, sourceConfigDir, storeDir, actor: 'admin', expectedCurrentVersionId: current.currentVersionId })
    assert.equal(result.status, 'completed')
    assert.ok(result.evaluated > 0)
    assert.ok(result.matched > 0)
    assert.equal(result.profileVersion, current.version)
    assert.ok(store.db.prepare('SELECT COUNT(*) AS count FROM match_run_results').get().count > beforeCount)
    assert.equal(store.db.prepare('SELECT COUNT(*) AS count FROM match_results WHERE profile_version=?').get(current.version).count > 0, true)
  } finally { store.close() }
})

test('rematching creates a new-version review item after an old decision was dismissed', async () => {
  const { store, config, sourceConfigDir, storeDir } = await harness()
  try {
    await runFixtureReplay({ store, config, task: config.tasks.get('public-fixture-smoke'), workspaceRoot: root })
    const oldMatch = store.db.prepare(`SELECT mr.* FROM match_results mr JOIN notice_lots nl ON nl.lot_id=mr.entity_id
      JOIN notices n ON n.id=nl.notice_id WHERE mr.entity_type='lot' AND n.content_text LIKE '%资格审查%' LIMIT 1`).get()
    assert.ok(oldMatch)
    const timestamp = new Date().toISOString()
    store.db.prepare(`INSERT INTO review_items(id,kind,entity_type,entity_id,reason,details_json,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run('old-dismissed-review', 'semantic_relevance', oldMatch.entity_type, oldMatch.entity_id, 'old', '{}', 'dismissed', timestamp, timestamp)
    const before = await listManagedProfiles({ storeDir })
    await saveManagedProfile({ sourceConfigDir, storeDir, profile: profile({ id: before.profiles[0].id, positiveTerms: ['资格审查'], regions: [], stages: [], excludeTerms: [], maximumAmountCny: null }), actor: 'admin', expectedCurrentVersionId: before.currentVersionId })
    const current = await listManagedProfiles({ storeDir })
    await rematchProfiles({ store, sourceConfigDir, storeDir, actor: 'admin', expectedCurrentVersionId: current.currentVersionId })
    const open = store.db.prepare("SELECT COUNT(*) AS count FROM review_items WHERE entity_type=? AND entity_id=? AND status='open'").get(oldMatch.entity_type, oldMatch.entity_id).count
    assert.ok(open > 0)
    assert.equal(store.db.prepare("SELECT status FROM review_items WHERE id='old-dismissed-review'").get().status, 'dismissed')
  } finally { store.close() }
})

test('failed rematch rolls back all partial match writes', async () => {
  const { store, config, sourceConfigDir, storeDir } = await harness()
  try {
    await runFixtureReplay({ store, config, task: config.tasks.get('public-fixture-smoke'), workspaceRoot: root })
    const before = await listManagedProfiles({ storeDir })
    await saveManagedProfile({ sourceConfigDir, storeDir, profile: profile({ id: before.profiles[0].id, positiveTerms: ['资格审查'], regions: [], stages: [], excludeTerms: [], maximumAmountCny: null }), actor: 'admin', expectedCurrentVersionId: before.currentVersionId })
    const current = await listManagedProfiles({ storeDir })
    const originalPrepare = store.db.prepare.bind(store.db)
    let writes = 0
    store.db.prepare = sql => {
      if (sql.startsWith('INSERT OR IGNORE INTO match_results') && ++writes === 2) throw new Error('SIMULATED_REMATCH_FAILURE')
      return originalPrepare(sql)
    }
    await assert.rejects(rematchProfiles({ store, sourceConfigDir, storeDir, actor: 'admin', expectedCurrentVersionId: current.currentVersionId }), /SIMULATED_REMATCH_FAILURE/)
    assert.equal(store.db.prepare('SELECT COUNT(*) AS count FROM match_results WHERE profile_version=?').get(current.version).count, 0)
    assert.equal(store.db.prepare("SELECT status FROM collection_runs WHERE task_id='profile-rematch' ORDER BY started_at DESC LIMIT 1").get().status, 'failed')
  } finally { store.close() }
})

test('rematching includes CCGP notice overview text when lots have no contextText', async () => {
  const { store, config, sourceConfigDir, storeDir } = await harness()
  try {
    await runFixtureReplay({ store, config, task: config.tasks.get('public-fixture-smoke'), workspaceRoot: root })
    const before = await listManagedProfiles({ storeDir })
    await saveManagedProfile({ sourceConfigDir, storeDir, profile: profile({ id: before.profiles[0].id, positiveTerms: ['台式钻床'], regions: [], stages: [], excludeTerms: [], maximumAmountCny: null }), actor: 'admin', expectedCurrentVersionId: before.currentVersionId })
    const current = await listManagedProfiles({ storeDir })
    const result = await rematchProfiles({ store, sourceConfigDir, storeDir, actor: 'admin', expectedCurrentVersionId: current.currentVersionId })
    assert.ok(result.matched > 0)
  } finally { store.close() }
})

test('rematching follows ingestion order rather than publication date for the same entity', async () => {
  const { store, config, sourceConfigDir, storeDir } = await harness()
  try {
    await runFixtureReplay({ store, config, task: config.tasks.get('public-fixture-smoke'), workspaceRoot: root })
    const notice = store.db.prepare("SELECT * FROM notices WHERE content_text LIKE '%资格审查%' LIMIT 1").get()
    assert.ok(notice)
    const originalContent = notice.content_text
    store.db.prepare('UPDATE notices SET content_text=? WHERE id=?').run(originalContent.replaceAll('资格审查', '资格核对'), notice.id)
    const timestamp = new Date().toISOString()
    store.db.prepare(`INSERT INTO notices(id,source_id,source_notice_id,url,project_id,round_id,title,notice_type,notice_type_raw,procurement_method_raw,stage_raw,published_at,published_raw,project_amounts_json,content_text,latest_raw_document_id,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run('earlier-published-later-ingested', notice.source_id, 'synthetic-order-probe', `${notice.url}?order-probe=1`, notice.project_id, notice.round_id, '较早发布但较晚入库的合成测试公告', notice.notice_type, notice.notice_type_raw, notice.procurement_method_raw, notice.stage_raw, '2020-01-01T00:00:00+08:00', '2020-01-01', notice.project_amounts_json, originalContent, notice.latest_raw_document_id, timestamp, timestamp)
    store.db.prepare('INSERT INTO notice_lots(notice_id,lot_id) SELECT ?,lot_id FROM notice_lots WHERE notice_id=?').run('earlier-published-later-ingested', notice.id)
    const before = await listManagedProfiles({ storeDir })
    await saveManagedProfile({ sourceConfigDir, storeDir, profile: profile({ id: before.profiles[0].id, positiveTerms: ['资格审查'], regions: [], stages: [], excludeTerms: [], maximumAmountCny: null }), actor: 'admin', expectedCurrentVersionId: before.currentVersionId })
    const current = await listManagedProfiles({ storeDir })
    const result = await rematchProfiles({ store, sourceConfigDir, storeDir, actor: 'admin', expectedCurrentVersionId: current.currentVersionId })
    assert.ok(result.matched > 0)
  } finally { store.close() }
})

test('legacy explicit empty module selection matches no legacy modules', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-profile-empty-modules-'))
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  const sourceConfigDir = await makeLegacyConfig(dir)
  const storeDir = join(dir, 'config-store')
  try {
    await initializeConfigStore({ sourceConfigDir, storeDir, createdBy: 'test-admin' })
    const before = await listManagedProfiles({ storeDir })
    const saved = await saveManagedProfile({ sourceConfigDir, storeDir, profile: { ...before.profiles[0], moduleIds: [] }, actor: 'admin', expectedCurrentVersionId: before.currentVersionId })
    const config = await loadConfig(saved.version.configDir)
    const { screenEntity } = await import('../src/core/screening.mjs')
    assert.equal(screenEntity({ text: '平台建设', targetProfiles: config.targetProfiles }).disposition, 'no_profile_match')
  } finally { store.close() }
})

test('a decision on an old-version review updates only that profile version', async () => {
  const { store, config, sourceConfigDir, storeDir } = await harness()
  try {
    await runFixtureReplay({ store, config, task: config.tasks.get('public-fixture-smoke'), workspaceRoot: root })
    const oldMatch = store.db.prepare(`SELECT mr.* FROM match_results mr JOIN notice_lots nl ON nl.lot_id=mr.entity_id
      JOIN notices n ON n.id=nl.notice_id WHERE mr.entity_type='lot' AND n.content_text LIKE '%资格审查%' LIMIT 1`).get()
    const timestamp = new Date().toISOString()
    store.db.prepare(`INSERT INTO review_items(id,kind,entity_type,entity_id,reason,details_json,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run('old-open-review', 'semantic_relevance', oldMatch.entity_type, oldMatch.entity_id, 'old', JSON.stringify({ profileVersion: oldMatch.profile_version }), 'open', timestamp, timestamp)
    const before = await listManagedProfiles({ storeDir })
    await saveManagedProfile({ sourceConfigDir, storeDir, profile: profile({ id: before.profiles[0].id, positiveTerms: ['资格审查'], regions: [], stages: [], excludeTerms: [], maximumAmountCny: null }), actor: 'admin', expectedCurrentVersionId: before.currentVersionId })
    const current = await listManagedProfiles({ storeDir })
    await rematchProfiles({ store, sourceConfigDir, storeDir, actor: 'admin', expectedCurrentVersionId: current.currentVersionId })
    const { recordHumanDecision } = await import('../src/core/review-decisions.mjs')
    recordHumanDecision({ store, reviewItemId: 'old-open-review', decision: 'not_relevant', decidedBy: 'admin', rationale: 'old version only' })
    assert.equal(store.db.prepare('SELECT disposition FROM match_results WHERE id=?').get(oldMatch.id).disposition, 'human_excluded')
    const newMatches = store.db.prepare('SELECT disposition FROM match_results WHERE entity_type=? AND entity_id=? AND profile_version=?').all(oldMatch.entity_type, oldMatch.entity_id, current.version)
    assert.ok(newMatches.length > 0)
    assert.equal(newMatches.every(match => match.disposition === 'needs_semantic_review'), true)
  } finally { store.close() }
})

test('profile rollback rejects pending versions and stale revisions', async () => {
  const { store, storeDir } = await harness()
  try {
    const { createConfigProposal } = await import('../src/core/config-proposals.mjs')
    const proposal = await createConfigProposal({ storeDir, documents: {}, createdBy: 'agent', summary: 'pending' })
    await assert.rejects(rollbackConfigVersion({ storeDir, versionId: proposal.targetVersionId, requestedBy: 'admin', rationale: 'no bypass' }), error => error.code === 'VERSION_NOT_APPLIED')
    const current = await getCurrentConfigVersion(storeDir)
    await assert.rejects(rollbackConfigVersion({ storeDir, versionId: current.versionId, requestedBy: 'admin', rationale: 'stale', expectedCurrentVersionId: 'stale' }), error => error.code === 'CONFIG_REVISION_CONFLICT')
  } finally { store.close() }
})
