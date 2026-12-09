import { createHash } from 'node:crypto'
import { canonicalizeUrl, makeId } from '../util.mjs'
import { parseCcgpNotice, parseCcgpSearch } from './ccgp.mjs'
import { parseCsgList, parseCsgNotice } from './csg.mjs'

export function parseDocument({ source, url, finalUrl, html, retrievedAt }) {
  const canonicalUrl = canonicalizeUrl(finalUrl ?? url, undefined, { upgradeHttp: !source.allowInsecureHttp })
  const contentHash = createHash('sha256').update(html).digest('hex')
  const rawDocumentId = makeId('doc', source.id, canonicalUrl, contentHash)
  const input = { source, url, finalUrl, html, retrievedAt, rawDocumentId }
  if (source.adapter === 'ccgp') {
    return new URL(canonicalUrl).hostname === 'search.ccgp.gov.cn' ? parseCcgpSearch(input) : parseCcgpNotice(input)
  }
  if (source.adapter === 'csg') {
    return /\/index(?:_\d+)?\.jhtml(?:$|\?)/.test(new URL(canonicalUrl).pathname) ? parseCsgList(input) : parseCsgNotice(input)
  }
  throw new Error(`PARSER_NOT_IMPLEMENTED: ${source.adapter}`)
}
