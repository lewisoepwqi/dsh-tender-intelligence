import { canonicalizeUrl } from './util.mjs'

const pad = value => String(value).padStart(2, '0')
const ccgpDate = date => `${date.getUTCFullYear()}:${pad(date.getUTCMonth() + 1)}:${pad(date.getUTCDate())}`

export function buildCcgpSearchUrl({ source, keyword, page = 1, start, end }) {
  const url = new URL(source.searchUrl)
  const parameters = {
    searchtype: '1',
    page_index: String(page),
    bidSort: '0',
    buyerName: '',
    projectId: '',
    pinMu: '0',
    bidType: '0',
    dbselect: 'bidx',
    kw: keyword,
    start_time: ccgpDate(start),
    end_time: ccgpDate(end),
    timeType: '6',
    displayZone: '',
    zoneId: '',
    pppStatus: '0',
    agentName: '',
  }
  for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, value)
  return canonicalizeUrl(url)
}

export function discoveryUrls({ source, task, start, end }) {
  const maxPages = task.maxPagesPerSource ?? 1
  if (source.adapter === 'ccgp') {
    const keywords = task.keywords?.length ? task.keywords : ['']
    return keywords.flatMap(keyword => Array.from({ length: maxPages }, (_, index) => buildCcgpSearchUrl({ source, keyword, page: index + 1, start, end })))
  }
  if (source.adapter === 'csg') {
    return Array.from({ length: maxPages }, (_, index) => index === 0 ? source.listUrl : new URL(`index_${index + 1}.jhtml`, source.listUrl).toString())
  }
  throw new Error(`DISCOVERY_NOT_IMPLEMENTED: ${source.adapter}`)
}

export function selectCandidates({ candidates, task, start, end }) {
  const byUrl = new Map()
  for (const candidate of candidates) {
    if (candidate.publishedAt) {
      const timestamp = Date.parse(candidate.publishedAt)
      if (timestamp < start.getTime() || timestamp > end.getTime()) continue
    }
    const text = `${candidate.title} ${candidate.discoveryText ?? ''}`.toLocaleLowerCase('zh-CN')
    if (task.keywords?.length && !task.keywords.some(keyword => text.includes(keyword.toLocaleLowerCase('zh-CN')))) continue
    if (!byUrl.has(candidate.url)) byUrl.set(candidate.url, candidate)
  }
  return [...byUrl.values()].sort((left, right) => Date.parse(right.publishedAt ?? 0) - Date.parse(left.publishedAt ?? 0))
}
