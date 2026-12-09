import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFile, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { parse, stringify } from 'yaml'
import { loadDataset } from '../src/core/eval/dataset.mjs'
import { runEvaluation } from '../src/core/eval/runner.mjs'

const root = new URL('../', import.meta.url).pathname
const datasetDir = join(root, 'eval/datasets/tender-eval-v1')
const execute = promisify(execFile)

async function syntheticDataset(samples) {
  const dir = await mkdtemp(join(tmpdir(), 'ti-eval-synthetic-'))
  await writeFile(join(dir, 'manifest.json'), JSON.stringify({
    schemaVersion: 1,
    datasetId: 'synthetic-eval',
    datasetVersion: 'test-1',
    labelSchemaVersion: 'labels-v1',
    samples,
  }, null, 2))
  return dir
}

function sample(overrides = {}) {
  return {
    sampleId: 'synthetic-one',
    origin: 'real_public',
    split: 'dev',
    url: 'https://www.ccgp.gov.cn/cggg/dfgg/cjgg/202612/t20261209_27842628.htm',
    retrievedAt: '2026-12-09T01:32:16.238615+00:00',
    sha256: 'cd4c3d94fd0c70c84b1c606b3b9e7966b27f4aa5171f521fdfadb2fe062d52b8',
    snapshotPath: 'fixtures/public/ccgp-award-example.html',
    access: 'public_no_login',
    scenarios: ['ordinary_project'],
    labelStatus: 'unlabeled',
    labelsPath: null,
    ...overrides,
  }
}

test('the versioned dataset loads with a stable manifest hash', async () => {
  const first = await loadDataset({ datasetDir, workspaceRoot: root })
  const second = await loadDataset({ datasetDir, workspaceRoot: root })
  assert.equal(first.manifest.datasetId, 'tender-eval-v1')
  assert.equal(first.manifestHash, second.manifestHash)
  assert.match(first.manifestHash, /^[a-f0-9]{64}$/)
  assert.equal(first.samples.length, 6)
  assert.equal(first.samples.filter(item => item.split === 'holdout').length, 0)
  assert.equal(first.samples.filter(item => item.origin === 'legacy_unverified').length, 1)
})

test('dataset validation rejects duplicate ids, split overlap and hash mismatches', async () => {
  const duplicate = await syntheticDataset([sample(), sample()])
  await assert.rejects(() => loadDataset({ datasetDir: duplicate, workspaceRoot: root }), /DUPLICATE_SAMPLE_ID/)
  const overlap = await syntheticDataset([sample(), sample({ sampleId: 'synthetic-two', split: 'holdout' })])
  await assert.rejects(() => loadDataset({ datasetDir: overlap, workspaceRoot: root }), /SPLIT_OVERLAP/)
  const mismatch = await syntheticDataset([sample({ sha256: '0'.repeat(64) })])
  await assert.rejects(() => loadDataset({ datasetDir: mismatch, workspaceRoot: root }), /SNAPSHOT_HASH_MISMATCH/)
})

test('synthetic samples and labels cannot be silently misclassified', async () => {
  const mislabeled = await syntheticDataset([sample({ sampleId: 'not-synthetic', origin: 'synthetic', access: 'public_no_login' })])
  await assert.rejects(() => loadDataset({ datasetDir: mislabeled, workspaceRoot: root }), /SYNTHETIC_SAMPLE/)
  const noLabelFile = await syntheticDataset([sample({ labelStatus: 'human_confirmed', labelsPath: null })])
  await assert.rejects(() => loadDataset({ datasetDir: noLabelFile, workspaceRoot: root }), /LABEL_PATH_REQUIRED/)
  const legacyHoldout = await syntheticDataset([sample({ sampleId: 'legacy-one', origin: 'legacy_unverified', split: 'holdout', snapshotPath: null, access: 'user_provided' })])
  await assert.rejects(() => loadDataset({ datasetDir: legacyHoldout, workspaceRoot: root }), /LEGACY_UNVERIFIED_DEV_ONLY/)
})

