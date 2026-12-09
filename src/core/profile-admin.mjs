import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parse } from 'yaml'
import { loadConfig } from './config.mjs'
import {
  applyHumanConfigDocuments,
  getCurrentConfigVersion,
  initializeConfigStore,
  listConfigVersions,
  rollbackConfigVersion,
} from './config-proposals.mjs'
import { review } from './ingest.mjs'
import { screenNotice } from './screening.mjs'
import { makeId, nowIso } from './util.mjs'

const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })
const FILES = ['sources.yaml', 'target-profiles.yaml', 'output-profiles.yaml', 'tasks.yaml', 'rule-pack.yaml']
const PROFILE_FIELDS = ['id', 'name', 'enabled', 'description', 'priority', 'positiveTerms', 'broadTerms', 'serviceTerms', 'excludeTerms', 'regions', 'stages', 'minimumAmountCny', 'maximumAmountCny', 'moduleIds', 'industries', 'unitTypes', 'tags', 'examples', 'status', 'modules', 'legacyModuleCount', 'reviewMode']
const LIST_FIELDS = ['positiveTerms', 'broadTerms', 'serviceTerms', 'excludeTerms', 'regions', 'stages', 'moduleIds', 'industries', 'unitTypes', 'tags']

async function initialize({ sourceConfigDir, storeDir, actor }) {
  try { return await getCurrentConfigVersion(storeDir) } catch (error) {
    if (error.code !== 'CONFIG_STORE_NOT_INITIALIZED') throw error
    return initializeConfigStore({ sourceConfigDir, storeDir, createdBy: actor })
  }
}

async function documentsAt(current) {
  const documents = {}
  for (const name of FILES) documents[name] = parse(await readFile(join(current.configDir, name), 'utf8'))
  return documents
}

function dictionariesFrom(document) {
  const existing = document.dictionaries ?? {}
  const dimensions = document.customerDimensions ?? {}
  return {
    modules: existing.modules ?? (document.modules ?? []).map(module => ({ id: module.id, name: module.moduleName ?? module.primaryModule ?? module.id, definition: module.definition ?? '', keywords: module.keywords ?? [] })),
    industries: existing.industries ?? (dimensions.industries ?? []).map((item, index) => ({ ...item, id: `industry-${item.row ?? index}`, name: item.industry ?? item.mainIndustry ?? `行业-${index}` })),
    unitTypes: existing.unitTypes ?? (dimensions.unitTypes ?? []).map(item => ({ ...item, id: `unit-${item.id}`, name: item.name })),
    tags: existing.tags ?? (dimensions.tags ?? []).map((item, index) => ({ ...item, id: `tag-${index}`, name: item.name })),
  }
}

function profileView(document, profile) {
  const modules = (document.modules ?? []).filter(module => module.profileId === profile.id || ((document.profiles?.length ?? 1) === 1 && module.profileId == null))
  const primary = profile.modules?.[0] ?? modules[0] ?? {}
  return {
    ...profile,
    priority: profile.priority ?? 0,
    positiveTerms: profile.positiveTerms ?? primary.keywords ?? [],
    broadTerms: profile.broadTerms ?? primary.broadTerms ?? [],
    serviceTerms: profile.serviceTerms ?? primary.serviceTerms ?? [],
    excludeTerms: profile.excludeTerms ?? primary.excludeTerms ?? [],
    regions: profile.regions ?? [], stages: profile.stages ?? [],
    minimumAmountCny: profile.minimumAmountCny ?? null, maximumAmountCny: profile.maximumAmountCny ?? null,
    moduleIds: profile.moduleIds ?? (modules.length > 0 && !profile.modules ? modules.map(module => module.id) : []), industries: profile.industries ?? [], unitTypes: profile.unitTypes ?? [], tags: profile.tags ?? [],
    examples: profile.examples ?? { positive: [], negative: [], boundary: [] },
    legacyModuleCount: profile.modules ? profile.modules.length : modules.length,
  }
}

