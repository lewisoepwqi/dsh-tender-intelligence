import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, readlinkSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { mkdir, readFile, readdir } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { parse, stringify } from 'yaml'
import { loadConfig } from './config.mjs'
import { configError, validateConfigDocuments } from './validation.mjs'
import { atomicWriteSync, newId, nowIso, stableHash } from './util.mjs'

const REQUIRED = ['sources.yaml', 'target-profiles.yaml', 'output-profiles.yaml', 'tasks.yaml', 'rule-pack.yaml']
const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })

async function withConfigStoreLock(storeDir, operation) {
  const root = resolve(storeDir)
  await mkdir(root, { recursive: true })
  const lock = join(root, '.write-lock')
  const deadline = Date.now() + 10000
  let acquired = false
  while (Date.now() < deadline) {
    try {
      mkdirSync(lock)
      writeFileSync(join(lock, 'owner.json'), JSON.stringify({ pid: process.pid, at: nowIso() }))
      acquired = true
      break
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      let stale = false
      try {
        const owner = JSON.parse(readFileSync(join(lock, 'owner.json'), 'utf8'))
        try { process.kill(owner.pid, 0) } catch (killError) { if (killError.code === 'ESRCH') stale = true }
        stale ||= Date.now() - Date.parse(owner.at) > 30000
      } catch { stale = Date.now() - (lstatSync(lock).mtimeMs) > 30000 }
      if (stale) rmSync(lock, { recursive: true, force: true })
      else await delay(25)
    }
  }
  if (!acquired) throw fail('CONFIG_STORE_BUSY', 'could not acquire configuration write lock')
  try { return await operation() } finally { rmSync(lock, { recursive: true, force: true }) }
}

function exists(path) {
  try {
    lstatSync(path)
    return true
  } catch {
    return false
  }
}

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