test('replay evaluation writes JSON and Markdown with measured engineering metrics and unevaluated business metrics', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'ti-eval-report-'))
  const report = await runEvaluation({ datasetDir, split: 'dev', mode: 'replay', outDir, workspaceRoot: root, configDir: join(root, 'config/examples') })
  assert.equal(report.status, 'completed')
  assert.equal(report.dataset.sampleCount, 6)
  assert.equal(report.dataset.attemptedCount, 5)
  assert.match(report.code.codeHash, /^[a-f0-9]{64}$/)
  assert.equal(report.code.packageVersion, '0.1.0-poc.2')
  assert.equal(report.metrics.acquisition.successRate.status, 'measured')
  assert.equal(report.metrics.acquisition.successRate.value, 1)
  assert.equal(report.metrics.acquisition.originalSourceVerificationRate.value, 1)
  assert.equal(report.metrics.extraction.fieldAccuracy.status, 'not_evaluated')
  assert.equal(report.metrics.extraction.fieldAccuracy.value, null)
  assert.equal(report.metrics.deduplication.falseMergeCount.status, 'not_evaluated')
  assert.equal(report.metrics.deduplication.duplicateOutputCount.value, 0)
  assert.equal(report.metrics.matching.precision.status, 'not_evaluated')
  assert.equal(report.metrics.output.excelContractPassRate.status, 'not_applicable')
  assert.equal(report.metrics.reliability.idempotencyRate.value, 1)
  assert.equal(report.metrics.reliability.interruptionRecovery.value, true)
  assert.equal(report.metrics.reliability.outputConsistencyRate.value, 1)
  assert.equal(report.metrics.cost.modelCostCny.status, 'unknown')
  assert.equal(report.metrics.cost.modelCostCny.value, null)
  assert.equal(report.scenarioCoverage.duplicate_execution.status, 'covered_by_runner')
  assert.equal(report.scenarioCoverage.interruption_recovery.status, 'covered_by_runner')
  assert.ok(report.metrics.cost.durationMs.value > 0)
  assert.ok(report.samples.find(item => item.sampleId === 'legacy-workbook-unverified').status === 'not_evaluated')
  const json = JSON.parse(await readFile(join(outDir, 'report.json'), 'utf8'))
  assert.deepEqual(json, report)
  const markdown = await readFile(join(outDir, 'report.md'), 'utf8')
  assert.match(markdown, /tender-eval-v1/)
  assert.match(markdown, /not_evaluated/)
  assert.match(markdown, /独立评估集/)
})

test('discovery mode only checks prompt constraints and does not claim discovery recall', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'ti-eval-discovery-'))
  const report = await runEvaluation({ datasetDir, split: 'dev', mode: 'discovery', outDir, workspaceRoot: root, configDir: join(root, 'config/examples') })
  assert.equal(report.status, 'not_evaluated')
  assert.equal(report.metrics.discovery.promptConstraint.value, true)
  assert.equal(report.metrics.discovery.recall.status, 'not_evaluated')
})

test('discovery mode rejects evaluation project names used as search prompts', async () => {
  const dir = await syntheticDataset([sample({ sampleId: 'synthetic-prompt', title: '禁止作为提示的项目名称' })])
  const configDir = await mkdtemp(join(tmpdir(), 'ti-eval-config-'))
  for (const name of ['sources.yaml', 'target-profiles.yaml', 'output-profiles.yaml', 'tasks.yaml', 'rule-pack.yaml']) {
    await copyFile(join(root, 'config/examples', name), join(configDir, name))
  }
  const tasksPath = join(configDir, 'tasks.yaml')
  const tasks = parse(await readFile(tasksPath, 'utf8'))
  tasks.tasks.find(task => task.type === 'online_discovery').keywords = ['禁止作为提示的项目名称']
  await writeFile(tasksPath, stringify(tasks))
  const outDir = await mkdtemp(join(tmpdir(), 'ti-eval-invalid-'))
  const report = await runEvaluation({ datasetDir: dir, split: 'dev', mode: 'discovery', outDir, workspaceRoot: root, configDir })
  assert.equal(report.status, 'invalid')
  assert.equal(report.metrics.discovery.promptConstraint.value, false)
  assert.ok(report.warnings.some(item => item.code === 'EVAL_PROMPT_CONSTRAINT_VIOLATION'))
})

test('trace mode is separate from discovery and does not reuse discovery prompt metrics', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'ti-eval-trace-'))
  const report = await runEvaluation({ datasetDir, split: 'dev', mode: 'trace', outDir, workspaceRoot: root, configDir: join(root, 'config/examples') })
  assert.equal(report.status, 'not_evaluated')
  assert.equal(report.metrics.discovery, undefined)
  assert.equal(report.metrics.trace.originalSourceVerificationRate.status, 'not_evaluated')
  assert.equal(report.dataset.attemptedCount, 0)
})

test('the CLI eval command writes both reports', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'ti-eval-cli-'))
  const { stdout } = await execute(process.execPath, [
    join(root, 'src/cli/main.mjs'), 'eval', 'run',
    '--dataset', datasetDir, '--split', 'dev', '--mode', 'discovery', '--out', outDir,
    '--config-dir', join(root, 'config/examples'),
  ])
  const summary = JSON.parse(stdout)
  assert.equal(summary.status, 'not_evaluated')
  assert.ok(JSON.parse(await readFile(join(outDir, 'report.json'), 'utf8')).dataset.manifestHash)
  assert.match(await readFile(join(outDir, 'report.md'), 'utf8'), /评估报告/)
})
