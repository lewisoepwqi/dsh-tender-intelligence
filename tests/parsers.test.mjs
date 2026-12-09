import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { parseDocument } from '../src/core/parsers/index.mjs'

const fixture = name => new URL(`../fixtures/public/${name}`, import.meta.url)

async function parse(name, source, url) {
  return parseDocument({ source, url, finalUrl: url, html: await readFile(fixture(name), 'utf8'), retrievedAt: '2026-12-09T01:32:16.000Z' })
}

const ccgpSource = { id: 'ccgp', adapter: 'ccgp', allowedHosts: ['www.ccgp.gov.cn', 'search.ccgp.gov.cn'] }
const csgSource = { id: 'csg', adapter: 'csg', allowedHosts: ['www.bidding.csg.cn'] }

test('CCGP search yields candidate links with buyer and notice stage, not relevance claims', async () => {
  const parsed = await parse('ccgp-search-hr.html', ccgpSource, 'https://search.ccgp.gov.cn/bxsearch?kw=人力资源')
  assert.equal(parsed.kind, 'discovery')
  assert.ok(parsed.candidates.length >= 15)
  assert.match(parsed.candidates[0].title, /网络租赁/)
  assert.equal(parsed.candidates[0].buyerName, '天津市人力资源和社会保障局机关')
  assert.equal(parsed.candidates[0].noticeType, 'award')
  assert.match(parsed.candidates[0].url, /^https:\/\//)
  assert.equal(parsed.candidates[0].relevance, undefined)
})

test('CCGP real award parses project, round clue, package, supplier and award amount with evidence', async () => {
  const url = 'https://www.ccgp.gov.cn/cggg/dfgg/cjgg/202612/t20261209_27842628.htm'
  const parsed = await parse('ccgp-award-example.html', ccgpSource, url)
  assert.equal(parsed.kind, 'notice')
  const notice = parsed.notice
  assert.equal(notice.projectNumber, '[350401]DT[CS]2026001-1')
  assert.equal(notice.projectName, '钳工实训基地建设(二次)')
  assert.equal(notice.buyerName, '三明技师学院')
  assert.equal(notice.noticeType, 'award')
  assert.equal(notice.roundHint, '二次')
  assert.equal(notice.lots.length, 1)
  assert.equal(notice.lots[0].lotNumberRaw, '1')
  assert.equal(notice.lots[0].bids[0].supplierName, '中移建设有限公司福建分公司')
  assert.equal(notice.lots[0].bids[0].price.normalizedCny, '1099269.00')
  assert.ok(notice.evidence.every(item => notice.contentText.includes(item.quote)))
})

test('CSG real notice keeps 11 subjects and 12 distinct lots with repeated package numbers', async () => {
  const url = 'https://www.bidding.csg.cn/zbgg/1200448661.jhtml'
  const parsed = await parse('csg-notice-example.html', csgSource, url)
  const notice = parsed.notice
  assert.equal(notice.projectNumber, 'CG0100022002413606')
  assert.equal(notice.buyerName, '中国南方电网有限责任公司超高压输电公司')
  assert.equal(notice.noticeType, 'tender')
  assert.equal(notice.lots.length, 12)
  assert.equal(new Set(notice.lots.map(lot => lot.lotKey)).size, 12)
  assert.equal(new Set(notice.lots.map(lot => lot.subjectRaw)).size, 11)
  assert.equal(notice.lots[0].budget.normalizedCny, '1574916.00')
  assert.equal(notice.lots[1].budget.status, 'unknown')
  assert.equal(notice.lots[1].budget.normalizedCny, null)
  assert.equal(notice.lots[0].ceiling.status, 'unknown')
  assert.ok(notice.lots.filter(lot => lot.lotNumberRaw === '1').length > 1)
  assert.ok(notice.evidence.every(item => notice.contentText.includes(item.quote)))
})

test('CSG single-lot variant parses 项目编号, bracket package and expected amount/limit', async () => {
  const url = 'https://www.bidding.csg.cn/zbgg/1200453646.jhtml'
  const parsed = await parse('csg-single-lot-variant.html', csgSource, url)
  const notice = parsed.notice
  assert.equal(notice.projectNumber, 'CG2100022002444031')
  assert.equal(notice.lots.length, 1)
  assert.equal(notice.lots[0].lotNumberRaw, '1-1')
  assert.match(notice.lots[0].lotName, /【1-1】/)
  assert.equal(notice.lots[0].budget.normalizedCny, '1884000.00')
  assert.equal(notice.lots[0].ceiling.normalizedCny, '1884000.00')
  assert.ok(notice.evidence.every(item => notice.contentText.includes(item.quote)))
})
