import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const name = 'ti-runtime-probe'
export const inject = ['tools', 'skills', 'subagents', 'llm']

export async function apply(ctx, config) {
  const result = await ctx.tools.execute({
    calls: [{ type: 'tool-call', id: 'ti-fixture', name: 'tender_run', arguments: JSON.stringify({ taskId: 'public-fixture-smoke' }) }],
    signal: new AbortController().signal,
  })
  const toolResult = result.results[0]?.result
  if (!toolResult || toolResult.isError) throw new Error(`tender_run failed: ${JSON.stringify(toolResult)}`)
  const skill = await ctx.skills.get('tender-intelligence', { cwd: process.cwd() })
  const value = toolResult.value
  const evidence = {
    schemaVersion: 1,
    observedAt: new Date().toISOString(),
    tool: 'tender_run',
    isError: toolResult.isError,
    runStatus: value.summary?.status,
    documentsSucceeded: value.summary?.documentsSucceeded,
    projectsNew: value.summary?.projectsNew,
    noticesNew: value.summary?.noticesNew,
    lotsNew: value.summary?.lotsNew,
    exportCount: value.exports?.length,
    skillLoaded: skill?.name === 'tender-intelligence',
    modelCallRequiredForProbe: false,
  }
  mkdirSync(dirname(config.evidencePath), { recursive: true })
  writeFileSync(config.evidencePath, `${JSON.stringify(evidence, null, 2)}\n`, { mode: 0o600 })
}
