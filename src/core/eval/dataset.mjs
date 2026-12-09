import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { stableHash } from '../util.mjs'

const ORIGINS = new Set(['real_public', 'synthetic', 'legacy_unverified'])
const SPLITS = new Set(['dev', 'holdout'])
const ACCESS = new Set(['public_no_login', 'robots_allowed', 'user_provided', 'synthetic'])
const LABEL_STATUSES = new Set(['unlabeled', 'agent_inferred', 'human_confirmed'])
const HASH = /^[a-f0-9]{64}$/

const fail = (code, message) => Object.assign(new Error(`DATASET_INVALID: ${code}: ${message}`), { code: 'DATASET_INVALID', issueCode: code })

function assert(condition, code, message) {
  if (!condition) throw fail(code, message)
}

function inside(root, path) {
  const rel = relative(root, path)
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel))
}

export function resolveDatasetPath(root, path) {
  return resolve(root, path)
}

function normalizedUrl(value) {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    url.hash = ''
    return url.toString()
  } catch {
    return value
  }
}

function validateManifest(manifest) {
  assert(manifest && typeof manifest === 'object' && !Array.isArray(manifest), 'MANIFEST_OBJECT_REQUIRED', 'manifest must be an object')
  assert(typeof manifest.datasetId === 'string' && manifest.datasetId.length > 0, 'DATASET_ID_REQUIRED', 'datasetId is required')
  assert(typeof manifest.datasetVersion === 'string' && manifest.datasetVersion.length > 0, 'DATASET_VERSION_REQUIRED', 'datasetVersion is required')
  assert(typeof manifest.labelSchemaVersion === 'string' && manifest.labelSchemaVersion.length > 0, 'LABEL_SCHEMA_VERSION_REQUIRED', 'labelSchemaVersion is required')
  assert(Array.isArray(manifest.samples), 'SAMPLES_ARRAY_REQUIRED', 'samples must be an array')
  const ids = new Set()
  for (const [index, sample] of manifest.samples.entries()) {
    const at = `samples[${index}]`
    assert(sample && typeof sample === 'object' && !Array.isArray(sample), 'SAMPLE_OBJECT_REQUIRED', `${at} must be an object`)
    assert(typeof sample.sampleId === 'string' && sample.sampleId.length > 0, 'SAMPLE_ID_REQUIRED', `${at}.sampleId is required`)
    assert(!ids.has(sample.sampleId), 'DUPLICATE_SAMPLE_ID', `${at}.sampleId duplicates ${sample.sampleId}`)
    ids.add(sample.sampleId)
    assert(ORIGINS.has(sample.origin), 'SAMPLE_ORIGIN_INVALID', `${at}.origin is invalid`)
    assert(SPLITS.has(sample.split), 'SAMPLE_SPLIT_INVALID', `${at}.split is invalid`)
    assert(ACCESS.has(sample.access), 'SAMPLE_ACCESS_INVALID', `${at}.access is invalid`)
    assert(LABEL_STATUSES.has(sample.labelStatus), 'LABEL_STATUS_INVALID', `${at}.labelStatus is invalid`)
    assert(Array.isArray(sample.scenarios) && sample.scenarios.every(item => typeof item === 'string'), 'SCENARIOS_ARRAY_REQUIRED', `${at}.scenarios must be a string array`)
    assert(typeof sample.sha256 === 'string' && HASH.test(sample.sha256), 'SAMPLE_HASH_INVALID', `${at}.sha256 must be a lowercase SHA-256`)
    assert(sample.url === null || typeof sample.url === 'string', 'SAMPLE_URL_INVALID', `${at}.url must be a string or null`)
    assert(sample.retrievedAt === null || typeof sample.retrievedAt === 'string', 'SAMPLE_RETRIEVED_AT_INVALID', `${at}.retrievedAt must be a string or null`)
    assert(sample.snapshotPath === null || typeof sample.snapshotPath === 'string', 'SNAPSHOT_PATH_INVALID', `${at}.snapshotPath must be a string or null`)
    if (sample.origin === 'synthetic') {
      assert(sample.sampleId.startsWith('synthetic-'), 'SYNTHETIC_SAMPLE_ID_PREFIX', `${at}.sampleId must start with synthetic-`)
      assert(sample.access === 'synthetic', 'SYNTHETIC_SAMPLE_ACCESS', `${at}.access must be synthetic`)
    }
    if (sample.origin === 'legacy_unverified') {
      assert(sample.split === 'dev', 'LEGACY_UNVERIFIED_DEV_ONLY', `${at} legacy_unverified samples are development material only`)
      assert(sample.access === 'user_provided', 'LEGACY_UNVERIFIED_ACCESS', `${at}.access must be user_provided`)
    } else {
      assert(typeof sample.url === 'string' && sample.url.length > 0, 'SAMPLE_URL_REQUIRED', `${at}.url is required for captured samples`)
      assert(typeof sample.snapshotPath === 'string' && sample.snapshotPath.length > 0, 'SNAPSHOT_PATH_REQUIRED', `${at}.snapshotPath is required for captured samples`)
    }
    if (sample.labelStatus === 'unlabeled') {
      assert(sample.labelsPath === null || sample.labelsPath === undefined, 'LABEL_PATH_FOR_UNLABELED_SAMPLE', `${at}.labelsPath must be null when unlabeled`)
    } else {
      assert(typeof sample.labelsPath === 'string' && sample.labelsPath.length > 0, 'LABEL_PATH_REQUIRED', `${at}.labelsPath is required when labeled`)
    }
  }
}

