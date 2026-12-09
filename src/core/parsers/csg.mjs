import * as cheerio from 'cheerio'
import { canonicalizeUrl } from '../util.mjs'
import { parseMoney } from '../money.mjs'
import { fullText, text, parseDateRaw, roundHint, sourceNoticeId, fieldEvidence, customEvidence, tableRows, rowObjects } from './helpers.mjs'

function noticeType(url, title) {
  const path = new URL(url).pathname
  if (path.includes('/zbhxrgs/')) return 'candidate'
  if (path.includes('/fbgg/')) return 'failed'
  if (path.includes('/zbgg/') || path.includes('/fzbgg/')) return 'tender'
  if (/中标结果|成交结果/.test(title)) return 'award'
  if (/中标候选人|中标公示/.test(title)) return 'candidate'
  return 'other'
}

export function parseCsgList({ html, url, source }) {
  const $ = cheerio.load(html)
  const candidates = []
  $('a[href]').each((_, anchor) => {
    const href = $(anchor).attr('href') ?? ''
    if (!/^\/zbgg\/\d+\.jhtml$/.test(href)) return
    const item = $(anchor).closest('li')
    const title = text($(anchor).text())
    const metadata = text(item.text())
    const publishedRaw = /\d{4}-\d{2}-\d{2}/.exec(metadata)?.[0] ?? null
    candidates.push({
      title,
      url: canonicalizeUrl(href, url, { upgradeHttp: !source.allowInsecureHttp }),
      buyerName: text(item.find('a.Blue').first().text()) || null,
      publishedAt: parseDateRaw(publishedRaw),
      publishedRaw,
      noticeType: 'tender',
      discoveryText: metadata,
    })
  })
  return { kind: 'discovery', candidates }
}

export function parseCsgNotice({ html, url, rawDocumentId, source }) {
  const $ = cheerio.load(html)
  const title = text($('h1.s-title').first().text()) || text($('title').text())
  const contentText = fullText($, '.s-content')
  const overviewText = contentText.split(/2\.6标的清单及分包情况/)[0]
  const projectName = title.replace(/招标公告$/u, '').trim()
  const projectNumber = /(?:招标编号|项目编号)[：:]\s*([A-Za-z0-9_-]+)/.exec(contentText)?.[1] ?? null
  const buyerName = /招标人为\s*(.+?)(?:，|,)\s*项目资金/.exec(contentText)?.[1]?.trim() ?? null
  const dateText = text($('.s-date').first().text())
  const publishedRaw = /\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}/.exec(dateText)?.[0] ?? null
  const regionRaw = /招标项目所在地区[：:]\s*(.+?)。/.exec(contentText)?.[1] ?? null
  const type = noticeType(url, title)
  const lots = []
  const lotEvidence = []
  $('.s-content table').each((_, table) => {
    const matrix = tableRows($, table)
    if (!matrix.length) return
    const headers = matrix[0]
    if (!headers.includes('标包名称') || !headers.some(header => /标包金额|预计采购金额/.test(header))) return
    for (const row of rowObjects(matrix)) {
      const subjectRaw = row['标的'] || row['标的名称'] || projectName
      const lotName = row['标包名称'] || subjectRaw
      const embeddedLotNumber = /【([^】]+)】/.exec(lotName)?.[1] ?? null
      const lotNumberRaw = row['标包号'] || embeddedLotNumber || 'unnumbered'
      const budgetRaw = row['标包金额（万元）'] ?? row['标包金额(万元)'] ?? row['预计采购金额（万元）'] ?? row['预计采购金额(万元)'] ?? null
      const ceilingRaw = row['最高限价（万元）'] ?? row['最高限价(万元)'] ?? row['最高投标限价（万元）'] ?? row['最高投标限价(万元)'] ?? null
      const lot = {
        lotKey: `${subjectRaw}::${lotNumberRaw}::${lotName}`,
        subjectRaw,
        lotNumberRaw,
        lotName,
        contentText: Object.values(row).filter(Boolean).join(' '),
        budget: parseMoney(budgetRaw, { unit: '万元', kind: 'lot_budget' }),
        ceiling: parseMoney(ceilingRaw, { unit: '万元', kind: 'lot_ceiling' }),
        bids: [],
      }
      lots.push(lot)
      lotEvidence.push({ lot, budgetRaw, ceilingRaw })
    }
  })
  if (!lots.length) {
    lots.push({
      lotKey: `${projectName}::unnumbered`,
      subjectRaw: projectName,
      lotNumberRaw: 'unnumbered',
      lotName: projectName,
      contentText: projectName,
      budget: parseMoney(null, { kind: 'lot_budget' }),
      ceiling: parseMoney(null, { kind: 'lot_ceiling' }),
      bids: [],
    })
  }
  for (const lot of lots) lot.contextText = `${overviewText} ${lot.contentText}`
  $('.s-content table').each((_, table) => {
    const matrix = tableRows($, table)
    if (!matrix.length || !matrix[0].includes('标的物描述')) return
    for (const row of rowObjects(matrix)) {
      const lot = lots.find(candidate => candidate.lotName === row['标包名称'] || candidate.subjectRaw === (row['标的名称'] || row['标的']))
      if (lot) lot.contextText = `${lot.contextText} ${row['标的物描述'] ?? ''}`
    }
  })
  const notice = {
    sourceNoticeId: sourceNoticeId(url),
    url: canonicalizeUrl(url, undefined, { upgradeHttp: !source.allowInsecureHttp }),
    canonicalUrl: canonicalizeUrl(url, undefined, { upgradeHttp: !source.allowInsecureHttp }),
    title,
    projectName,
    projectNumber,
    buyerName,
    agentName: null,
    regionRaw,
    noticeType: type,
    noticeTypeRaw: title,
    procurementMethodRaw: /公开招标/.test(contentText) ? '公开招标' : null,
    stageRaw: title,
    publishedAt: parseDateRaw(publishedRaw),
    publishedRaw,
    roundHint: roundHint(projectName),
    projectAmounts: [],
    lots,
    contentText,
    overviewText,
    evidence: [],
  }
  notice.evidence.push(...fieldEvidence({
    entityType: 'project', entityKey: projectNumber ?? sourceNoticeId(url),
    fields: { projectName: title, projectNumber, buyerName, regionRaw }, rawDocumentId, contentText,
  }))
  notice.evidence.push(...fieldEvidence({
    entityType: 'notice', entityKey: sourceNoticeId(url),
    fields: { title, publishedAt: publishedRaw, noticeTypeRaw: title }, rawDocumentId, contentText,
  }))
  for (const { lot, budgetRaw, ceilingRaw } of lotEvidence) {
    for (const [fieldName, quote, extractedValue] of [
      ['subjectRaw', lot.subjectRaw, lot.subjectRaw],
      ['lotNumberRaw', lot.lotName, lot.lotNumberRaw],
      ['lotName', lot.lotName, lot.lotName],
      ['budget', budgetRaw, lot.budget.normalizedCny],
      ['ceiling', ceilingRaw, lot.ceiling.normalizedCny],
    ]) {
      notice.evidence.push(customEvidence({
        entityType: 'lot', entityKey: lot.lotKey, fieldName, quote, extractedValue, rawDocumentId, contentText,
      }))
    }
  }
  return { kind: 'notice', notice }
}
