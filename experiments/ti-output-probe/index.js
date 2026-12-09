import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const name = 'ti-output-probe'
export const inject = ['tools', 'skills', 'subagents', 'llm']

export async function apply(ctx, config) {
  const names = ['tender_sources', 'tender_status', 'tender_review_list']
  const result = await ctx.tools.execute({
    calls: names.map((name, index) => ({ type: 'tool-call', id: `output-probe-${index}`, name, arguments: '{}' })),
    signal: new AbortController().signal,
  })
  const checks = result.results.map((item, index) => {
    const message = item.result.content?.find(content => content.type === 'text')?.text
    let parsed
    try { parsed = JSON.parse(message) } catch { parsed = null }
    return {
      tool: names[index],
      isError: item.result.isError,
      losslessJsonParsed: parsed !== null,
      sourceCount: parsed?.sources?.length,
      reviewCount: parsed?.items?.length,
      rawResultExcerpt: item.result.isError ? message?.slice(0, 500) : undefined,
    }
  })
  const evidence = { schemaVersion: 1, observedAt: new Date().toISOString(), checks, allPassed: checks.every(check => !check.isError && check.losslessJsonParsed) }
  mkdirSync(dirname(config.evidencePath), { recursive: true })
  writeFileSync(config.evidencePath, `${JSON.stringify(evidence, null, 2)}\n`, { mode: 0o600 })
  if (!evidence.allPassed) throw new Error(`Output probe failed: ${JSON.stringify(checks)}`)
}
