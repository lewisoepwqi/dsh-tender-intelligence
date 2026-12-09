import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { loadConfig } from '../config.mjs'
import { openStore } from '../store.mjs'
import { runFixtureReplay } from '../runner.mjs'
import { parseDocument } from '../parsers/index.mjs'
import { exportRunObserved } from '../metrics.mjs'
import { atomicWriteSync, ensureDirectory, normalizeWhitespace } from '../util.mjs'
import { loadDataset } from './dataset.mjs'
import { measured, notApplicable, notEvaluated, renderMarkdownReport, scenarioCoverage, unknown } from './report.mjs'

const packageRoot = fileURLToPath(new URL('../../../', import.meta.url))
const sha256 = content => createHash('sha256').update(content).digest('hex')

function codeHash(directory) {
  const files = []
  const walk = current => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (entry.isFile()) files.push(path)
    }
  }
  walk(directory)
  files.sort()
  const hash = createHash('sha256')
  for (const file of files) {
    hash.update(relative(directory, file))
    hash.update('\0')
    hash.update(readFileSync(file))
    hash.update('\0')
  }
  return hash.digest('hex')
}

function baseReport({ dataset, split, mode, config, packageJson, samples }) {
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    dataset: {
      id: dataset.manifest.datasetId,
      version: dataset.manifest.datasetVersion,
      manifestHash: dataset.manifestHash,
      labelSchemaVersion: dataset.manifest.labelSchemaVersion,
      split,
      sampleCount: samples.length,
      attemptedCount: 0,
      holdoutSampleCount: dataset.samples.filter(sample => sample.split === 'holdout').length,
    },
    code: {
      packageVersion: packageJson.version,
      codeHash: codeHash(join(packageRoot, 'src')),
      nodeVersion: process.version,
      dshVersion: process.env.DSH_VERSION ?? null,
      dshDeclaredRange: packageJson.engines?.dsh ?? null,
    },
    config: {
      configHash: config.configHash,
      targetProfileVersion: config.targetProfiles.version,
      rulePackVersion: config.rules.version,
    },
    mode,
    status: 'not_evaluated',
    metrics: {},
    samples: [],
    scenarioCoverage: scenarioCoverage(samples),
    warnings: [],
  }
}

function emptyMetrics(reason) {
  return {
    acquisition: {
      successRate: notEvaluated(reason),
      sourceFailureRate: notEvaluated(reason),
      originalSourceVerificationRate: notEvaluated(reason),
    },
    extraction: {
      fieldAccuracy: notEvaluated(reason),
      moneySemanticAccuracy: notEvaluated(reason),
      lotSplitAccuracy: notEvaluated(reason),
    },
    deduplication: {
      accuracy: notEvaluated(reason),
      falseMergeCount: notEvaluated(reason),
      duplicateOutputCount: notEvaluated(reason),
    },
    matching: {
      precision: notEvaluated(reason),
      recall: notEvaluated(reason),
      lotMatchAccuracy: notEvaluated(reason),
    },
    output: {
      excelContractPassRate: notApplicable('replay evaluation does not invoke the Excel adapter'),
      dictionaryRulePassRate: notApplicable('replay evaluation does not invoke the Excel adapter'),
      humanReviewRatio: notEvaluated(reason),
    },
    reliability: {
      idempotencyRate: notEvaluated(reason),
      interruptionRecovery: notEvaluated(reason),
      taskSuccessRate: notEvaluated(reason),
      outputConsistencyRate: notEvaluated(reason),
    },
    cost: {
      durationMs: notEvaluated(reason),
      modelCostCny: unknown('not_exposed_by_dsh_tool_result'),
      searchCostCny: unknown('not_exposed_by_dsh_tool_result'),
    },
  }
}

function sourceForSample(config, sample) {
  if (sample.adapter) return config.sources.get(sample.adapter)
  const path = sample.snapshotPath?.toLowerCase() ?? ''
  const adapter = path.includes('ccgp') ? 'ccgp' : path.includes('csg') ? 'csg' : null
  return adapter ? [...config.sources.values()].find(source => source.adapter === adapter) : null
}