function publicDocument(document) {
  const dictionaries = dictionariesFrom(document)
  const profiles = (document.profiles ?? [{ id: document.version, name: document.version, enabled: true }]).map(profile => profileView(document, profile))
  return { version: document.version, profiles, dictionaries }
}

async function listManagedProfiles({ storeDir, sourceConfigDir }) {
  const current = sourceConfigDir ? await initialize({ sourceConfigDir, storeDir, actor: 'system_initial_import' }) : await getCurrentConfigVersion(storeDir)
  const documents = await documentsAt(current)
  const versions = (await listConfigVersions(storeDir)).filter(version => version.status === 'applied')
  return {
    currentVersionId: current.versionId,
    ...publicDocument(documents['target-profiles.yaml']),
    versions: versions.map(version => ({ versionId: version.targetVersionId, kind: version.kind, status: version.status, summary: version.summary, actor: version.createdBy, createdAt: version.createdAt })),
  }
}

function assertProfile(profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) throw fail('PROFILE_OBJECT_REQUIRED', 'profile must be an object')
  for (const key of Object.keys(profile)) if (!PROFILE_FIELDS.includes(key)) throw fail('PROFILE_FIELD_NOT_ALLOWED', `unsupported profile field: ${key}`)
  for (const key of ['id', 'name']) if (typeof profile[key] !== 'string' || !profile[key].trim()) throw fail('PROFILE_FIELD_REQUIRED', `${key} is required`)
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(profile.id)) throw fail('PROFILE_ID_INVALID', 'profile id must use letters, numbers, hyphen or underscore')
  for (const key of LIST_FIELDS) {
    if (profile[key] !== undefined && (!Array.isArray(profile[key]) || profile[key].some(item => typeof item !== 'string' || !item.trim()))) throw fail('PROFILE_LIST_INVALID', `${key} must be a string array`)
  }
  for (const key of ['minimumAmountCny', 'maximumAmountCny']) {
    if (profile[key] != null && (typeof profile[key] !== 'number' || !Number.isFinite(profile[key]) || profile[key] < 0)) throw fail('PROFILE_AMOUNT_INVALID', `${key} must be a non-negative number or null`)
  }
  if (profile.minimumAmountCny != null && profile.maximumAmountCny != null && profile.minimumAmountCny > profile.maximumAmountCny) throw fail('PROFILE_AMOUNT_RANGE_INVALID', 'minimum amount must not exceed maximum amount')
  if (profile.priority !== undefined && !Number.isInteger(profile.priority)) throw fail('PROFILE_PRIORITY_INVALID', 'priority must be an integer')
}

function nextVersion(document) {
  return `business-profile-${Date.now()}`
}

async function saveManagedProfile({ sourceConfigDir, storeDir, profile, actor, expectedCurrentVersionId, create = false }) {
  assertProfile(profile)
  const current = await initialize({ sourceConfigDir, storeDir, actor })
  if (current.versionId !== expectedCurrentVersionId) throw fail('CONFIG_REVISION_CONFLICT', `expected ${expectedCurrentVersionId}, current is ${current.versionId}`)
  const documents = await documentsAt(current)
  const target = documents['target-profiles.yaml']
  const previousVersion = target.version
  const wasLegacy = !Array.isArray(target.profiles)
  const legacyView = wasLegacy ? profileView(target, { id: previousVersion, name: previousVersion, enabled: true }) : null
  if (wasLegacy) {
    target.profiles = [{ id: previousVersion, name: previousVersion, enabled: true, moduleIds: (target.modules ?? []).map(module => module.id) }]
    for (const module of target.modules ?? []) if (module.profileId == null) module.profileId = previousVersion
  }
  const existing = target.profiles.find(item => item.id === profile.id)
  if (create && existing) throw fail('PROFILE_ID_DUPLICATE', `profile ${profile.id} already exists`)
  const saved = { ...(existing ?? {}), ...profile }
  if (wasLegacy && profile.id === previousVersion) {
    for (const key of ['positiveTerms', 'broadTerms', 'serviceTerms', 'excludeTerms']) {
      if (JSON.stringify(saved[key]) === JSON.stringify(legacyView[key])) delete saved[key]
    }
  }
  delete saved.legacyModuleCount
  target.profiles = [...(target.profiles ?? []).filter(item => item.id !== profile.id), saved]
  target.version = nextVersion(target)
  for (const task of documents['tasks.yaml'].tasks ?? []) {
    if (Array.isArray(task.targetProfiles)) task.targetProfiles = task.targetProfiles.map(id => id === previousVersion ? target.version : id)
  }
  const version = await applyHumanConfigDocuments({
    storeDir, actor, expectedCurrentVersionId, kind: 'human_profile_edit',
    summary: `人工保存业务画像：${saved.name}（${saved.id}）`,
    documents: { 'target-profiles.yaml': target, 'tasks.yaml': documents['tasks.yaml'] },
  })
  const listed = await listManagedProfiles({ storeDir })
  return { ...listed, version, profileVersion: target.version }
}

