const define = (label, phase, rank, options = {}) => ({ label, phase, rank, advances: options.advances ?? true, terminal: options.terminal ?? false, trackingEnd: options.trackingEnd ?? options.terminal ?? false, newRound: options.newRound ?? false })

export const STAGES = {
  procurement_intention: define('采购意向公开', 'planning', 10),
  demand_consultation: define('采购需求征求意见', 'planning', 11),
  single_source_publicity: define('单一来源采购公示', 'planning', 12),
  prequalification_notice: define('资格预审公告', 'pre_qualification', 20),
  prequalification_result: define('资格预审结果', 'pre_qualification', 21),
  tender_notice: define('招标公告', 'tender', 30),
  invitation_notice: define('投标邀请', 'tender', 30),
  retender_notice: define('重新招标公告', 'tender', 30, { newRound: true }),
  correction_notice: define('更正公告', 'clarification', 31, { advances: false }),
  clarification_notice: define('澄清公告', 'clarification', 31, { advances: false }),
  suspension_notice: define('暂停公告', 'clarification', 31, { advances: false }),
  resumption_notice: define('恢复公告', 'clarification', 31, { advances: false }),
  bid_opening_record: define('开标记录', 'evaluation', 40),
  candidate_publicity: define('中标候选人公示', 'evaluation', 45),
  award_result: define('中标（成交）结果公告', 'award', 50, { terminal: true }),
  award_correction: define('中标结果更正公告', 'award', 51, { advances: false }),
  award_cancellation: define('中标结果撤销公告', 'award', 55),
  failed_tender: define('流标（废标）公告', 'terminated', 90, { terminal: true }),
  termination_notice: define('终止公告', 'terminated', 90, { terminal: true }),
  contract_notice: define('政府采购合同公告', 'contract', 60, { terminal: true }),
  contract_amendment: define('合同变更公告', 'contract', 61, { advances: false }),
  acceptance_result: define('验收结果公告', 'implementation', 70, { terminal: true }),
  contract_termination: define('合同终止公告', 'terminated', 95, { terminal: true }),
  other: define('其他公告', 'other', 0, { advances: false }),
}

const RULES = [
  ['contract_termination', /合同(?:终止|解除)/],
  ['contract_amendment', /合同(?:变更|补充协议)/],
  ['contract_notice', /(?:政府)?采购合同(?:公告|公示)|合同公告/],
  ['acceptance_result', /验收(?:结果)?(?:公告|公示)|履约验收/],
  ['award_cancellation', /(?:撤销|取消)中标|中标(?:结果)?(?:无效|撤销)|取消成交资格/],
  ['award_correction', /(?:中标|成交)(?:结果)?(?:更正|变更)|结果更正/],
  ['failed_tender', /流标|废标|采购失败|招标失败/],
  ['termination_notice', /终止(?:公告|招标|采购)|取消(?:公告|采购)|撤销采购/],
  ['retender_notice', /重新招标|二次招标|第二次公告|再次公告|重新采购/],
  ['candidate_publicity', /中标候选人(?:公告|公示)|成交候选人(?:公告|公示)|评标结果公示|预中标公示/],
  ['award_result', /中标(?:（成交）)?(?:结果)?(?:公告|公示)|成交(?:结果)?(?:公告|公示)|中选公告|采购结果公告/],
  ['correction_notice', /更正公告|变更公告|修改公告|补充公告|补遗|延期公告/],
  ['clarification_notice', /澄清公告|答疑|澄清与修改/],
  ['suspension_notice', /暂停公告|中止公告|暂缓开标/],
  ['resumption_notice', /恢复公告|恢复招标/],
  ['prequalification_result', /资格预审结果|资审结果|合格申请人名单/],
  ['prequalification_notice', /资格预审公告|预审公告|资审公告/],
  ['single_source_publicity', /单一来源(?:采购)?(?:公示|公告)|拟采用单一来源/],
  ['procurement_intention', /采购意向(?:公开)?|意向公开/],
  ['demand_consultation', /需求(?:意见|公示)|征求意见|市场调研/],
  ['bid_opening_record', /开标(?:记录|结果)|唱标记录/],
  ['invitation_notice', /投标邀请书|邀请招标|邀请公告/],
  ['tender_notice', /招标公告|采购公告|谈判公告|磋商公告|询价公告|比选公告|竞价公告|寻源公告/],
]

export function classifyStage(title, column = '') {
  const text = `${title ?? ''} ${column ?? ''}`
  for (const [code, pattern] of RULES) if (pattern.test(text)) return { code, ...STAGES[code], source: 'rule' }
  return { code: 'other', ...STAGES.other, source: 'rule' }
}

export function summarizeProjectStage(lots) {
  if (!lots.length) return { stageCode: 'other', stageLabel: STAGES.other.label, allTerminal: false, terminalCount: 0, lotCount: 0 }
  const terminalCount = lots.filter(lot => lot.isTerminal).length
  const allTerminal = terminalCount === lots.length
  const unfinished = lots.filter(lot => !lot.isTerminal)
  const selected = allTerminal ? lots : (unfinished.length ? unfinished : lots)
  const stage = selected.map(lot => STAGES[lot.stageCode] ?? STAGES.other).sort((left, right) => left.rank - right.rank)[0]
  return { stageCode: stage === STAGES.other ? 'other' : Object.keys(STAGES).find(code => STAGES[code] === stage), stageLabel: stage.label, allTerminal, terminalCount, lotCount: lots.length }
}

export function stageLabel(code) {
  return STAGES[code]?.label ?? STAGES.other.label
}
