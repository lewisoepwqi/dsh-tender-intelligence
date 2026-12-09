import * as cheerio from 'cheerio'
import { canonicalizeUrl, makeId, normalizeWhitespace } from '../util.mjs'
import { parseMoney } from '../money.mjs'
import { fullText, text, parseDateRaw, roundHint, sourceNoticeId, fieldEvidence, customEvidence } from './helpers.mjs'

const NOTICE_TYPES = [
  ['/gkzb/', 'tender'], ['/jzxcs/', 'tender'], ['/jzxjt/', 'tender'], ['/xjgg/', 'tender'],
  ['/zbhxrgs/', 'candidate'], ['/cjgg/', 'award'], ['/zbgg/', 'award'],
  ['/gzgg/', 'amendment'], ['/fblbgg/', 'failed'], ['/dylygg/', 'single_source'], ['/qtgg/', 'other'],
]

function noticeType(url, title) {
  const path = new URL(url).pathname
  const mapped = NOTICE_TYPES.find(([part]) => path.includes(part))?.[1]
  if (mapped) return mapped
  if (/候选人/.test(title)) return 'candidate'
  if (/中标|成交|结果/.test(title)) return 'award'
  return 'other'
}

export function parseCcgpSearch({ html, url, source }) {
  const $ = cheerio.load(html)
  const candidates = []
  $('ul.vT-srch-result-list-bid > li').each((_, item) => {
    const anchor = $(item).find('a[href]').first()
    const title = text(anchor.text())
    const href = anchor.attr('href')
    if (!title || !href) return
    const metadata = text($(item).find('span').first().text())
    const buyerName = /采购人：\s*([^|]+)/.exec(metadata)?.[1]?.trim() || null
    const agentName = /代理机构：\s*([^|]+)/.exec(metadata)?.[1]?.trim() || null
    const publishedRaw = /\d{4}\.\d{1,2}\.\d{1,2}\s+\d{1,2}:\d{2}:\d{2}/.exec(metadata)?.[0] ?? null
    candidates.push({
      title,
      url: canonicalizeUrl(href, url, { upgradeHttp: !source.allowInsecureHttp }),
      buyerName,
      agentName,
      publishedAt: parseDateRaw(publishedRaw),
      publishedRaw,
      noticeType: noticeType(href, title),
      discoveryText: text($(item).text()),
    })
  })
  return { kind: 'discovery', candidates }
}

