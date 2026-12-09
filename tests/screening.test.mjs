import test from 'node:test'
import assert from 'node:assert/strict'
import { loadConfig } from '../src/core/config.mjs'
import { screenEntity, screenNotice } from '../src/core/screening.mjs'

const root = new URL('../', import.meta.url).pathname

test('deterministic screening is high recall and never converts keyword hits to confirmed relevance', async () => {
  const config = await loadConfig(`${root}config/examples`)
  const relevant = screenEntity({ text: '集团市场化薪酬体系优化咨询', targetProfiles: config.targetProfiles })
  assert.equal(relevant.disposition, 'needs_semantic_review')
  assert.notEqual(relevant.disposition, 'confirmed_relevant')
  assert.ok(relevant.matches.some(match => match.matchedTerms.includes('薪酬体系')))
  const excluded = screenEntity({ text: '人力资源和社会保障局办公家具采购', targetProfiles: config.targetProfiles })
  assert.equal(excluded.disposition, 'excluded')
})

test('a profile can match multiple standalone modules and preserves version', () => {
  const targetProfiles = {
    version: 'v1', profiles: [{ id: 'p1', enabled: true }],
    modules: [
      { id: 'M1', keywords: ['知识库'] },
      { id: 'M2', keywords: ['智能体'] },
    ],
  }
  const result = screenEntity({ text: '开展知识库建设与智能体开发', targetProfiles })
  assert.equal(result.disposition, 'needs_semantic_review')
  assert.equal(result.profileVersion, 'v1')
  assert.ok(result.matches.some(match => match.moduleId === 'M1'))
  assert.ok(result.matches.some(match => match.moduleId === 'M2'))
})

test('profile region, stage, amount and selected dictionary modules constrain candidates', () => {
  const targetProfiles = {
    version: 'v1', profiles: [{ id: 'p1', enabled: true, regions: ['天津市'], stages: ['招标公告'], minimumAmountCny: 100, maximumAmountCny: 200, moduleIds: ['M1'] }],
    modules: [], dictionaries: { modules: [{ id: 'M1', name: '知识管理', keywords: ['知识库'] }] },
  }
  assert.equal(screenEntity({ text: '知识库建设', targetProfiles, context: { regionRaw: '天津市', stageRaw: '招标公告', amountCny: 150 } }).disposition, 'needs_semantic_review')
  assert.equal(screenEntity({ text: '知识库建设', targetProfiles, context: { regionRaw: '北京市', stageRaw: '招标公告', amountCny: 150 } }).disposition, 'no_profile_match')
  assert.equal(screenEntity({ text: '知识库建设', targetProfiles, context: { regionRaw: '天津市', stageRaw: '中标公告', amountCny: 150 } }).disposition, 'no_profile_match')
  assert.equal(screenEntity({ text: '知识库建设', targetProfiles, context: { regionRaw: '天津市', stageRaw: '招标公告', amountCny: 50 } }).disposition, 'no_profile_match')
  assert.equal(screenEntity({ text: '知识库建设', targetProfiles, context: { regionRaw: '天津市', stageRaw: '招标公告', amountCny: null } }).disposition, 'needs_semantic_review')
})

test('module requireAny rules prevent generic qualification text from triggering a match', () => {
  const targetProfiles = {
    version: 'v1', profiles: [{ id: 'p1', enabled: true }],
    modules: [{ id: 'M3', keywords: ['竞聘', '资格审查'] }],
    matching: { moduleRules: { M3: { requireAny: ['竞聘'] } } },
  }
  const administrative = screenEntity({ text: '资格审查方式：资格后审', targetProfiles })
  assert.equal(administrative.matches.length, 0)
  const competition = screenEntity({ text: '岗位竞聘方案设计及竞聘资格审查服务', targetProfiles })
  assert.ok(competition.matches.some(match => match.moduleId === 'M3'))
})

test('screening is performed independently for each lot', async () => {
  const config = await loadConfig(`${root}config/examples`)
  const results = screenNotice({
    targetProfiles: config.targetProfiles,
    notice: {
      title: '综合服务采购',
      contentText: '综合服务采购 组织架构优化咨询 办公家具采购',
      overviewText: '综合服务采购',
      lots: [
        { lotKey: 'a', lotName: '组织架构优化咨询', contentText: '组织架构优化咨询' },
        { lotKey: 'b', lotName: '办公家具采购', contentText: '办公家具采购' },
      ],
    },
  })
  assert.equal(results.length, 2)
  assert.equal(results[0].disposition, 'needs_semantic_review')
  assert.equal(results[1].disposition, 'excluded')
})