async function saveProfileDictionary({ sourceConfigDir, storeDir, dictionary, entries, actor, expectedCurrentVersionId }) {
  if (!['modules', 'industries', 'unitTypes', 'tags'].includes(dictionary)) throw fail('PROFILE_DICTIONARY_INVALID', 'unknown dictionary')
  if (!Array.isArray(entries)) throw fail('PROFILE_DICTIONARY_ENTRIES_REQUIRED', 'entries must be an array')
  const ids = new Set()
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || !entry.id.trim() || typeof entry.name !== 'string' || !entry.name.trim()) throw fail('PROFILE_DICTIONARY_ENTRY_INVALID', 'each entry requires id and name')
    if (ids.has(entry.id)) throw fail('PROFILE_DICTIONARY_DUPLICATE', `duplicate entry ${entry.id}`)
    ids.add(entry.id)
  }
  const current = await initialize({ sourceConfigDir, storeDir, actor })
  if (current.versionId !== expectedCurrentVersionId) throw fail('CONFIG_REVISION_CONFLICT', `expected ${expectedCurrentVersionId}, current is ${current.versionId}`)
  const documents = await documentsAt(current)
  const target = documents['target-profiles.yaml']
  if (!Array.isArray(target.profiles)) {
    target.profiles = [{ id: target.version, name: target.version, enabled: true, moduleIds: (target.modules ?? []).map(module => module.id) }]
    for (const module of target.modules ?? []) if (module.profileId == null) module.profileId = target.version
  }
  const dictionaries = dictionariesFrom(target)
  dictionaries[dictionary] = entries
  target.dictionaries = dictionaries
  const previousVersion = target.version
  target.version = nextVersion(target)
  for (const task of documents['tasks.yaml'].tasks ?? []) {
    if (Array.isArray(task.targetProfiles)) task.targetProfiles = task.targetProfiles.map(id => id === previousVersion ? target.version : id)
  }
  const configVersion = await applyHumanConfigDocuments({
    storeDir, actor, expectedCurrentVersionId, kind: 'human_profile_dictionary_edit',
    summary: `人工维护业务字典：${dictionary}`,
    documents: { 'target-profiles.yaml': target, 'tasks.yaml': documents['tasks.yaml'] },
  })
  const listed = await listManagedProfiles({ storeDir })
  return { ...listed, version: configVersion, profileVersion: target.version }
}

