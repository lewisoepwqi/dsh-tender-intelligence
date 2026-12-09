#!/usr/bin/env node
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import { loadConfig } from '../core/config.mjs'
import { openStore } from '../core/store.mjs'
import { runFixtureReplay } from '../core/runner.mjs'
import { runOnlineDiscovery } from '../core/online.mjs'
import { runLegacyExcelImport } from '../core/manual-import.mjs'
import { exportRunObserved } from '../core/metrics.mjs'
import { recordHumanDecision } from '../core/review-decisions.mjs'
import { buildCoverageReport } from '../core/coverage.mjs'
import { getDeliverable, listDeliverables, saveDeliverable } from '../core/deliverables.mjs'
import { runEvaluation } from '../core/eval/runner.mjs'
import {
  approveConfigProposal,
  getCurrentConfigVersion,
  listConfigVersions,
  rollbackConfigVersion,
  runConfigWizard,
} from '../core/config-proposals.mjs'
import { createInterface } from 'node:readline/promises'
import { errorInfo } from '../core/util.mjs'
import { parseOptions } from './options.mjs'

const execute = promisify(execFile)
const packageRoot = fileURLToPath(new URL('../../', import.meta.url))

function paths(args) {
  const defaultConfig = join(packageRoot, 'config/examples')
  const configDir = resolve(args['config-dir'] ?? process.env.TI_CONFIG_DIR ?? defaultConfig)
  const dataDir = resolve(args['data-dir'] ?? process.env.TI_DATA_HOME ?? join(homedir(), '.local', 'share', 'dsh-tender-intelligence'))
  const outputDir = resolve(args['output-dir'] ?? join(dataDir, 'exports'))
  return { configDir, dataDir, outputDir }
}