function writeJson(path, value) {
  atomicWriteSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

function documentHash(document) {
  return createHash('sha256').update(stableHash(document)).digest('hex')
}

function documentHashes(documents) {
  return Object.fromEntries(Object.entries(documents).map(([name, document]) => [name, documentHash(document)]))
}

async function readDocuments(configDir) {
  const documents = {}
  for (const name of REQUIRED) documents[name] = parse(await readFile(join(configDir, name), 'utf8'))
  return documents
}

function validateDocuments(documents) {
  const issues = validateConfigDocuments(documents)
  if (issues.some(issue => issue.severity === 'error')) throw configError(issues)
  return issues.filter(issue => issue.severity === 'warning')
}

async function writeVersion(storeDir, versionId, documents, proposal) {
  const versionDir = join(storeDir, 'versions', versionId)
  await mkdir(versionDir, { recursive: true })
  for (const name of REQUIRED) atomicWriteSync(join(versionDir, name), stringify(documents[name]))
  writeJson(join(versionDir, 'proposal.json'), proposal)
  return versionDir
}

async function writeProposalIndex(storeDir, proposal) {
  await mkdir(join(storeDir, 'proposals'), { recursive: true })
  writeJson(join(storeDir, 'proposals', `${proposal.proposalId}.json`), proposal)
}

async function writeAudit(storeDir, entry) {
  await mkdir(join(storeDir, 'audit'), { recursive: true })
  writeJson(join(storeDir, 'audit', `${entry.id}.json`), entry)
}

function switchCurrent(storeDir, versionId) {
  const current = join(storeDir, 'current')
  const temporary = join(storeDir, `.current-${process.pid}-${newId('tmp')}`)
  const target = relative(storeDir, join(storeDir, 'versions', versionId))
  symlinkSync(target, temporary)
  try {
    renameSync(temporary, current)
  } catch (error) {
    try { unlinkSync(temporary) } catch {}
    throw error
  }
}

export async function getCurrentConfigVersion(storeDir) {
  const root = resolve(storeDir)
  const current = join(root, 'current')
  if (!exists(current)) throw fail('CONFIG_STORE_NOT_INITIALIZED', root)
  const versionDir = resolve(root, readlinkSync(current))
  const proposal = await readJson(join(versionDir, 'proposal.json'))
  return { versionId: proposal.targetVersionId, configDir: versionDir, proposal }
}

async function initializeConfigStoreUnlocked({ sourceConfigDir, storeDir, createdBy }) {
  if (typeof createdBy !== 'string' || !createdBy.trim()) throw fail('ACTOR_REQUIRED', 'createdBy is required')
  const root = resolve(storeDir)
  if (exists(join(root, 'current'))) return getCurrentConfigVersion(root)
  const config = await loadConfig(sourceConfigDir)
  const documents = await readDocuments(config.root)
  const warnings = validateDocuments(documents)
  const versionId = newId('version')
  const timestamp = nowIso()
  const proposal = {
    proposalId: versionId,
    kind: 'initial',
    status: 'applied',
    baseVersionId: null,
    targetVersionId: versionId,
    createdBy: createdBy.trim(),
    approvedBy: createdBy.trim(),
    createdAt: timestamp,
    approvedAt: timestamp,
    appliedAt: timestamp,
    summary: 'Initial configuration import',
    configHash: config.configHash,
    documentHashes: documentHashes(documents),
    warnings,
  }
  const versionDir = await writeVersion(root, versionId, documents, proposal)
  await writeProposalIndex(root, proposal)
  switchCurrent(root, versionId)
  await writeAudit(root, { id: newId('audit'), proposalId: versionId, kind: 'initial', actor: createdBy.trim(), at: timestamp, versionId })
  return { ...proposal, versionId: proposal.targetVersionId, configDir: versionDir }
}

export async function createConfigProposal({ storeDir, documents, createdBy, summary }) {
  if (typeof createdBy !== 'string' || !createdBy.trim()) throw fail('ACTOR_REQUIRED', 'createdBy is required')
  if (typeof summary !== 'string' || !summary.trim()) throw fail('SUMMARY_REQUIRED', 'summary is required')
  if (!documents || typeof documents !== 'object' || Array.isArray(documents)) throw fail('DOCUMENTS_OBJECT_REQUIRED', 'documents must be an object')
  for (const name of Object.keys(documents)) {
    if (!REQUIRED.includes(name)) throw fail('CONFIG_FILE_INVALID', `unsupported configuration file: ${name}`)
  }
  const current = await getCurrentConfigVersion(storeDir)
  const merged = await readDocuments(current.configDir)
  for (const [name, document] of Object.entries(documents)) merged[name] = document
  const warnings = validateDocuments(merged)
  const root = resolve(storeDir)
  const targetVersionId = newId('version')
  const timestamp = nowIso()
  const proposal = {
    proposalId: newId('proposal'),
    kind: 'update',
    status: 'pending_approval',
    baseVersionId: current.versionId,
    targetVersionId,
    createdBy: createdBy.trim(),
    approvedBy: null,
    createdAt: timestamp,
    approvedAt: null,
    appliedAt: null,
    summary: summary.trim(),
    configHash: stableHash(merged),
    documentHashes: documentHashes(merged),
    warnings,
  }
  const versionDir = await writeVersion(root, targetVersionId, merged, proposal)
  await writeProposalIndex(root, proposal)
  return { ...proposal, configDir: versionDir }
}

async function applyHumanConfigDocumentsUnlocked({ storeDir, documents, actor, summary, expectedCurrentVersionId, kind = 'human_config_edit' }) {
  if (!/^human_[a-z_]+$/.test(kind)) throw fail('INVALID_KIND', 'human config kind is invalid')
  if (typeof actor !== 'string' || !actor.trim()) throw fail('ACTOR_REQUIRED', 'actor is required')
  if (typeof summary !== 'string' || !summary.trim()) throw fail('SUMMARY_REQUIRED', 'summary is required')
  if (!documents || typeof documents !== 'object' || Array.isArray(documents)) throw fail('DOCUMENTS_OBJECT_REQUIRED', 'documents must be an object')
  for (const name of Object.keys(documents)) {
    if (!REQUIRED.includes(name)) throw fail('CONFIG_FILE_INVALID', `unsupported configuration file: ${name}`)
  }
  const current = await getCurrentConfigVersion(storeDir)
  if (current.versionId !== expectedCurrentVersionId) throw fail('CONFIG_REVISION_CONFLICT', `expected ${expectedCurrentVersionId}, current is ${current.versionId}`)
  const merged = await readDocuments(current.configDir)
  for (const [name, document] of Object.entries(documents)) merged[name] = document
  const warnings = validateDocuments(merged)
  const root = resolve(storeDir)
  const targetVersionId = newId('version')
  const timestamp = nowIso()
  const proposal = {
    proposalId: newId('proposal'),
    kind,
    status: 'applied',
    baseVersionId: current.versionId,
    targetVersionId,
    createdBy: actor.trim(),
    approvedBy: actor.trim(),
    createdAt: timestamp,
    approvedAt: timestamp,
    appliedAt: timestamp,
    summary: summary.trim(),
    configHash: stableHash(merged),
    documentHashes: documentHashes(merged),
    warnings,
  }
  const versionDir = await writeVersion(root, targetVersionId, merged, proposal)
  await loadConfig(versionDir)
  await writeProposalIndex(root, proposal)
  switchCurrent(root, targetVersionId)
  await writeAudit(root, { id: newId('audit'), proposalId: proposal.proposalId, kind: 'human_apply', actor: actor.trim(), at: timestamp, baseVersionId: proposal.baseVersionId, versionId: targetVersionId })
  return { ...proposal, versionId: targetVersionId, configDir: versionDir }
}

async function approveConfigProposalUnlocked({ storeDir, proposalId, approvedBy, expectedCurrentVersionId }) {
  if (typeof approvedBy !== 'string' || !approvedBy.trim()) throw fail('APPROVER_REQUIRED', 'approvedBy is required')
  const root = resolve(storeDir)
  const proposal = await readJson(join(root, 'proposals', `${proposalId}.json`))
  if (proposal.status !== 'pending_approval') throw fail('PROPOSAL_NOT_PENDING', `${proposalId} is ${proposal.status}`)
  const current = await getCurrentConfigVersion(root)
  if (current.versionId !== expectedCurrentVersionId) throw fail('CONFIG_REVISION_CONFLICT', `expected ${expectedCurrentVersionId}, current is ${current.versionId}`)
  const versionDir = join(root, 'versions', proposal.targetVersionId)
  await loadConfig(versionDir)
  const timestamp = nowIso()
  const applied = { ...proposal, status: 'applied', approvedBy: approvedBy.trim(), approvedAt: timestamp, appliedAt: timestamp }
  writeJson(join(versionDir, 'proposal.json'), applied)
  await writeProposalIndex(root, applied)
  switchCurrent(root, proposal.targetVersionId)
  await writeAudit(root, { id: newId('audit'), proposalId, kind: 'apply', actor: approvedBy.trim(), at: timestamp, baseVersionId: proposal.baseVersionId, versionId: proposal.targetVersionId })
  return { ...applied, versionId: applied.targetVersionId, configDir: versionDir }
}

async function rollbackConfigVersionUnlocked({ storeDir, versionId, requestedBy, rationale, expectedCurrentVersionId }) {
  if (typeof requestedBy !== 'string' || !requestedBy.trim()) throw fail('ACTOR_REQUIRED', 'requestedBy is required')
  if (typeof rationale !== 'string' || !rationale.trim()) throw fail('RATIONALE_REQUIRED', 'rationale is required')
  const root = resolve(storeDir)
  const sourceDir = join(root, 'versions', versionId)
  const sourceProposal = await readJson(join(sourceDir, 'proposal.json'))
  if (sourceProposal.status !== 'applied') throw fail('VERSION_NOT_APPLIED', `${versionId} is ${sourceProposal.status}; approve the proposal instead of rolling back`)
  await loadConfig(sourceDir)
  const documents = await readDocuments(sourceDir)
  const current = await getCurrentConfigVersion(root)
  if (expectedCurrentVersionId !== undefined && current.versionId !== expectedCurrentVersionId) throw fail('CONFIG_REVISION_CONFLICT', `expected ${expectedCurrentVersionId}, current is ${current.versionId}`)
  const targetVersionId = newId('version')
  const timestamp = nowIso()
  const proposal = {
    proposalId: newId('proposal'),
    kind: 'rollback',
    status: 'applied',
    baseVersionId: current.versionId,
    targetVersionId,
    sourceVersionId: versionId,
    createdBy: requestedBy.trim(),
    approvedBy: requestedBy.trim(),
    createdAt: timestamp,
    approvedAt: timestamp,
    appliedAt: timestamp,
    summary: `Rollback to ${versionId}: ${rationale.trim()}`,
    configHash: stableHash(documents),
    documentHashes: documentHashes(documents),
    warnings: [],
  }
  const versionDir = await writeVersion(root, targetVersionId, documents, proposal)
  await writeProposalIndex(root, proposal)
  switchCurrent(root, targetVersionId)
  await writeAudit(root, { id: newId('audit'), proposalId: proposal.proposalId, kind: 'rollback', actor: requestedBy.trim(), at: timestamp, sourceVersionId: versionId, versionId: targetVersionId })
  return { ...proposal, versionId: proposal.targetVersionId, configDir: versionDir }
}

export async function listConfigVersions(storeDir) {
  const root = resolve(storeDir)
  const versionsDir = join(root, 'versions')
  let entries
  try {
    entries = await readdir(versionsDir, { withFileTypes: true })
  } catch {
    return []
  }
  const versions = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    versions.push(await readJson(join(versionsDir, entry.name, 'proposal.json')))
  }
  return versions.sort((left, right) => right.createdAt.localeCompare(left.createdAt))
}

