import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parse } from 'yaml'
import { stableHash } from './util.mjs'
import { configError, validateConfigDocuments } from './validation.mjs'

const REQUIRED = ['sources.yaml', 'target-profiles.yaml', 'output-profiles.yaml', 'tasks.yaml', 'rule-pack.yaml']
const ADAPTERS = new Set(['ccgp', 'csg', 'static-html', 'authorized_api_only', 'unassigned', 'manual'])

function assert(condition, message) {
  if (!condition) throw new Error(`CONFIG_INVALID: ${message}`)
}

function normalizeTargets(raw) {
  if (Array.isArray(raw.profiles)) {
    const embedded = raw.profiles.flatMap(profile => {
      const hasOwnRule = ['modules', 'positiveTerms', 'broadTerms', 'serviceTerms', 'excludeTerms'].some(key => Object.hasOwn(profile, key))
      if (!hasOwnRule && (raw.modules ?? []).length > 0) return []
      return (profile.modules ?? [{
        id: profile.id,
        profileId: profile.id,
        primaryModule: profile.name,
        moduleName: profile.name,
        definition: profile.description,
        keywords: profile.positiveTerms ?? [],
        broadTerms: profile.broadTerms ?? [],
        serviceTerms: profile.serviceTerms ?? [],
        excludeTerms: profile.excludeTerms ?? [],
      }]).map(module => ({ ...module, profileId: profile.id }))
    })
    const embeddedIds = new Set(embedded.map(module => module.id))
    const standalone = (raw.modules ?? []).filter(module => !embeddedIds.has(module.id)).map(module => ({
      ...module,
      profileId: module.profileId ?? (raw.profiles.length === 1 ? raw.profiles[0].id : null),
    }))
    return { ...raw, version: raw.version ?? 'example-profiles-v1', modules: [...standalone, ...embedded] }
  }
  assert(Array.isArray(raw.modules) && raw.modules.length > 0, 'target-profiles requires profiles[] or modules[]')
  return {
    ...raw,
    profiles: [{ id: raw.version, name: raw.version, enabled: true }],
  }
}

export async function loadConfig(configDir) {
  const root = resolve(configDir)
  const documents = {}
  for (const name of REQUIRED) {
    let text
    try {
      text = await readFile(resolve(root, name), 'utf8')
    } catch (error) {
      throw configError([{ severity: 'error', file: name, path: '$', message: `cannot read required file: ${error.message}` }])
    }
    try {
      documents[name] = parse(text)
    } catch (error) {
      throw configError([{ severity: 'error', file: name, path: '$', message: `YAML parse failed: ${error.message}` }])
    }
  }
  const validationIssues = validateConfigDocuments(documents)
  if (validationIssues.some(issue => issue.severity === 'error')) throw configError(validationIssues)
  const warnings = validationIssues.filter(issue => issue.severity === 'warning')
  const sourceDoc = documents['sources.yaml']
  const outputDoc = documents['output-profiles.yaml']
  const taskDoc = documents['tasks.yaml']
  assert(Array.isArray(sourceDoc.sources), 'sources must be an array')
  assert(Array.isArray(outputDoc.profiles), 'output profiles must be an array')
  assert(Array.isArray(taskDoc.tasks), 'tasks must be an array')
  const sources = new Map(sourceDoc.sources.map(source => {
    assert(source.id && source.name && source.adapter, 'source id/name/adapter required')
    assert(ADAPTERS.has(source.adapter), `unknown source adapter ${source.adapter}`)
    assert(!sourcesHasDuplicate(sourceDoc.sources, source.id), `duplicate source ${source.id}`)
    return [source.id, source]
  }))
  const outputs = new Map(outputDoc.profiles.map(output => {
    assert(output.id && output.adapter, 'output id/adapter required')
    return [output.id, output]
  }))
  const targetProfiles = normalizeTargets(documents['target-profiles.yaml'])
  const profileIds = new Set([targetProfiles.version, ...targetProfiles.profiles.map(profile => profile.id)])
  const tasks = new Map(taskDoc.tasks.map(task => {
    assert(task.id && task.type, 'task id/type required')
    for (const sourceId of task.sources ?? []) assert(sources.has(sourceId), `task ${task.id} unknown source ${sourceId}`)
    for (const outputId of task.outputProfiles ?? []) assert(outputs.has(outputId), `task ${task.id} unknown output ${outputId}`)
    for (const profileId of task.targetProfiles ?? []) assert(profileIds.has(profileId), `task ${task.id} unknown target profile ${profileId}`)
    return [task.id, task]
  }))
  const configHash = stableHash(documents)
  return {
    root,
    configHash,
    sources,
    outputs,
    tasks,
    targetProfiles,
    rules: documents['rule-pack.yaml'],
    raw: documents,
    warnings,
    validation: { status: 'valid', warningCount: warnings.length },
  }
}

function sourcesHasDuplicate(sources, id) {
  return sources.filter(source => source.id === id).length > 1
}