function validateSplitIsolation(samples) {
  const dev = samples.filter(sample => sample.split === 'dev')
  const holdout = samples.filter(sample => sample.split === 'holdout')
  for (const left of dev) {
    for (const right of holdout) {
      const sameHash = left.sha256 === right.sha256
      const sameUrl = left.url && right.url && normalizedUrl(left.url) === normalizedUrl(right.url)
      const sameProject = left.projectNumber && right.projectNumber && left.projectNumber === right.projectNumber
      assert(!(sameHash || sameUrl || sameProject), 'SPLIT_OVERLAP', `${left.sampleId} and ${right.sampleId} overlap across dev/holdout`)
    }
  }
}

async function validateLabels(datasetDir, manifest) {
  for (const sample of manifest.samples) {
    if (sample.labelStatus === 'unlabeled') continue
    const labelPath = resolveDatasetPath(datasetDir, sample.labelsPath)
    assert(inside(resolve(datasetDir), labelPath), 'LABEL_PATH_OUTSIDE_DATASET', `${sample.sampleId} label path escapes the dataset directory`)
    let label
    try {
      label = JSON.parse(await readFile(labelPath, 'utf8'))
    } catch (error) {
      throw fail('LABEL_FILE_UNREADABLE', `${sample.sampleId}: ${error.message}`)
    }
    assert(label.sampleId === sample.sampleId, 'LABEL_SAMPLE_ID_MISMATCH', `${sample.sampleId} label file has another sample id`)
    assert(label.labelVersion === manifest.labelSchemaVersion, 'LABEL_VERSION_MISMATCH', `${sample.sampleId} label version does not match the manifest`)
    assert(label.status === sample.labelStatus, 'LABEL_STATUS_MISMATCH', `${sample.sampleId} label status does not match the manifest`)
    assert(typeof label.annotatedBy === 'string' && label.annotatedBy.trim().length > 0, 'LABEL_ANNOTATOR_REQUIRED', `${sample.sampleId} label file requires annotatedBy`)
  }
}

async function verifySnapshots(workspaceRoot, samples) {
  for (const sample of samples) {
    if (!sample.snapshotPath) continue
    const path = resolveDatasetPath(workspaceRoot, sample.snapshotPath)
    assert(inside(resolve(workspaceRoot), path), 'SNAPSHOT_PATH_OUTSIDE_WORKSPACE', `${sample.sampleId} snapshot path escapes the workspace`)
    let content
    try {
      content = await readFile(path)
    } catch (error) {
      throw fail('SNAPSHOT_UNREADABLE', `${sample.sampleId}: ${error.message}`)
    }
    const actual = createHash('sha256').update(content).digest('hex')
    assert(actual === sample.sha256, 'SNAPSHOT_HASH_MISMATCH', `${sample.sampleId}: expected ${sample.sha256}, received ${actual}`)
  }
}

export async function loadDataset({ datasetDir, workspaceRoot }) {
  const root = resolve(datasetDir)
  const manifestPath = resolve(root, 'manifest.json')
  let manifest
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  } catch (error) {
    throw fail('MANIFEST_UNREADABLE', `${manifestPath}: ${error.message}`)
  }
  validateManifest(manifest)
  validateSplitIsolation(manifest.samples)
  await validateLabels(root, manifest)
  await verifySnapshots(resolve(workspaceRoot), manifest.samples)
  return { root, manifest, manifestHash: stableHash(manifest), samples: manifest.samples }
}