function splitTerms(value) {
  return String(value ?? '').split(/[,，、\n]+/).map(term => term.trim()).filter(Boolean)
}

export async function createBusinessScopeProposal({ sourceConfigDir, storeDir, description, keywords, excludeTerms = [], actor, summary }) {
  if (typeof description !== 'string' || !description.trim()) throw fail('BUSINESS_DESCRIPTION_REQUIRED', 'description is required')
  const terms = Array.isArray(keywords) ? keywords.map(term => String(term).trim()).filter(Boolean) : splitTerms(keywords)
  if (!terms.length) throw fail('BUSINESS_KEYWORDS_REQUIRED', 'at least one keyword is required')
  const exclusions = Array.isArray(excludeTerms) ? excludeTerms.map(term => String(term).trim()).filter(Boolean) : splitTerms(excludeTerms)
  let current
  try {
    current = await getCurrentConfigVersion(storeDir)
  } catch (error) {
    if (error.code !== 'CONFIG_STORE_NOT_INITIALIZED') throw error
    await initializeConfigStore({ sourceConfigDir, storeDir, createdBy: actor })
    current = await getCurrentConfigVersion(storeDir)
  }
  const version = `business-profile-${Date.now()}`
  const targetDocument = {
    version,
    status: 'created_by_business_wizard_pending_human_approval',
    modules: [{
      id: 'user-business',
      profileId: version,
      primaryModule: '用户业务范围',
      moduleName: '用户业务范围',
      definition: description.trim(),
      keywords: terms,
      excludeTerms: exclusions,
    }],
  }
  const tasksDocument = parse(await readFile(join(current.configDir, 'tasks.yaml'), 'utf8'))
  for (const task of tasksDocument.tasks ?? []) {
    if (Array.isArray(task.targetProfiles)) task.targetProfiles = [version]
  }
  const proposal = await createConfigProposal({
    storeDir,
    documents: { 'target-profiles.yaml': targetDocument, 'tasks.yaml': tasksDocument },
    createdBy: actor,
    summary: summary?.trim() || `业务范围：${description.trim()}；关注：${terms.join('、')}；暂不考虑：${exclusions.join('、') || '无'}`,
  })
  return { ...proposal, profileId: version }
}

