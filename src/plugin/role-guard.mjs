// Role isolation for delegated tender subagents.
//
// A preset is necessary but not sufficient: host tools can leak into a child
// agent. This module adds the third layer from ADR-0009: a fail-closed
// allowlist guard plus ctx.tools.restrict() where the host supports it.
//
// The searcher / extractor / reviewer roles only return structured output.
// They never need files, shells, web access or the tender business tools.

export const DANGEROUS_TOOLS = Object.freeze([
  'bash', 'edit', 'write', 'read', 'read_image', 'glob', 'grep',
  'web_search', 'web_fetch', 'fetch', 'http',
  'job_run', 'job_output', 'job_kill', 'job_list',
  'tool-subagent', 'subagent', 'subagent_fork', 'workflow',
  'tender_sources', 'tender_status', 'tender_run', 'tender_import_snapshot',
  'tender_review_list', 'tender_semantic_review', 'tender_search_start',
  'tender_search_source', 'tender_search_finish', 'tender_search_status',
  'tender_run_query', 'tender_fetch_page', 'tender_submit_extraction',
  'tender_propose_profile', 'tender_propose_source', 'tender_track_queue',
  'tender_coverage', 'tender_deliverable_save', 'tender_deliverable_list', 'tender_deliverable_get',
])

export const ALLOWED_BY_MODE = Object.freeze({
  searcher: Object.freeze(['structured_output']),
  extractor: Object.freeze(['structured_output']),
  reviewer: Object.freeze(['structured_output']),
})

const fail = (code, message, info = {}) => Object.assign(new Error(`${code}: ${message}`), { code, info })

export function createRoleGuard({ mode, allowed = ALLOWED_BY_MODE[mode] ?? [], onDenied } = {}) {
  const denied = []
  const guardFn = execution => {
    const name = execution?.name
    if (typeof name !== 'string' || name.length === 0) {
      return { reason: `role=${mode} 拒绝匿名工具调用`, info: { code: 'UNAUTHORIZED', name: 'RoleToolDenied' } }
    }
    if (allowed.includes(name)) return undefined
    denied.push(name)
    if (onDenied) onDenied(name)
    return {
      reason: `role=${mode} 不允许调用工具 "${name}"（allowlist）`,
      info: { code: 'UNAUTHORIZED', name: 'RoleToolDenied' },
    }
  }
  return { guardFn, getDenied: () => [...denied] }
}

export function registryToolNames(ctx, agent) {
  const names = new Set()
  try {
    const schemas = ctx.tools.schemas?.(agent)
    const list = Array.isArray(schemas) ? schemas : (schemas ? Object.keys(schemas) : [])
    for (const item of list) names.add(typeof item === 'string' ? item : (item?.name ?? item?.id))
  } catch { /* fall through */ }
  try {
    const list = ctx.tools.list?.(agent) ?? []
    for (const item of list) names.add(typeof item === 'string' ? item : (item?.name ?? item?.id))
  } catch { /* fall through */ }
  return { names: [...names].filter(Boolean), enumerated: names.size > 0 }
}

export function enumerateVisibleTools(ctx, agent, fallbackCandidates = []) {
  const { names, enumerated } = registryToolNames(ctx, agent)
  const candidates = enumerated ? names : fallbackCandidates
  const tools = []
  for (const name of candidates) {
    try { if (ctx.tools.get(name, agent)) tools.push(name) } catch { /* not in this scope */ }
  }
  return { tools, enumerated }
}

/**
 * Install both defense layers for a delegated role.
 * Returns a disposer; callers own its lifecycle.
 */
export function installRoleGuard(ctx, mode) {
  const allowed = ALLOWED_BY_MODE[mode]
  if (!allowed) throw fail('ROLE_MODE_INVALID', `unknown role mode ${mode}`)
  const disposers = []
  const register = disposer => { if (typeof disposer === 'function') disposers.push(disposer) }
  const derivedDeny = DANGEROUS_TOOLS.filter(name => !allowed.includes(name))

  try {
    register(ctx.tools.restrict?.({ deny: derivedDeny }))
  } catch (error) {
    // Older hosts reject unknown names in a deny list. Retry with the names
    // the host actually knows; the allowlist guard below remains authoritative.
    const known = /known global tools: ([\s\S]+)$/.exec(String(error?.message ?? ''))?.[1]
      ?.split(',').map(name => name.trim()).filter(Boolean) ?? []
    const deny = derivedDeny.filter(name => known.includes(name))
    if (deny.length > 0) {
      try { register(ctx.tools.restrict?.({ deny })) } catch { /* guard remains */ }
    }
  }

  const { guardFn, getDenied } = createRoleGuard({ mode, allowed })
  const disposeGuard = ctx.tools.guard?.(execution => {
    // Structured output is provided by the subagent provider rather than the
    // preset's plugin list; allow it without opening any other host tool.
    if (execution?.name === 'structured_output' && execution.agent) {
      try {
        if (!ctx.tools.get?.('structured_output') && ctx.tools.get?.('structured_output', execution.agent)) return undefined
      } catch { /* fall through to the guard */ }
    }
    return guardFn(execution)
  })
  if (typeof disposeGuard !== 'function') throw fail('ISOLATION_UNAVAILABLE', 'ctx.tools.guard is unavailable')
  disposers.push(disposeGuard)

  return {
    getDenied,
    dispose: () => {
      for (const dispose of disposers.reverse()) {
        try { dispose() } catch { /* disposal must not break the host */ }
      }
    },
  }
}