async function preflightDiscovery({ dataset, samples, config, workspaceRoot }) {
  const warnings = []
  const violations = []
  const keywords = [...config.tasks.values()]
    .filter(task => task.type === 'online_discovery')
    .flatMap(task => task.keywords ?? [])
  const results = []
  for (const sample of samples) {
    if (!sample.snapshotPath) {
      results.push({ sampleId: sample.sampleId, origin: sample.origin, status: 'not_evaluated', reason: 'no replayable snapshot' })
      continue
    }
    const source = sourceForSample(config, sample)
    if (!source) {
      warnings.push({ code: 'EVAL_SOURCE_NOT_CONFIGURED', message: `${sample.sampleId}: no configured adapter for preflight parsing` })
      results.push({ sampleId: sample.sampleId, origin: sample.origin, status: 'not_evaluated', reason: 'source adapter unavailable' })
      continue
    }
    try {
      const html = await readFile(resolve(workspaceRoot, sample.snapshotPath), 'utf8')
      const parsed = parseDocument({ source, url: sample.url, finalUrl: sample.url, html, retrievedAt: sample.retrievedAt, httpStatus: 200, contentType: 'text/html', headers: {} })
      const notice = parsed.notice
      const prohibited = [sample.title, sample.projectNumber, notice?.projectName, notice?.projectNumber, notice?.buyerName]
        .filter(value => typeof value === 'string' && normalizeWhitespace(value).length >= 4)
        .map(value => normalizeWhitespace(value).toLocaleLowerCase('zh-CN'))
      for (const keyword of keywords) {
        const normalizedKeyword = normalizeWhitespace(keyword).toLocaleLowerCase('zh-CN')
        if (prohibited.some(value => normalizedKeyword.includes(value))) {
          violations.push({ sampleId: sample.sampleId, keyword, reason: 'search prompt contains an evaluation project name, number or buyer' })
        }
      }
      results.push({ sampleId: sample.sampleId, origin: sample.origin, status: violations.some(item => item.sampleId === sample.sampleId) ? 'invalid_prompt' : 'preflight_passed' })
    } catch (error) {
      warnings.push({ code: 'EVAL_SAMPLE_PARSE_FAILED', message: `${sample.sampleId}: ${error.message}` })
      results.push({ sampleId: sample.sampleId, origin: sample.origin, status: 'not_evaluated', reason: error.message })
    }
  }
  for (const violation of violations) warnings.push({ code: 'EVAL_PROMPT_CONSTRAINT_VIOLATION', message: `${violation.sampleId}: ${JSON.stringify(violation.keyword)} ${violation.reason}` })
  const metrics = emptyMetrics('discovery mode performs preflight only; no network discovery or human labels')
  metrics.discovery = {
    promptConstraint: measured(violations.length === 0, samples.length, 'configured online keywords checked against parsed evaluation project identities'),
    recall: notEvaluated('network discovery is not executed in the P1 framework'),
  }
  return { status: violations.length ? 'invalid' : 'not_evaluated', metrics, results, warnings }
}

function evaluationTask(config, sample) {
  const targetProfiles = [...new Set([config.targetProfiles.version, ...config.targetProfiles.profiles.map(profile => profile.id)])]
  return {
    id: `eval-${sample.sampleId}`,
    type: 'fixture_replay',
    enabled: true,
    fixtures: [sample.snapshotPath],
    targetProfiles,
    outputProfiles: ['generic-jsonl', 'collection-report-md', 'daily-opportunities-md'],
    maxDurationSeconds: 120,
  }
}

async function businessOutputHashes(operations) {
  const entries = []
  for (const operation of operations.filter(item => item.adapter !== 'markdown_run_report')) {
    const content = await readFile(operation.path)
    entries.push([`${operation.outputProfileId}:${operation.entityType}:${operation.entityId}`, sha256(content)])
  }
  entries.sort(([left], [right]) => left.localeCompare(right))
  return entries
}

function sameEntries(left, right) {
  return JSON.stringify(left) === JSON.stringify(right)
}

function crashRun(databasePath, snapshotDirectory) {
  const storeUrl = new URL('../store.mjs', import.meta.url).href
  const script = `
    import { openStore } from ${JSON.stringify(storeUrl)}
    const store = openStore(${JSON.stringify(databasePath)}, ${JSON.stringify(snapshotDirectory)})
    store.startRun({ taskId: 'eval-interruption', configHash: 'evaluation-fault-injection' })
    process.kill(process.pid, 'SIGKILL')
  `
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: 'ignore' })
    child.on('error', reject)
    child.on('exit', (code, signal) => {
      if (signal === 'SIGKILL') resolvePromise()
      else reject(new Error(`EVAL_CRASH_INJECTION_FAILED: expected SIGKILL, received ${signal ?? code}`))
    })
  })
}