export async function runConfigWizard({ sourceConfigDir, storeDir, actor, prompt, confirm }) {
  if (typeof prompt !== 'function' || typeof confirm !== 'function') throw fail('WIZARD_INTERFACE_REQUIRED', 'prompt and confirm functions are required')
  let current
  try {
    current = await getCurrentConfigVersion(storeDir)
  } catch (error) {
    if (error.code !== 'CONFIG_STORE_NOT_INITIALIZED') throw error
    await initializeConfigStore({ sourceConfigDir, storeDir, createdBy: actor })
    current = await getCurrentConfigVersion(storeDir)
  }
  const description = String(await prompt('请用一句话描述你们主要做什么业务')).trim()
  if (!description) throw fail('BUSINESS_DESCRIPTION_REQUIRED', 'business description is required')
  const keywords = splitTerms(await prompt('请用逗号列出关心的采购话题或关键词'))
  if (!keywords.length) throw fail('BUSINESS_KEYWORDS_REQUIRED', 'at least one keyword is required')
  const excludeTerms = splitTerms(await prompt('有哪些暂时不考虑（可留空）'))
  const proposal = await createBusinessScopeProposal({ sourceConfigDir, storeDir, description, keywords, excludeTerms, actor })
  const approved = await confirm({ proposal, summary: proposal.summary })
  if (!approved) return { proposal, current }
  const applied = await approveConfigProposal({ storeDir, proposalId: proposal.proposalId, approvedBy: actor, expectedCurrentVersionId: current.versionId })
  current = await getCurrentConfigVersion(storeDir)
  return { proposal: applied, current, config: await loadConfig(current.configDir) }
}

export async function initializeConfigStore(options) {
  return withConfigStoreLock(options.storeDir, () => initializeConfigStoreUnlocked(options))
}

export async function applyHumanConfigDocuments(options) {
  return withConfigStoreLock(options.storeDir, () => applyHumanConfigDocumentsUnlocked(options))
}

export async function approveConfigProposal(options) {
  return withConfigStoreLock(options.storeDir, () => approveConfigProposalUnlocked(options))
}

export async function rollbackConfigVersion(options) {
  return withConfigStoreLock(options.storeDir, () => rollbackConfigVersionUnlocked(options))
}
