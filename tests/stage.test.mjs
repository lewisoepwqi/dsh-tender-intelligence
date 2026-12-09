import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyStage, summarizeProjectStage, STAGES } from '../src/core/stage.mjs'

test('stage classification uses specific standard notice names before generic words', () => {
  assert.equal(classifyStage('某项目中标候选人公示').code, 'candidate_publicity')
  assert.equal(classifyStage('某项目中标结果公告').code, 'award_result')
  assert.equal(classifyStage('某项目采购意向公开').code, 'procurement_intention')
  assert.equal(classifyStage('某项目资格预审公告').code, 'prequalification_notice')
  assert.equal(classifyStage('某项目终止公告').code, 'termination_notice')
  assert.equal(classifyStage('某项目流标公告').code, 'failed_tender')
  assert.equal(classifyStage('某项目重新招标公告').code, 'retender_notice')
  assert.equal(classifyStage('某项目更正公告').code, 'correction_notice')
  assert.equal(classifyStage('某项目澄清公告').code, 'clarification_notice')
  assert.equal(classifyStage('某项目政府采购合同公告').code, 'contract_notice')
  assert.equal(classifyStage('某项目验收结果公告').code, 'acceptance_result')
  assert.equal(classifyStage('质疑答复').code, 'other')
})

test('every stage has a standard label, lifecycle phase and monotonic rank', () => {
  for (const stage of Object.values(STAGES)) {
    assert.ok(stage.label)
    assert.ok(stage.phase)
    assert.ok(Number.isInteger(stage.rank))
  }
  assert.ok(STAGES.candidate_publicity.rank < STAGES.award_result.rank)
  assert.ok(STAGES.tender_notice.rank < STAGES.candidate_publicity.rank)
})

test('project stage summarizes the earliest unfinished lot and terminal completion', () => {
  const summary = summarizeProjectStage([
    { stageCode: 'award_result', isTerminal: true },
    { stageCode: 'tender_notice', isTerminal: false },
  ])
  assert.equal(summary.stageCode, 'tender_notice')
  assert.equal(summary.allTerminal, false)
  assert.equal(summary.terminalCount, 1)
  const done = summarizeProjectStage([{ stageCode: 'award_result', isTerminal: true }, { stageCode: 'failed_tender', isTerminal: true }])
  assert.equal(done.allTerminal, true)
})

test('late early-stage notices do not regress a lot stage', () => {
  const noticeStages = ['award_result', 'procurement_intention', 'tender_notice']
  const latest = noticeStages.map(code => ({ code, ...STAGES[code] })).sort((a, b) => b.rank - a.rank)[0]
  assert.equal(latest.code, 'award_result')
})