export function parseCcgpNotice({ html, url, rawDocumentId, source }) {
  const $ = cheerio.load(html)
  const title = text($('title').first().text())
  const summaryText = fullText($, 'div.table')
  const bodyText = fullText($, '#noticeArea')
  const contentText = text(`${title} ${summaryText} ${bodyText}`)
  const summaryValue = label => {
    let value = null
    $('div.table td.title').each((_, cell) => {
      if (text($(cell).text()) === label && value === null) value = text($(cell).next('td').text())
    })
    return value
  }
  const projectName = summaryValue('采购项目名称') || text($('#noticeArea h4').filter((_, cell) => /项目名称/.test($(cell).text())).first().text().replace(/^.*?项目名称[：:]/, ''))
  const projectNumber = /项目编号[：:]\s*([A-Za-z0-9[\]()/_.-]+)/.exec(bodyText)?.[1] ?? null
  const buyerName = summaryValue('采购单位')
  const publishedRaw = summaryValue('公告时间') || /\d{4}年\d{1,2}月\d{1,2}日\s+\d{1,2}:\d{2}/.exec(contentText)?.[0]
  const type = noticeType(url, title)
  const lots = []
  const bidsEvidence = []
  $('#noticeArea p.u-content').each((_, paragraph) => {
    const packageLabel = text($(paragraph).text())
    if (!/采购包|合同包/.test(packageLabel)) return
    const table = $(paragraph).nextAll('table').first()
    const headers = table.find('th').map((__, cell) => text($(cell).text())).get()
    if (!headers.some(header => /供应商名称/.test(header))) return
    const lotNumberRaw = /(\d+)/.exec(packageLabel)?.[1] ?? 'unnumbered'
    const lot = {
      lotKey: `${projectName}::${packageLabel}`,
      subjectRaw: projectName,
      lotNumberRaw,
      lotName: projectName,
      contentText: packageLabel,
      budget: null,
      ceiling: null,
      bids: [],
    }
    table.find('tbody tr').each((__, row) => {
      const cells = $(row).find('td').map((___, cell) => text($(cell).text())).get()
      if (!cells[0] || !/公司|大学|学院|研究院|医院|中心|事务所|联合体/.test(cells[0])) return
      const priceRaw = cells[2] ?? null
      const bid = {
        supplierName: cells[0],
        role: type === 'candidate' ? 'candidate' : 'winner',
        rank: null,
        price: parseMoney(priceRaw, { kind: type === 'candidate' ? 'bid_price' : 'award_amount' }),
      }
      lot.bids.push(bid)
      bidsEvidence.push({ lot, packageLabel, bid, priceRaw })
    })
    lots.push(lot)
  })
  if (!lots.length && type === 'award') {
    lots.push({ lotKey: `${projectName}::unnumbered`, subjectRaw: projectName, lotNumberRaw: 'unnumbered', lotName: projectName, contentText: projectName, budget: null, ceiling: null, bids: [] })
  }
  const projectAwardRaw = summaryValue('总成交金额')
  const notice = {
    sourceNoticeId: sourceNoticeId(url),
    url: canonicalizeUrl(url, undefined, { upgradeHttp: !source.allowInsecureHttp }),
    canonicalUrl: canonicalizeUrl(url, undefined, { upgradeHttp: !source.allowInsecureHttp }),
    title,
    projectName,
    projectNumber,
    buyerName,
    agentName: summaryValue('代理机构名称'),
    regionRaw: summaryValue('行政区域'),
    noticeType: type,
    noticeTypeRaw: title,
    procurementMethodRaw: /竞争性磋商/.test(title) ? '竞争性磋商' : /公开招标/.test(title) ? '公开招标' : null,
    stageRaw: title,
    publishedAt: parseDateRaw(publishedRaw),
    publishedRaw,
    roundHint: roundHint(projectName),
    projectAmounts: projectAwardRaw ? [parseMoney(projectAwardRaw, { kind: 'award_amount' })] : [],
    lots,
    contentText,
    overviewText: contentText,
    evidence: [],
  }
  notice.evidence.push(...fieldEvidence({
    entityType: 'project', entityKey: projectNumber ?? sourceNoticeId(url),
    fields: { projectName, projectNumber, buyerName, roundHint: projectName }, rawDocumentId, contentText,
  }))
  notice.evidence.push(...fieldEvidence({
    entityType: 'notice', entityKey: sourceNoticeId(url),
    fields: { title, publishedAt: publishedRaw, noticeTypeRaw: title }, rawDocumentId, contentText,
  }))
  for (const { lot, packageLabel, bid, priceRaw } of bidsEvidence) {
    for (const [fieldName, extractedValue] of Object.entries({ supplierName: bid.supplierName, price: bid.price.normalizedCny })) {
      notice.evidence.push(customEvidence({
        entityType: 'bid', entityKey: `${lot.lotKey}::${bid.supplierName}`, fieldName,
        quote: fieldName === 'price' ? priceRaw : bid.supplierName,
        extractedValue, rawDocumentId, contentText,
      }))
    }
    notice.evidence.push(customEvidence({
      entityType: 'lot', entityKey: lot.lotKey, fieldName: 'lotNumberRaw', quote: packageLabel,
      extractedValue: lot.lotNumberRaw, rawDocumentId, contentText,
    }))
  }
  return { kind: 'notice', notice }
}
