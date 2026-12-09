import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parse } from 'yaml'
import { applyHumanConfigDocuments, getCurrentConfigVersion } from './config-proposals.mjs'
import { validateConfigDocuments } from './validation.mjs'

const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })
const CONFIG_FILES = ['sources.yaml', 'target-profiles.yaml', 'rule-pack.yaml', 'output-profiles.yaml', 'tasks.yaml']
export const CONFIG_IMPORT_KINDS = {
  sources: { file: 'sources.yaml', list: 'sources', label: '来源' },
  'target-profiles': { file: 'target-profiles.yaml', list: 'profiles', label: '业务画像' },
}
const sha256 = value => createHash('sha256').update(value).digest('hex')
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024
const MAX_CONFIG_IMPORT_BYTES = 5 * 1024 * 1024

async function readDocuments(configDir) {
  const documents = {}
  for (const name of CONFIG_FILES) documents[name] = parse(await readFile(join(configDir, name), 'utf8'))
  return documents
}

function itemsOf(document, kind) {
  const spec = CONFIG_IMPORT_KINDS[kind]
  const list = document?.[spec.list]
  if (Array.isArray(list)) return list
  const modules = document?.modules
  return Array.isArray(modules) ? modules : []
}

function diffItems(before, after) {
  const index = list => new Map(list.map(item => [item?.id, item]))
  const previous = index(before)
  const next = index(after)
  const added = []
  const removed = []
  const changed = []
  for (const [id, item] of next) {
    if (!previous.has(id)) added.push(id)
    else if (JSON.stringify(previous.get(id)) !== JSON.stringify(item)) changed.push(id)
  }
  for (const id of previous.keys()) if (!next.has(id)) removed.push(id)
  return { added, removed, changed }
}

export async function previewConfigImport({ configDir, kind, document }) {
  const spec = CONFIG_IMPORT_KINDS[kind]
  if (!spec) throw fail('CONFIG_IMPORT_KIND_INVALID', kind)
  if (typeof document !== 'string' || !document.trim()) throw fail('CONFIG_IMPORT_DOCUMENT_REQUIRED', 'document is required')
  if (Buffer.byteLength(document, 'utf8') > MAX_CONFIG_IMPORT_BYTES) throw fail('CONFIG_IMPORT_TOO_LARGE', 'YAML import exceeds 5 MB')
  let parsed
  try { parsed = parse(document) } catch (error) { throw fail('CONFIG_IMPORT_YAML_INVALID', error.message) }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw fail('CONFIG_IMPORT_YAML_INVALID', 'document must be an object')
  const current = await readDocuments(configDir)
  const issues = validateConfigDocuments({ ...current, [spec.file]: parsed })
  const before = itemsOf(current[spec.file], kind)
  const after = itemsOf(parsed, kind)
  return {
    kind, file: spec.file, label: spec.label,
    version: parsed.version ?? null,
    issues: issues.map(issue => ({ severity: issue.severity, file: issue.file, path: issue.path, message: issue.message })).slice(0, 50),
    hasErrors: issues.some(issue => issue.severity === 'error'),
    counts: { before: before.length, after: after.length },
    diff: diffItems(before, after),
  }
}

export async function applyConfigImport({ storeDir, configDir, kind, document, actor, expectedCurrentVersionId }) {
  const spec = CONFIG_IMPORT_KINDS[kind]
  if (!spec) throw fail('CONFIG_IMPORT_KIND_INVALID', kind)
  const preview = await previewConfigImport({ configDir, kind, document })
  if (preview.hasErrors) throw fail('CONFIG_IMPORT_VALIDATION_FAILED', preview.issues.filter(issue => issue.severity === 'error').map(issue => `${issue.file}${issue.path}: ${issue.message}`).join('; '))
  const parsed = parse(document)
  const summary = `人工导入${spec.label}配置：新增 ${preview.diff.added.length}、修改 ${preview.diff.changed.length}、删除 ${preview.diff.removed.length}`
  const version = await applyHumanConfigDocuments({ storeDir, actor, expectedCurrentVersionId, kind: 'human_config_import', summary, documents: { [spec.file]: parsed } })
  return { ...preview, currentVersionId: version.versionId, summary }
}

