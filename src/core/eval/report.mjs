export const SCENARIO_CATALOG = [
  'ordinary_project', 'multi_lot', 'same_url_multi_lot', 'lifecycle_stages', 'same_supplier_different_lots',
  'multiple_candidates', 'multiple_winners', 'consortium', 'duplicate_republication', 'similar_names',
  'reprocurement', 'missing_fields', 'amount_unit_anomaly', 'non_numeric_lot', 'page_unavailable',
  'malicious_external_instruction', 'duplicate_execution', 'interruption_recovery', 'discovery',
  'single_lot_variant', 'legacy_development_material',
]

export const measured = (value, n, basis) => ({ value, status: 'measured', n, basis })
export const notEvaluated = (reason, n = 0) => ({ value: null, status: 'not_evaluated', n, reason })
export const notApplicable = reason => ({ value: null, status: 'not_applicable', n: 0, reason })
export const unknown = basis => ({ value: null, status: 'unknown', n: 0, basis })

export function scenarioCoverage(samples) {
  const covered = new Map()
  for (const sample of samples) {
    for (const scenario of sample.scenarios ?? []) {
      if (!covered.has(scenario)) covered.set(scenario, [])
      covered.get(scenario).push(sample.sampleId)
    }
  }
  return Object.fromEntries(SCENARIO_CATALOG.map(scenario => [scenario, {
    status: covered.has(scenario) ? 'covered' : 'missing',
    sampleIds: covered.get(scenario) ?? [],
  }]))
}

function metricValue(metric) {
  if (metric.value === null || metric.value === undefined) return metric.status
  if (typeof metric.value === 'number') return Number.isInteger(metric.value) ? String(metric.value) : String(Number(metric.value.toFixed(6)))
  return String(metric.value)
}

export function renderMarkdownReport(report) {
  const lines = [
    '# 招投标情报评估报告',
    '',
    `- 生成时间：${report.generatedAt}`,
    `- 数据集：\`${report.dataset.id}\` / \`${report.dataset.version}\``,
    `- Manifest SHA-256：\`${report.dataset.manifestHash}\``,
    `- Split：\`${report.dataset.split}\`（样本 ${report.dataset.sampleCount}，实际尝试 ${report.dataset.attemptedCount}）`,
    `- 模式：\`${report.mode}\`；状态：**${report.status}**`,
    `- 包版本：\`${report.code.packageVersion}\`；代码 SHA-256：\`${report.code.codeHash}\``,
    `- Node：\`${report.code.nodeVersion}\`；DSH：\`${report.code.dshVersion ?? 'unknown'}\`（声明范围 \`${report.code.dshDeclaredRange}\`）`,
    `- 配置哈希：\`${report.config.configHash}\`；画像版本：\`${report.config.targetProfileVersion}\`；规则版本：\`${report.config.rulePackVersion}\``,
    '',
    '> 测试数量和工程指标不代表业务准确率。没有人工确认标签的准确率、精确率、召回率均为未评估。',
    '',
    '## 指标',
    '',
    '| 指标 | 值 | 状态 | n | 依据/原因 |',
    '|---|---|---|---:|---|',
  ]
  for (const [group, metrics] of Object.entries(report.metrics)) {
    for (const [name, metric] of Object.entries(metrics)) {
      lines.push(`| ${group}.${name} | ${metricValue(metric)} | ${metric.status} | ${metric.n ?? 0} | ${metric.basis ?? metric.reason ?? ''} |`)
    }
  }
  lines.push('', '## 样本结果', '', '| 样本 | 来源类型 | 状态 | 获取成功 | 解析失败 | 首次业务新增 | 二次业务新增 | 输出一致 |', '|---|---|---|---:|---:|---:|---:|---|')
  for (const sample of report.samples) {
    lines.push(`| ${sample.sampleId} | ${sample.origin} | ${sample.status} | ${sample.documentsSucceeded ?? '-'} | ${sample.documentsFailed ?? '-'} | ${sample.businessRecordsNew ?? '-'} | ${sample.secondRunBusinessRecordsNew ?? '-'} | ${sample.outputConsistency ?? '-'} |`)
  }
  lines.push('', '## 场景覆盖', '', '| 场景 | 状态 | 样本 |', '|---|---|---|')
  for (const [scenario, coverage] of Object.entries(report.scenarioCoverage)) {
    lines.push(`| ${scenario} | ${coverage.status} | ${coverage.sampleIds.join(', ') || '缺样本'} |`)
  }
  if (report.warnings.length) {
    lines.push('', '## 警告', '')
    for (const warning of report.warnings) lines.push(`- ${warning.code}: ${warning.message}`)
  }
  lines.push('', '## 边界', '')
  lines.push('- 原始来源验证率仅验证 manifest 中的离线快照哈希，不代表本次在线访问成功。')
  lines.push('- 自主发现模式本阶段只做搜索提示约束检查，不执行联网发现，也不计算发现召回率。')
  lines.push('- 独立评估集为空时，不得把开发集结果解释为独立评估结论。')
  lines.push('')
  return lines.join('\n')
}