async function rematchProfiles({ store, sourceConfigDir, storeDir, actor, expectedCurrentVersionId }) {
  const current = await getCurrentConfigVersion(storeDir)
  if (current.versionId !== expectedCurrentVersionId) throw fail('CONFIG_REVISION_CONFLICT', `expected ${expectedCurrentVersionId}, current is ${current.versionId}`)
  const config = await loadConfig(current.configDir)
  const { runId, lease } = store.startRun({ taskId: 'profile-rematch', configHash: config.configHash })
  if (!lease) {
    store.finishRun(runId, 'interrupted', { status: 'interrupted', reason: 'TASK_LOCKED' })
    throw fail('TASK_LOCKED', 'another profile rematch is running')
  }
  const stopHeartbeat = store.startHeartbeat(runId)
  const timestamp = nowIso()
  let matched = 0
  let unmatched = 0
  try {
    const notices = store.db.prepare(`SELECT n.id,n.project_id,n.title,n.content_text,p.region_raw,n.stage_raw,n.published_at,n.created_at,n.project_amounts_json
      FROM notices n JOIN projects p ON p.id=n.project_id ORDER BY n.rowid`).all()
    const screened = new Map()
    for (const notice of notices) {
      const lotRows = store.db.prepare(`SELECT l.id,l.lot_key,l.raw_json
        FROM notice_lots nl JOIN lots l ON l.id=nl.lot_id WHERE nl.notice_id=?`).all(notice.id)
      const rawLots = lotRows.map(lot => ({ ...JSON.parse(lot.raw_json), id: lot.id, lotKey: lot.lot_key }))
      const parsedNotice = {
        title: notice.title, projectName: null, contentText: notice.content_text,
        overviewText: rawLots.some(lot => lot.contextText) ? '' : notice.content_text, regionRaw: notice.region_raw,
        stageRaw: notice.stage_raw ?? notice.title, projectAmounts: JSON.parse(notice.project_amounts_json),
        lots: rawLots,
      }
      for (const match of screenNotice({ notice: parsedNotice, targetProfiles: config.targetProfiles })) {
        const entityId = match.entityType === 'lot' ? lotRows.find(lot => lot.lot_key === match.entityKey)?.id : notice.project_id
        if (!entityId) throw fail('REMATCH_ENTITY_UNRESOLVED', match.entityKey)
        screened.set(makeId('match', config.targetProfiles.version, match.entityType, entityId), { match, entityType: match.entityType, entityId })
      }
    }
    matched = [...screened.values()].filter(item => item.match.reviewRequired).length
    unmatched = screened.size - matched
    store.transaction(() => {
      for (const [matchId, { match, entityType, entityId }] of screened) {
        store.db.prepare(`INSERT OR IGNORE INTO match_results(id,profile_version,entity_type,entity_id,disposition,matches_json,exclusion_json,reason,review_required,first_run_id,last_run_id,created_at,updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(matchId, config.targetProfiles.version, entityType, entityId, match.disposition, JSON.stringify(match.matches), JSON.stringify(match.exclusionTerms), match.reason, match.reviewRequired ? 1 : 0, runId, runId, timestamp, timestamp)
        store.db.prepare('UPDATE match_results SET disposition=?,matches_json=?,exclusion_json=?,reason=?,review_required=?,last_run_id=?,updated_at=? WHERE id=?')
          .run(match.disposition, JSON.stringify(match.matches), JSON.stringify(match.exclusionTerms), match.reason, match.reviewRequired ? 1 : 0, runId, timestamp, matchId)
        store.db.prepare(`INSERT OR REPLACE INTO match_run_results(run_id,match_id,profile_version,entity_type,entity_id,disposition,matches_json,exclusion_json,reason,review_required,created_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(runId, matchId, config.targetProfiles.version, entityType, entityId, match.disposition, JSON.stringify(match.matches), JSON.stringify(match.exclusionTerms), match.reason, match.reviewRequired ? 1 : 0, timestamp)
        if (match.reviewRequired) review(store, { kind: 'semantic_relevance', entityType, entityId, reason: match.reason, details: { profileVersion: config.targetProfiles.version, matches: match.matches }, timestamp, profileVersion: config.targetProfiles.version })
      }
    })
    const summary = { status: 'completed', evaluated: screened.size, matched, unmatched, profileVersion: config.targetProfiles.version }
    store.finishRun(runId, 'completed', summary, [], { mode: 'profile_rematch', modelCostCny: null })
    return { runId, ...summary, reviewCount: store.db.prepare("SELECT COUNT(*) AS count FROM review_items WHERE status='open'").get().count }
  } catch (error) {
    store.finishRun(runId, 'failed', { status: 'failed', matched, unmatched }, [error.message], { mode: 'profile_rematch', modelCostCny: null })
    throw error
  } finally { stopHeartbeat() }
}

export { listManagedProfiles, saveManagedProfile, saveProfileDictionary, rematchProfiles, rollbackConfigVersion }
