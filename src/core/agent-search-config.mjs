import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parse } from 'yaml'
import { applyHumanConfigDocuments, getCurrentConfigVersion, initializeConfigStore } from './config-proposals.mjs'
import { resolveAgentBudget } from './search-loop.mjs'

const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })

async function currentStore({ sourceConfigDir, storeDir }) {
  try { return await getCurrentConfigVersion(storeDir) } catch (error) {
    if (error.code !== 'CONFIG_STORE_NOT_INITIALIZED') throw error
    return initializeConfigStore({ sourceConfigDir, storeDir, createdBy: 'system_initial_import' })
  }
}

export async function getAgentSearchConfig({ sourceConfigDir, storeDir }) {
  const current = await currentStore({ sourceConfigDir, storeDir })
  const rules = parse(await readFile(join(current.configDir, 'rule-pack.yaml'), 'utf8'))
  const config = { rules }
  return { currentVersionId: current.versionId, budget: resolveAgentBudget(config), configured: rules.agentSearch ?? null }
}

export async function saveAgentSearchConfig({ sourceConfigDir, storeDir, actor, expectedCurrentVersionId, budget }) {
  if (!actor?.trim()) throw fail('ACTOR_REQUIRED', 'actor is required')
  if (!budget || typeof budget !== 'object' || Array.isArray(budget)) throw fail('AGENT_BUDGET_OBJECT_REQUIRED', 'budget must be an object')
  const allowed = ['maxSearchRequests', 'maxDetailFetches', 'maxIterations', 'maxTokens', 'maxDurationSeconds', 'trackingShare', 'maxChildSpawns', 'maxConcurrentChildren', 'maxChildTokens']
  for (const key of Object.keys(budget)) if (!allowed.includes(key)) throw fail('AGENT_BUDGET_FIELD_INVALID', key)
  for (const [key, value] of Object.entries(budget)) if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (key === 'trackingShare' ? value > 100 : value < 1)) throw fail('AGENT_BUDGET_VALUE_INVALID', key)
  const resolved = resolveAgentBudget({ rules: { agentSearch: budget } }, budget)
  const current = await currentStore({ sourceConfigDir, storeDir })
  if (current.versionId !== expectedCurrentVersionId) throw fail('CONFIG_REVISION_CONFLICT', `expected ${expectedCurrentVersionId}, current is ${current.versionId}`)
  const rules = parse(await readFile(join(current.configDir, 'rule-pack.yaml'), 'utf8'))
  rules.agentSearch = resolved
  rules.version = typeof rules.version === 'number' ? rules.version + 1 : `${rules.version}-agent-budget`
  const version = await applyHumanConfigDocuments({ storeDir, actor, expectedCurrentVersionId, kind: 'human_agent_search_config', summary: '人工更新 Agent 检索预算', documents: { 'rule-pack.yaml': rules } })
  return { currentVersionId: version.versionId, budget: resolved, configured: resolved }
}