async function replayEvaluation({ dataset, samples, config, workspaceRoot }) {
  const tempDir = await mkdtemp(join(tmpdir(), 'ti-eval-run-'))
  const databasePath = join(tempDir, 'evaluation.sqlite')
  const snapshotDirectory = join(tempDir, 'snapshots')
  const outputDir = join(tempDir, 'outputs')
  let store = openStore(databasePath, snapshotDirectory)
  const results = []
  const durations = []
  let totalMatches = 0
  let reviewRequiredMatches = 0
  let duplicateOutputCount = 0
  try {
    for (const sample of samples) {
      if (!sample.snapshotPath) {
        results.push({ sampleId: sample.sampleId, origin: sample.origin, status: 'not_evaluated', reason: 'legacy development material is not replayed or treated as truth' })
        continue
      }
      const task = evaluationTask(config, sample)
      try {
        const first = await runFixtureReplay({ store, config, task, workspaceRoot })
        const second = await runFixtureReplay({ store, config, task, workspaceRoot })
        const firstExports = exportRunObserved({ store, config, runId: first.runId, outputDir })
        const secondExports = exportRunObserved({ store, config, runId: second.runId, outputDir })
        const firstHashes = await businessOutputHashes(firstExports)
        const secondHashes = await businessOutputHashes(secondExports)
        const keys = firstExports.map(operation => `${operation.outputProfileId}:${operation.entityType}:${operation.entityId}`)
        duplicateOutputCount += keys.length - new Set(keys).size
        const matches = store.db.prepare('SELECT review_required FROM match_run_results WHERE run_id=?').all(first.runId)
        totalMatches += matches.length
        reviewRequiredMatches += matches.filter(match => match.review_required === 1).length
        durations.push(JSON.parse(store.get('collection_runs', 'run_id', first.runId).metrics_json).durationMs ?? 0)
        durations.push(JSON.parse(store.get('collection_runs', 'run_id', second.runId).metrics_json).durationMs ?? 0)
        results.push({
          sampleId: sample.sampleId,
          origin: sample.origin,
          status: first.summary.status,
          runId: first.runId,
          secondRunId: second.runId,
          documentsSucceeded: first.summary.documentsSucceeded,
          documentsFailed: first.summary.documentsFailed,
          rawDocumentsNew: first.summary.rawDocumentsNew,
          businessRecordsNew: first.summary.newBusinessRecords,
          secondRunRawDocumentsNew: second.summary.rawDocumentsNew,
          secondRunBusinessRecordsNew: second.summary.newBusinessRecords,
          idempotent: second.summary.rawDocumentsNew === 0 && second.summary.discoveryCandidatesNew === 0 && second.summary.newBusinessRecords === 0,
          outputConsistency: sameEntries(firstHashes, secondHashes),
        })
      } catch (error) {
        results.push({ sampleId: sample.sampleId, origin: sample.origin, status: 'failed', error: error.message })
      }
    }

    store.close()
    await crashRun(databasePath, snapshotDirectory)
    store = openStore(databasePath, snapshotDirectory)
    const interrupted = store.db.prepare("SELECT * FROM collection_runs WHERE task_id='eval-interruption'").get()
    const recoverySample = samples.find(sample => sample.snapshotPath)
    const rerun = recoverySample ? await runFixtureReplay({ store, config, task: evaluationTask(config, recoverySample), workspaceRoot }) : null
    const interruptionRecovery = interrupted?.status === 'interrupted' && rerun?.summary.status === 'completed'

    const attempted = results.filter(result => ['completed', 'completed_with_errors', 'failed'].includes(result.status))
    const successful = attempted.filter(result => result.status === 'completed' && result.documentsSucceeded === 1)
    const realPublic = samples.filter(sample => sample.origin === 'real_public' && sample.snapshotPath)
    const reason = 'no human_confirmed labels in this dataset version'
    const metrics = emptyMetrics(reason)
    metrics.acquisition = {
      successRate: measured(attempted.length ? successful.length / attempted.length : null, attempted.length, 'offline fixture replay: one document per attempted sample'),
      sourceFailureRate: measured(attempted.length ? attempted.filter(result => result.documentsFailed > 0 || result.status === 'failed').length / attempted.length : null, attempted.length, 'sample runs with fetch/parse/ingest failure'),
      originalSourceVerificationRate: measured(realPublic.length ? 1 : null, realPublic.length, 'manifest SHA-256 verified offline; not a live HTTP check'),
    }
    metrics.deduplication.duplicateOutputCount = measured(duplicateOutputCount, attempted.length, 'duplicate profile/entity keys in first-run export operations')
    metrics.output.humanReviewRatio = measured(totalMatches ? reviewRequiredMatches / totalMatches : null, totalMatches, 'match_run_results.review_required for first runs')
    metrics.reliability = {
      idempotencyRate: measured(attempted.length ? attempted.filter(result => result.idempotent).length / attempted.length : null, attempted.length, 'second replay added no raw documents, candidates or business records'),
      interruptionRecovery: measured(interruptionRecovery, 1, 'child process SIGKILL followed by reopen and successful rerun'),
      taskSuccessRate: measured(attempted.length ? attempted.filter(result => result.status === 'completed').length / attempted.length : null, attempted.length, 'sample task status'),
      outputConsistencyRate: measured(attempted.length ? attempted.filter(result => result.outputConsistency).length / attempted.length : null, attempted.length, 'business export content hashes excluding run-specific Markdown reports'),
    }
    metrics.cost.durationMs = measured(durations.reduce((total, value) => total + value, 0), durations.length, 'sum of first and second replay run durations')
    const status = attempted.length === 0 ? 'not_evaluated' : successful.length === attempted.length ? 'completed' : successful.length === 0 ? 'failed' : 'completed_with_errors'
    return { status, metrics, results, warnings: [], attemptedCount: attempted.length }
  } finally {
    store.close()
    await rm(tempDir, { recursive: true, force: true })
  }
}

