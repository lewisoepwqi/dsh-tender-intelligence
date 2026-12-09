// Thin DSH adapter: one activation per delegation, caller delivery, usage
// collected from the child's assistant messages.
const USAGE_FIELDS = ['inputTokens', 'outputTokens', 'totalTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens']

function addUsage(target, usage) {
  for (const field of USAGE_FIELDS) if (Number.isFinite(Number(usage?.[field]))) target[field] = (target[field] ?? 0) + Number(usage[field])
  return target
}

export function createSubagentDispatch(ctx, { provider = 'spawn', roleLabels = {} } = {}) {
  if (!ctx?.subagents?.startActivation) throw Object.assign(new Error('SUBAGENTS_UNAVAILABLE: ctx.subagents is not available'), { code: 'SUBAGENTS_UNAVAILABLE' })
  return async ({ role, preset, prompt, outputSchema, maxTokens, signal, parent }) => {
    if (!parent) throw Object.assign(new Error('DELEGATION_PARENT_REQUIRED: exec.agent is required'), { code: 'DELEGATION_PARENT_REQUIRED' })
    const buffers = new Map()
    const off = ctx.on('session/event', (session, event) => {
      if (event?.type !== 'assistant/message') return
      const usage = event?.data?.usage ?? event?.data?.message?.usage ?? event?.usage
      if (!usage) return
      const id = session?.id
      if (!id) return
      const entry = buffers.get(id) ?? { messages: 0, usage: {} }
      entry.messages += 1
      addUsage(entry.usage, usage)
      buffers.set(id, entry)
    })
    try {
      const activation = await ctx.subagents.startActivation({
        provider,
        label: roleLabels[role] ?? `tender ${role}`,
        prompt: [{ type: 'text', text: prompt }],
        parent,
        signal,
        delivery: 'caller',
        agentPreset: preset,
        maxDepth: 1,
        outputSchema,
        ...(maxTokens ? { agentOptions: { maxTokens } } : {}),
      })
      const result = activation.result.then(settled => {
        const collected = buffers.get(activation.childId)
        return { ...settled, usage: collected ? { ...collected.usage, messages: collected.messages } : null }
      })
      return {
        childId: activation.childId,
        result,
        dispose: async () => { off?.(); await activation.dispose() },
      }
    } catch (error) {
      off?.()
      throw error
    }
  }
}
