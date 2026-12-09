import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { errorInfo, isAbortError } from './util.mjs'
import { parseAndIngest } from './ingest.mjs'

const EMPTY_SUMMARY = () => ({
  documentsSucceeded: 0,
  documentsFailed: 0,
  rawDocumentsNew: 0,
  discoveryCandidatesNew: 0,
  projectsNew: 0,
  roundsNew: 0,
  noticesNew: 0,
  lotsNew: 0,
  bidsNew: 0,
  evidenceNew: 0,
  matchesNewOrChanged: 0,
})

function registerSources(store, config) {
  const timestamp = new Date().toISOString()
  for (const source of config.sources.values()) {
    store.db.prepare(`INSERT INTO sources(id,config_json,enabled,updated_at) VALUES (?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET config_json=excluded.config_json,enabled=excluded.enabled,updated_at=excluded.updated_at`)
      .run(source.id, JSON.stringify(source), source.enabled ? 1 : 0, timestamp)
  }
}

function sourceForFixture(config, fixturePath) {
  const name = fixturePath.toLocaleLowerCase()
  const adapter = name.includes('ccgp') ? 'ccgp' : name.includes('csg') ? 'csg' : null
  const source = [...config.sources.values()].find(candidate => candidate.adapter === adapter)
  if (!source) throw new Error(`FIXTURE_SOURCE_NOT_CONFIGURED: ${fixturePath}`)
  return source
}

async function fixtureInput(workspaceRoot, fixturePath) {
  const absolute = resolve(workspaceRoot, fixturePath)
  const manifestPath = resolve(workspaceRoot, 'fixtures/public/manifest.json')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  const metadata = manifest.items.find(item => resolve(workspaceRoot, item.snapshotPath ?? '') === absolute)
  if (!metadata?.url) throw new Error(`FIXTURE_SOURCE_URL_MISSING: ${fixturePath}`)
  if (metadata.outcome !== 'reachable') throw new Error(`FIXTURE_NOT_REACHABLE_WHEN_CAPTURED: ${fixturePath}`)
  return {
    url: metadata.finalUrl ?? metadata.url,
    finalUrl: metadata.finalUrl ?? metadata.url,
    html: await readFile(absolute, 'utf8'),
    retrievedAt: metadata.retrievedAt,
    httpStatus: metadata.status,
    contentType: metadata.contentType,
    headers: metadata.headers ?? {},
  }
}

export async function runFixtureReplay({ store, config, task, workspaceRoot }) {
  registerSources(store, config)
  const { runId } = store.startRun({ taskId: task.id, configHash: config.configHash })
  const summary = EMPTY_SUMMARY()
  const errors = []
  try {
    for (const fixture of task.fixtures ?? []) {
      try {
        const source = sourceForFixture(config, fixture)
        const input = await fixtureInput(workspaceRoot, fixture)
        const result = parseAndIngest({ store, config, source, input, runId })
        for (const [key, value] of Object.entries(result.summary)) summary[key] += value
        summary.documentsSucceeded += 1
      } catch (error) {
        summary.documentsFailed += 1
        errors.push({ fixture, ...errorInfo(error) })
      }
    }
    summary.status = summary.documentsSucceeded === 0 ? 'failed' : summary.documentsFailed > 0 ? 'completed_with_errors' : 'completed'
    summary.newBusinessRecords = summary.projectsNew + summary.noticesNew + summary.lotsNew + summary.bidsNew
    summary.hasNoNewOpportunities = summary.status !== 'failed' && summary.newBusinessRecords === 0
    store.finishRun(runId, summary.status, summary, errors)
    return { runId, summary, errors }
  } catch (error) {
    summary.documentsFailed += 1
    errors.push(errorInfo(error))
    summary.status = isAbortError(error) ? 'interrupted' : 'failed'
    summary.newBusinessRecords = summary.projectsNew + summary.noticesNew + summary.lotsNew + summary.bidsNew
    summary.hasNoNewOpportunities = false
    store.finishRun(runId, summary.status, summary, errors)
    throw error
  }
}