function print(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`)
}

async function localDecisionIdentity() {
  const principal = process.env.USER ?? process.env.USERNAME ?? 'local-operator'
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    return { channel: 'cli_command', identityAssurance: 'agent_capable_channel', authMethod: 'non_interactive', sessionPrincipal: principal }
  }
  const code = String(Math.floor(100000 + Math.random() * 900000))
  process.stdout.write(`本地人工确认码：${code}\n`)
  const reader = createInterface({ input: process.stdin, output: process.stdout })
  try {
    const answer = await reader.question('输入确认码以写入 verified_human 决定：')
    if (answer.trim() !== code) throw new Error('HUMAN_CONFIRMATION_FAILED')
  } finally {
    reader.close()
  }
  return { channel: 'cli_command', identityAssurance: 'verified_human', authMethod: 'local_operator', sessionPrincipal: principal }
}

async function canonicalFromWorkbook(task, args, dataDir) {
  if (args.canonical) return resolve(args.canonical)
  const python = args.python ?? process.env.TI_PYTHON ?? 'python3'
  const output = join(dataDir, 'imports', 'legacy-canonical.json')
  await execute(python, [join(packageRoot, 'tools/legacy_excel.py'), 'import', task.sourceWorkbook, output], { cwd: packageRoot, maxBuffer: 20 * 1024 * 1024 })
  return output
}

async function main() {
  const args = parseOptions(process.argv.slice(2))
  const command = args._[0]
  if (!command || args.help) {
    print({
      usage: [
        'dsh-tender-intelligence validate-config [--config-dir PATH]',
        'dsh-tender-intelligence run --task ID [--online] [--canonical PATH] [--config-dir PATH] [--data-dir PATH] [--output-dir PATH]',
        'dsh-tender-intelligence export --run-id ID [--output-dir PATH]',
        'dsh-tender-intelligence status [--data-dir PATH]',
        'dsh-tender-intelligence coverage [--run-id ID] [--data-dir PATH]',
        'dsh-tender-intelligence deliverables [--limit N] [--data-dir PATH]',
        'dsh-tender-intelligence deliverable-save --title TEXT --file PATH --refs project:ID,notice:ID --created-by NAME [--kind brief] [--deliverable-id ID] [--expected-version N] [--require-verified-human] [--data-dir PATH]',
        'dsh-tender-intelligence deliverable-get --deliverable-id ID [--version N] [--data-dir PATH]',
        'dsh-tender-intelligence reviews [--limit N] [--data-dir PATH]',
        'dsh-tender-intelligence configure [--store PATH] [--from CONFIG_DIR] [--data-dir PATH]',
        'dsh-tender-intelligence config current|versions|approve|rollback [--store PATH]',
        'dsh-tender-intelligence review-decide --review-item ID --decision resolve|dismiss|reopen|confirm_relevant|not_relevant|information_issue --decided-by NAME --rationale TEXT [--supersedes ID] [--data-dir PATH]  # 交互式 TTY 会要求输入确认码，写入 verified_human',
        'dsh-tender-intelligence eval run --dataset PATH [--split dev|holdout] [--mode replay|discovery|trace] [--out PATH] [--config-dir PATH]',
        'dsh-tender-intelligence sources [--config-dir PATH]',
      ],
      note: 'Online collection requires enabled task/source configuration. No scheduler is installed by this CLI.',
    })
    return
  }
  const { configDir, dataDir, outputDir } = paths(args)
  const configStore = resolve(args.store ?? join(dataDir, 'config-store'))
  if (command === 'configure') {
    const piped = []
    if (!process.stdin.isTTY) {
      const reader = createInterface({ input: process.stdin, output: process.stdout })
      for await (const line of reader) piped.push(line)
    }
    const rl = process.stdin.isTTY ? createInterface({ input: process.stdin, output: process.stdout }) : null
    try {
      const prompt = question => {
        if (piped.length) return Promise.resolve(piped.shift())
        if (rl) return rl.question(`${question}\n> `)
        throw new Error('WIZARD_INPUT_REQUIRED: provide answers through stdin or use a TTY')
      }
      const result = await runConfigWizard({
        sourceConfigDir: configDir,
        storeDir: configStore,
        actor: args.actor ?? process.env.USER ?? 'business-user',
        prompt,
        confirm: async ({ summary }) => {
          const answer = await prompt(`本次方案：${summary}\n确认应用并生成新配置版本？(y/N)`)
          return /^(y|yes)$/i.test(answer.trim())
        },
      })
      print(result.proposal.status === 'applied'
        ? { status: 'applied', versionId: result.proposal.targetVersionId, configDir: result.current.configDir, summary: result.proposal.summary }
        : { status: result.proposal.status, proposalId: result.proposal.proposalId, configDir: result.proposal.configDir, summary: result.proposal.summary })
    } finally {
      rl?.close()
    }
    return
  }
  if (command === 'config') {
    const action = args._[1]
    if (action === 'current') {
      print(await getCurrentConfigVersion(configStore))
      return
    }
    if (action === 'versions') {
      print(await listConfigVersions(configStore))
      return
    }
    if (action === 'approve') {
      if (!args.proposal || !args['approved-by'] || !args['expected-version']) throw new Error('MISSING_ARGUMENT: --proposal, --approved-by and --expected-version')
      print(await approveConfigProposal({ storeDir: configStore, proposalId: args.proposal, approvedBy: args['approved-by'], expectedCurrentVersionId: args['expected-version'] }))
      return
    }
    if (action === 'rollback') {
      if (!args.version || !args['requested-by'] || !args.rationale) throw new Error('MISSING_ARGUMENT: --version, --requested-by and --rationale')
      print(await rollbackConfigVersion({ storeDir: configStore, versionId: args.version, requestedBy: args['requested-by'], rationale: args.rationale }))
      return
    }
    throw new Error('CONFIG_COMMAND_INVALID: expected current, versions, approve or rollback')
  }
  if (command === 'eval') {
    if (args._[1] !== 'run') throw new Error('EVAL_COMMAND_INVALID: expected eval run')
    if (!args.dataset) throw new Error('MISSING_ARGUMENT: --dataset')
    const out = resolve(args.out ?? join(dataDir, 'eval'))
    const report = await runEvaluation({ datasetDir: resolve(args.dataset), split: args.split ?? 'dev', mode: args.mode ?? 'replay', outDir: out, workspaceRoot: packageRoot, configDir })
    print({ status: report.status, dataset: report.dataset, mode: report.mode, metrics: report.metrics, reports: { json: join(out, 'report.json'), markdown: join(out, 'report.md') } })
    return
  }
  const config = await loadConfig(configDir)
  if (command === 'validate-config') {
    print({ status: 'valid', configHash: config.configHash, sources: config.sources.size, tasks: config.tasks.size, outputProfiles: config.outputs.size, targetProfileVersion: config.targetProfiles.version, warnings: config.warnings })
    return
  }
  if (command === 'sources') {
    print([...config.sources.values()].map(source => ({ id: source.id, name: source.name, adapter: source.adapter, enabled: source.enabled, status: source.status ?? source.accessReview?.status, historicalReferenceCount: source.historicalReferenceCount })))
    return
  }
  const store = openStore(join(dataDir, 'intelligence.sqlite'), join(dataDir, 'snapshots'))
  try {
    if (command === 'status') {
      const tables = ['raw_documents', 'manual_records', 'projects', 'procurement_rounds', 'lots', 'notices', 'bid_records', 'match_results', 'review_items', 'export_records', 'collection_runs']
      print({
        counts: Object.fromEntries(tables.map(table => [table, store.count(table)])),
        recentRuns: store.db.prepare('SELECT run_id,task_id,status,started_at,finished_at,summary_json,metrics_json FROM collection_runs ORDER BY started_at DESC LIMIT 10').all().map(run => ({ ...run, summary: JSON.parse(run.summary_json), metrics: JSON.parse(run.metrics_json), summary_json: undefined, metrics_json: undefined })),
      })
      return
    }
    if (command === 'coverage') {
      print(buildCoverageReport({ store, config, runId: args['run-id'] ?? null }))
      return
    }
    if (command === 'deliverables') {
      print(listDeliverables({ store, limit: Number(args.limit ?? 20) }))
      return
    }
    if (command === 'deliverable-save') {
      for (const key of ['title', 'file', 'refs', 'created-by']) {
        if (!args[key]) throw new Error(`MISSING_ARGUMENT: --${key}`)
      }
      const contentMd = await readFile(resolve(args.file), 'utf8')
      const refs = String(args.refs).split(',').map(item => item.trim()).filter(Boolean)
      print(saveDeliverable({
        store,
        deliverableId: args['deliverable-id'] ?? null,
        title: args.title,
        kind: args.kind ?? 'brief',
        contentMd,
        refs,
        createdBy: args['created-by'],
        expectedVersion: args['expected-version'] == null ? null : Number(args['expected-version']),
        requireVerifiedHuman: args['require-verified-human'] === true,
      }))
      return
    }
    if (command === 'deliverable-get') {
      if (!args['deliverable-id']) throw new Error('MISSING_ARGUMENT: --deliverable-id')
      print(getDeliverable({ store, deliverableId: args['deliverable-id'], version: args.version ?? null }))
      return
    }
    if (command === 'reviews') {
      const limit = Math.min(100, Math.max(1, Number(args.limit ?? 20)))
      print(store.db.prepare("SELECT * FROM review_items WHERE status='open' ORDER BY created_at DESC LIMIT ?").all(limit).map(item => ({ ...item, details: JSON.parse(item.details_json), details_json: undefined })))
      return
    }
    if (command === 'review-decide') {
      for (const key of ['review-item', 'decision', 'decided-by', 'rationale']) {
        if (!args[key]) throw new Error(`MISSING_ARGUMENT: --${key}`)
      }
      const identity = await localDecisionIdentity()
      print(recordHumanDecision({ store, reviewItemId: args['review-item'], decision: args.decision, decidedBy: args['decided-by'], rationale: args.rationale, supersedesId: args.supersedes ?? null, ...identity }))
      return
    }
    if (command === 'export') {
      if (!args['run-id']) throw new Error('MISSING_ARGUMENT: --run-id')
      print(exportRunObserved({ store, config, runId: args['run-id'], outputDir }))
      return
    }
    if (command !== 'run') throw new Error(`UNKNOWN_COMMAND: ${command}`)
    const task = config.tasks.get(args.task)
    if (!task) throw new Error(`TASK_NOT_FOUND: ${args.task}`)
    let result
    if (task.type === 'fixture_replay') result = await runFixtureReplay({ store, config, task, workspaceRoot: packageRoot })
    else if (task.type === 'online_discovery') {
      if (!args.online) throw new Error('ONLINE_CONFIRMATION_REQUIRED: pass --online after reviewing enabled sources')
      result = await runOnlineDiscovery({ store, config, task })
    } else if (task.type === 'legacy_excel_import') result = await runLegacyExcelImport({ store, config, task, canonicalPath: await canonicalFromWorkbook(task, args, dataDir) })
    else throw new Error(`TASK_TYPE_NOT_IMPLEMENTED: ${task.type}`)
    const exports = exportRunObserved({ store, config, runId: result.runId, outputDir })
    print({ ...result, exports })
    if (result.summary.status === 'failed') process.exitCode = 1
    else if (result.summary.status === 'completed_with_errors') process.exitCode = 2
  } finally {
    store.close()
  }
}

main().catch(error => {
  process.stderr.write(`${JSON.stringify(errorInfo(error), null, 2)}\n`)
  process.exitCode = 1
})