export async function runEvaluation({ datasetDir, split = 'dev', mode = 'replay', outDir, workspaceRoot = packageRoot, configDir = join(packageRoot, 'config/examples') }) {
  if (!['dev', 'holdout'].includes(split)) throw new Error('EVAL_SPLIT_INVALID: split must be dev or holdout')
  if (!['replay', 'discovery', 'trace'].includes(mode)) throw new Error('EVAL_MODE_INVALID: mode must be replay, discovery or trace')
  const dataset = await loadDataset({ datasetDir, workspaceRoot })
  const config = await loadConfig(configDir)
  const packageJson = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'))
  const samples = dataset.samples.filter(sample => sample.split === split)
  const report = baseReport({ dataset, split, mode, config, packageJson, samples })
  if (dataset.samples.filter(sample => sample.split === 'holdout').length === 0) {
    report.warnings.push({ code: 'HOLDOUT_EMPTY', message: '独立评估集为空；开发集结果不得解释为独立评估结论。' })
  }
  if (samples.length === 0) {
    report.metrics = emptyMetrics(`split ${split} contains no samples`)
    report.samples = []
  } else if (mode === 'replay') {
    const result = await replayEvaluation({ dataset, samples, config, workspaceRoot })
    Object.assign(report, result)
    report.samples = result.results
    report.dataset.attemptedCount = result.attemptedCount ?? result.results.filter(item => ['completed', 'completed_with_errors', 'failed'].includes(item.status)).length
    report.scenarioCoverage.duplicate_execution = { status: 'covered_by_runner', sampleIds: [], basis: 'every replayable sample is executed twice' }
    report.scenarioCoverage.interruption_recovery = { status: 'covered_by_runner', sampleIds: [], basis: 'child process SIGKILL, reopen and rerun' }
  } else if (mode === 'discovery') {
    const result = await preflightDiscovery({ dataset, samples, config, workspaceRoot })
    Object.assign(report, result)
    report.samples = result.results
    report.dataset.attemptedCount = 0
  } else {
    report.metrics = emptyMetrics('known-title trace is not executed in the P1 framework')
    report.metrics.trace = {
      knownTitleInput: notApplicable('trace mode requires a separately supplied known title or identifier'),
      originalSourceVerificationRate: notEvaluated('no online trace was performed'),
    }
    report.samples = samples.map(sample => ({ sampleId: sample.sampleId, origin: sample.origin, status: 'not_evaluated', reason: 'trace mode is a framework placeholder; no network request was made' }))
    report.dataset.attemptedCount = 0
  }
  ensureDirectory(outDir)
  atomicWriteSync(join(outDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`)
  atomicWriteSync(join(outDir, 'report.md'), renderMarkdownReport(report))
  return report
}
