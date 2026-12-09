import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export const name = 'ti-p0-probe'
export const inject = ['tools', 'skills', 'subagents', 'llm']

const evidence = (evidencePath, value) => {
  const path = resolve(evidencePath)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
}

export async function apply(ctx, config = {}) {
  const evidencePath = config.evidencePath ?? './.runtime/evidence/p0-headless.json'
  const report = {
    schemaVersion: 1,
    probe: 'dsh-headless-runtime',
    observedAt: new Date().toISOString(),
    node: process.version,
    tool: {},
    hook: {},
    skill: {},
    persistence: {},
    services: {
      subagents: Boolean(ctx.subagents),
      llm: Boolean(ctx.llm),
      schedule: Boolean(ctx.get?.('schedule')),
    },
    modelCall: {
      status: process.env.DEEPSEEK_API_KEY ? 'not_exercised_by_this_probe' : 'blocked_missing_DEEPSEEK_API_KEY',
    },
  }

  const db = new DatabaseSync(':memory:')
  try {
    db.exec('PRAGMA foreign_keys=ON; CREATE TABLE probe(id TEXT PRIMARY KEY, value TEXT NOT NULL);')
    db.prepare('INSERT INTO probe(id, value) VALUES (?, ?)').run('p0', 'ok')
    report.persistence = { status: 'passed', row: db.prepare('SELECT * FROM probe WHERE id = ?').get('p0') }
  } finally {
    db.close()
  }

  ctx.on('tools/pre-execute', async (exec, next) => {
    report.hook = { status: 'passed', event: 'tools/pre-execute', tool: exec.name }
    return next()
  })

  ctx.tools.register({
    name: 'ti_p0_echo',
    description: 'P0 compatibility probe; returns the supplied message.',
    parameters: {
      type: 'object',
      properties: { message: { type: 'string' } },
      required: ['message'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: { echo: { type: 'string' } },
        required: ['echo'],
        additionalProperties: false,
      },
      render: (_args, value) => [{ type: 'text', text: value.echo }],
    },
    async execute(args) {
      return { echo: args.message }
    },
  })
  report.tool.registered = ctx.tools.schemas().some(schema => schema.name === 'ti_p0_echo')
  const result = await ctx.tools.execute({
    calls: [{ type: 'tool-call', id: 'p0-tool-call', name: 'ti_p0_echo', arguments: JSON.stringify({ message: 'runtime-ok' }) }],
    signal: new AbortController().signal,
  })
  report.tool.status = result.results[0]?.result.isError ? 'failed' : 'passed'
  report.tool.result = result.results[0]?.result

  ctx.skills.register({
    name: 'ti-p0-probe',
    description: 'P0 compatibility probe skill.',
    source: 'runtime',
    content: '# P0 probe\nReturn only the text PROBE_SKILL_OK.',
  })
  const loadedSkill = await ctx.skills.get('ti-p0-probe', { cwd: process.cwd() })
  report.skill = {
    status: loadedSkill?.content.includes('PROBE_SKILL_OK') ? 'passed' : 'failed',
    name: loadedSkill?.name,
    provider: loadedSkill?.provider,
  }

  evidence(evidencePath, report)
}
