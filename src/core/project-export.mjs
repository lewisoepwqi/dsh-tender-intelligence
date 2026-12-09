import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { getProjectDetail, listProjects } from './project-query.mjs'
import { stageLabel } from './stage.mjs'
import { nowIso } from './util.mjs'

const execute = promisify(execFile)
const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })

function wan(money) {
  if (money?.status !== 'reported' || money.normalizedCny == null) return { raw: money?.raw ?? null, unit: '万元', status: 'unknown', normalizedWan: null, normalizedCny: null }
  const value = Number(money.normalizedCny) / 10000
  return { raw: money.raw, unit: '万元', status: 'reported', normalizedWan: String(value), normalizedCny: money.normalizedCny }
}

export function sanitizeSpreadsheetText(value) {
  if (typeof value !== 'string') return value
  return /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value
}

function safeData(value) {
  if (Array.isArray(value)) return value.map(safeData)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, safeData(item)]))
  return sanitizeSpreadsheetText(value)
}

function excelRecords(detail, owner) {
  const records = []
  const safeRecord = record => safeData(record)
  for (const lot of detail.lots.length ? detail.lots : [{ id: detail.project.id, lotName: null, subjectRaw: null, ceiling: null, budget: null }]) {
    const notices = detail.notices
    const find = code => notices.find(notice => notice.stageCode === code)?.url ?? null
    const winners = detail.bids.filter(bid => bid.role === 'winner' && (!detail.lots.length || bid.lot_id === lot.id)).map(bid => bid.supplier_name)
    const latest = notices.at(-1)
    records.push(safeRecord({
      externalId: lot.id, owner, projectDisplayName: detail.project.projectName, customer: detail.project.buyerName,
      entryMode: detail.lots.length > 1 ? '分标包录入' : '不分标包录入', lotNumberRaw: lot.subjectRaw ?? null, lotName: lot.lotName,
      province: detail.project.regionRaw?.split(/[、]/)[0] ?? null, city: null,
      stageRaw: stageLabel(lot.currentStage ?? detail.project.stageCode), procurementMethodRaw: latest?.procurementMethodLabel ?? null,
      awardTypeRaw: winners.length > 1 ? '多家中标' : winners.length === 1 ? '一家中标' : null,
      publishedAt: latest?.publishedAt?.slice(0, 10) ?? null, lotCeiling: wan(lot.ceiling), projectCeiling: wan(null),
      tenderUrl: find('tender_notice') ?? find('retender_notice'), candidateUrl: find('candidate_publicity'), awardUrl: find('award_result'),
      awardAmount: wan(detail.awards?.find(award => award.lot_id === lot.id)?.amount), winners,
    }))
  }
  return records
}

function csvCell(value) {
  if (value == null) return ''
  const text = sanitizeSpreadsheetText(String(value))
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export async function exportProjects({ store, config, filters, format, actor, owner, outputDir, python = process.env.TI_PYTHON }) {
  if (!['jsonl', 'csv', 'xlsx'].includes(format)) throw fail('PROJECT_EXPORT_FORMAT_INVALID', format)
  if (!actor?.trim()) throw fail('ACTOR_REQUIRED', 'actor is required')
  const listed = listProjects({ store, filters, page: 1, pageSize: 100 })
  if (listed.total > 100) throw fail('PROJECT_EXPORT_TOO_LARGE', 'narrow filters to at most 100 projects per export')
  const details = listed.items.map(item => getProjectDetail({ store, projectId: item.id }))
  const timestamp = nowIso().replace(/[:.]/g, '-')
  if (format === 'jsonl') {
    const content = details.map(detail => JSON.stringify({ project: detail.project, lots: detail.lots, notices: detail.notices })).join('\n') + (details.length ? '\n' : '')
    return { fileName: `招投标项目-${timestamp}.jsonl`, contentType: 'application/x-ndjson; charset=utf-8', content: Buffer.from(content).toString('base64'), count: details.length }
  }
  if (format === 'csv') {
    const headers = ['项目编号', '项目名称', '采购单位', '地区', '当前阶段', '采购方式', '最近公告日期', '最低金额（元）', '最高金额（元）', '中标人', '命中画像', '匹配状态', '来源', '跟踪状态']
    const rows = details.map(detail => [detail.project.projectNumber, detail.project.projectName, detail.project.buyerName, detail.project.regionRaw, detail.project.stageLabel, detail.project.procurementMethods.join('；'), detail.project.latestNoticeAt, detail.project.amountMinCny, detail.project.amountMaxCny, detail.project.winners.join('；'), detail.project.profileIds.join('；'), detail.project.dispositions.join('；'), detail.project.sourceIds.join('；'), detail.project.trackingStatus])
    const content = '\uFEFF' + [headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
    return { fileName: `招投标项目-${timestamp}.csv`, contentType: 'text/csv; charset=utf-8', content: Buffer.from(content).toString('base64'), count: details.length }
  }
  if (!owner?.trim()) throw fail('EXPORT_OWNER_REQUIRED', 'Excel export requires a temporary owner; it is not stored')
  const template = [...config.outputs.values()].find(output => output.adapter === 'legacy_excel')?.templatePath ?? process.env.TI_LEGACY_EXCEL_TEMPLATE
  if (!template) throw fail('EXCEL_TEMPLATE_NOT_CONFIGURED', 'legacy Excel template is not configured')
  const pythonPath = python ?? join(process.cwd(), '.runtime/python-venv/bin/python')
  const exportRoot = outputDir ?? resolve('.runtime/project-exports')
  await mkdir(exportRoot, { recursive: true })
  const dir = await mkdtemp(join(exportRoot, 'export-'))
  const payloadPath = join(dir, 'payload.json')
  const outputPath = join(dir, `招投标项目-${timestamp}.xlsx`)
  const reviewPath = join(dir, 'review.json')
  const payload = { projects: details.flatMap(detail => excelRecords(detail, owner.trim())), bids: [] }
  await writeFile(payloadPath, JSON.stringify(payload))
  const packageRoot = resolve(new URL('../../', import.meta.url).pathname)
  const { stdout } = await execute(pythonPath, [join(packageRoot, 'tools/legacy_excel.py'), 'export', template, payloadPath, outputPath, reviewPath], { cwd: packageRoot, maxBuffer: 20 * 1024 * 102 })
  const result = JSON.parse(stdout)
  const content = await readFile(outputPath)
  return { fileName: outputPath.split('/').at(-1), contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', content: content.toString('base64'), count: result.projectsWritten, reviewItems: result.reviewItems, sourceOverwritten: result.sourceOverwritten }
}
