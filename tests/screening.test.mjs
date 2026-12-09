import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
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

test('business profile can match multiple modules and preserves version', async (t) => {
  if (!existsSync(`${root}config/business/target-profiles.yaml`)) {
    t.skip('Local user-owned business config is not installed')
    return
  }
  const config = await loadConfig(`${root}config/business`)
  const result = screenEntity({ text: '开展AI知识库建设与管理类智能体开发', targetProfiles: config.targetProfiles })
  assert.equal(result.disposition, 'needs_semantic_review')
  assert.equal(result.profileVersion, 'business-profile-20261120')
  assert.ok(result.matches.length >= 2)
  assert.ok(result.matches.some(match => match.moduleId === 'I4-企业知识库建设'))
  assert.ok(result.matches.some(match => match.moduleId === 'I5-AI智能体开发'))
})

test('administrative qualification text cannot trigger the competition module alone', async (t) => {
  if (!existsSync(`${root}config/business/target-profiles.yaml`)) {
    t.skip('Local user-owned business config is not installed')
    return
  }
  const config = await loadConfig(`${root}config/business`)
  const administrative = screenEntity({ text: '3.投标人资格要求 资格审查方式：资格后审', targetProfiles: config.targetProfiles })
  assert.ok(!administrative.matches.some(match => match.moduleId === 'O3-竞聘'))
  const competition = screenEntity({ text: '岗位竞聘方案设计及竞聘资格审查服务', targetProfiles: config.targetProfiles })
  assert.ok(competition.matches.some(match => match.moduleId === 'O3-竞聘'))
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