export async function previewExcelImport({ dataDir, packageRoot, fileName, base64, python = process.env.TI_PYTHON || 'python3' }) {
  if (typeof base64 !== 'string' || !base64.trim()) throw fail('EXCEL_FILE_REQUIRED', 'base64 file content is required')
  if (!String(fileName ?? '').toLowerCase().endsWith('.xlsx')) throw fail('EXCEL_FILE_TYPE_INVALID', 'only .xlsx workbooks are accepted')
  const buffer = Buffer.from(base64, 'base64')
  if (!buffer.length) throw fail('EXCEL_FILE_REQUIRED', 'empty upload')
  if (buffer.length > MAX_UPLOAD_BYTES) throw fail('EXCEL_FILE_TOO_LARGE', 'workbook exceeds 5 MB')
  const digest = sha256(buffer)
  const uploadDir = join(dataDir, 'imports', 'uploads')
  const previewDir = join(dataDir, 'imports', 'previews')
  await mkdir(uploadDir, { recursive: true })
  await mkdir(previewDir, { recursive: true })
  const workbookPath = join(uploadDir, `${digest}.xlsx`)
  const canonicalPath = join(previewDir, `${digest}.canonical.json`)
  try { await readFile(workbookPath) } catch { await writeFile(workbookPath, buffer) }
  try { await readFile(canonicalPath) } catch {
    await new Promise((resolve, reject) => {
      const child = spawn(python, [join(packageRoot, 'tools/legacy_excel.py'), 'import', workbookPath, canonicalPath], { cwd: packageRoot, stdio: ['ignore', 'pipe', 'pipe'] })
      let stderr = ''
      child.stderr.on('data', chunk => { stderr += chunk })
      const timer = setTimeout(() => { child.kill('SIGKILL'); reject(fail('EXCEL_IMPORT_TIMEOUT', 'importer did not finish in 120s')) }, 120000)
      child.on('error', error => { clearTimeout(timer); reject(fail('EXCEL_IMPORT_UNAVAILABLE', error.message)) })
      child.on('exit', code => {
        clearTimeout(timer)
        if (code === 0) return resolve()
        if (/ModuleNotFoundError|No module named 'openpyxl'/.test(stderr)) return reject(fail('EXCEL_IMPORT_UNAVAILABLE', 'openpyxl is not installed; set TI_PYTHON to an interpreter with openpyxl'))
        reject(fail('EXCEL_IMPORT_FAILED', stderr.trim().slice(0, 300) || `importer exited ${code}`))
      })
    })
  }
  let canonical
  try { canonical = JSON.parse(await readFile(canonicalPath, 'utf8')) } catch (error) { throw fail('EXCEL_CANONICAL_INVALID', error.message) }
  if (canonical.schemaVersion !== 1 || !canonical.sourceWorkbook?.sha256) throw fail('EXCEL_CANONICAL_INVALID', 'canonical schema is invalid')
  const projects = Array.isArray(canonical.projects) ? canonical.projects : []
  const bids = Array.isArray(canonical.bids) ? canonical.bids : []
  return {
    previewId: digest,
    fileName,
    sha256: digest,
    counts: { projects: projects.length, bids: bids.length },
    headers: canonical.headers ?? {},
    sampleProjects: projects.slice(0, 3).map(row => ({ row: row._row ?? null, projectDisplayName: row.projectDisplayName ?? null, customer: row.customer ?? null })),
    sampleBids: bids.slice(0, 3).map(row => ({ row: row._row ?? null, supplierName: row.supplierName ?? null, lotName: row.lotName ?? null })),
    canonicalPath,
    requiresHumanConfirmation: true,
  }
}

export async function confirmExcelImport({ store, config, dataDir, previewId, actor }) {
  if (!/^[a-f0-9]{64}$/.test(String(previewId ?? ''))) throw fail('EXCEL_PREVIEW_ID_INVALID', previewId)
  if (!actor?.trim()) throw fail('ACTOR_REQUIRED', 'actor is required')
  const canonicalPath = join(dataDir, 'imports', 'previews', `${previewId}.canonical.json`)
  try { await readFile(canonicalPath) } catch { throw fail('EXCEL_PREVIEW_NOT_FOUND', previewId) }
  const { runLegacyExcelImport } = await import('./manual-import.mjs')
  const result = await runLegacyExcelImport({ store, config, task: { id: 'human_legacy_excel_import' }, canonicalPath })
  return { ...result, actor, requiresHumanReview: true }
}
