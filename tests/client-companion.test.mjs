import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

let registration
globalThis.window = { __ModuleLoader__: { load: value => { registration = value } } }
globalThis.document = { createElement: () => ({ textContent: '', remove() {} }), head: { appendChild() {} } }
await import('../src/client/client.js')

const React = { createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }) }
const exports = registration.factory(() => React)

test('the companion styles consume DSH theme tokens and include a dark fallback', () => {
  const source = readFileSync(new URL('../src/client/client.js', import.meta.url), 'utf8')
  assert.ok(source.includes('var(--dsw-alias-bg-base'))
  assert.ok(source.includes('var(--dsw-alias-label-primary'))
  assert.ok(source.includes('var(--dsw-alias-border-l2'))
  assert.ok(source.includes('@media(prefers-color-scheme:dark)'))
  assert.ok(source.includes('--ti-bg:#151517'))
  assert.equal(source.includes('background:#fff'), false)
})

test('the companion client registers the Plugins page and business summary', () => {
  assert.equal(registration.id, 'dsh-tender-intelligence')
  assert.deepEqual(exports.inject, ['slots'])
  let definition
  let component
  const ctx = {
    effect: factory => factory(),
    slots: {
      inject: (name, factory) => { assert.equal(name, 'plugins.item'); return factory() },
      register: (value, view) => { definition = value; component = view; return () => {} },
    },
  }
  exports.apply(ctx)
  assert.equal(definition.id, 'tender-intelligence-companion')
  assert.equal(definition.label(), '招投标助手')
  const summary = component({ view: 'summary' })
  assert.ok(JSON.stringify(summary).includes('维护采集来源与版本'))
})

test('the profile manager exposes every editable field and the versioned profile APIs', () => {
  const source = readFileSync(new URL('../src/client/client.js', import.meta.url), 'utf8')
  assert.ok(source.includes('function ProfileManager'))
  assert.ok(source.includes('function ProfileEditor'))
  for (const field of ['id', 'name', 'enabled', 'description', 'priority', 'positiveTerms', 'broadTerms', 'serviceTerms', 'excludeTerms', 'regions', 'stages', 'minimumAmountCny', 'maximumAmountCny', 'moduleIds', 'industries', 'unitTypes', 'tags']) {
    assert.ok(source.includes(field), `missing profile field: ${field}`)
  }
  for (const example of ['positive', 'negative', 'boundary']) {
    assert.ok(source.includes(`${example}Examples`), `missing ${example} examples editor`)
  }
  for (const path of ['profiles', 'profiles/save', 'profiles/dictionaries', 'profiles/rollback', 'profiles/rematch']) {
    assert.ok(source.includes(`'${path}'`), `missing profile API path: ${path}`)
  }
  assert.ok(source.includes('expectedCurrentVersionId: data.currentVersionId'))
  assert.ok(source.includes('requestedBy: actor'))
  assert.ok(source.includes('dictionary: dictionaryTab, entries, actor'))
  assert.ok(source.includes("key === 'moduleIds' ? 'modules' : key"))
  assert.ok(source.includes('create: !draft?.profile?.id'))
})

test('profile deletion archives, dictionaries preserve entries, and rematching stays manual and reviewable', () => {
  const source = readFileSync(new URL('../src/client/client.js', import.meta.url), 'utf8')
  assert.ok(source.includes("status: 'archived'"))
  assert.ok(source.includes('enabled: false'))
  assert.equal(source.includes('profiles/delete'), false)
  assert.ok(source.includes("filter(version => version.status === 'applied')"))
  assert.ok(source.includes('按当前画像重新匹配'))
  assert.ok(source.includes('仅在你点击按钮后运行'))
  assert.ok(source.includes('关键词匹配仍需人工复核'))
  assert.ok(source.includes('命中不等于确认商机'))
  assert.ok(source.includes('模块、行业、单位性质、标签作为 Agent 检索目标'))
  assert.ok(source.includes('其他既有字段会原样保留'))
  assert.ok(source.includes("className: tab === 'profiles' ? 'active' : ''"))
  assert.ok(source.includes("switchTab('profiles')"))
  assert.ok(source.includes("switchTab('wizard')"))
  assert.ok(source.includes('.dictionary-options'))
  assert.ok(source.includes('input[type=number]'))
})

test('the project library tab preserves the existing workbench views', () => {
  const source = readFileSync(new URL('../src/client/client.js', import.meta.url), 'utf8')
  assert.ok(source.includes('function ProjectLibrary'))
  assert.ok(source.includes('function ProjectDetail'))
  assert.ok(source.includes("tab === 'projects' ? 'active' : ''"))
  assert.ok(source.includes("switchTab('projects')"))
  for (const view of ['wizard', 'sources', 'profiles']) {
    assert.ok(source.includes(`switchTab('${view}')`))
  }
  assert.ok(source.includes('历史 Excel 数据不在此列表中'))
  assert.ok(source.includes('阶段以各标包公告记录为准，再汇总到项目'))
})

test('the project list uses the paginated, faceted API and exposes all required columns', () => {
  const source = readFileSync(new URL('../src/client/client.js', import.meta.url), 'utf8')
  assert.ok(source.includes('projects?filters=${encodeURIComponent(JSON.stringify(projectRequestFilters(filters)))}'))
  assert.ok(source.includes('regions: list(filters.region)'))
  assert.ok(source.includes('trackingStatuses: list(filters.trackingStatus)'))
  assert.ok(source.includes("sort: filters.sortBy === 'projectName' ? 'name'"))
  for (const field of ['projectNumber', 'projectName', 'buyerName', 'regionRaw', 'stageSummary', 'procurementMethodLabels', 'latestNoticeAt', 'amountMinCny', 'amountMaxCny', 'winners', 'suppliers', 'profileIds', 'dispositions', 'sourceIds', 'originStatus', 'trackingStatus', 'lotCount', 'noticeCount']) {
    assert.ok(source.includes(field), `missing project list field: ${field}`)
  }
  for (const facet of ['regions', 'sources', 'stages', 'methods', 'buyers', 'suppliers', 'profiles', 'dispositions', 'trackingStatuses']) {
    assert.ok(source.includes(facet), `missing project facet: ${facet}`)
  }
  for (const filter of ['keyword', 'publishedFrom', 'publishedTo', 'region', 'sourceId', 'stage', 'method', 'buyer', 'supplier', 'amountMinCny', 'amountMaxCny', 'includeUnknownAmount', 'profileId', 'disposition', 'trackingStatus', 'originStatus', 'page', 'pageSize', 'sortBy', 'sortOrder']) {
    assert.ok(source.includes(filter), `missing project filter: ${filter}`)
  }
  assert.ok(source.includes('上一页'))
  assert.ok(source.includes('下一页'))
})

test('project details expose lot stages, notice timeline, evidence, bids and merge candidates', () => {
  const source = readFileSync(new URL('../src/client/client.js', import.meta.url), 'utf8')
  assert.ok(source.includes('projects/detail?id=${encodeURIComponent(projectId)}'))
  for (const field of ['lots', 'notices', 'matches', 'evidence', 'bids', 'mergeCandidates', 'reviewItems']) {
    assert.ok(source.includes(field), `missing project detail field: ${field}`)
  }
  for (const field of ['lotName', 'subjectRaw', 'currentStage', 'isTerminal', 'budget', 'ceiling', 'title', 'url', 'sourceName', 'publishedAt', 'procurementMethodLabel', 'sourceRole', 'isOriginal', 'quote', 'confidence', 'reasons']) {
    assert.ok(source.includes(field), `missing project detail display field: ${field}`)
  }
  assert.ok(source.includes('rel: \'noreferrer noopener\''))
  assert.ok(source.includes('公告时间线'))
  assert.ok(source.includes('字段证据'))
  assert.ok(source.includes('竞对与报价'))
  assert.ok(source.includes('画像匹配与理由'))
  assert.ok(source.includes('疑似同一项目'))
})

test('project merge, split, tracking and export use guarded non-destructive APIs', () => {
  const source = readFileSync(new URL('../src/client/client.js', import.meta.url), 'utf8')
  assert.ok(source.includes("perform('projects/merge'"))
  assert.ok(source.includes("perform('projects/split'"))
  assert.ok(source.includes("perform('projects/tracking'"))
  assert.ok(source.includes("api('projects/export'"))
  for (const field of ['sourceProjectId', 'targetProjectId', 'expectedUpdatedAt', 'projectId', "status: project.trackingStatus === 'paused' ? 'active' : 'paused'", 'filters: projectRequestFilters(filters), format: exportFormat', 'owner: exportOwner.trim()']) {
    assert.ok(source.includes(field), `missing project mutation/export field: ${field}`)
  }
  assert.ok(source.includes('window.confirm'))
  assert.ok(source.includes('此操作非破坏性'))
  assert.ok(source.includes('合并/拆分理由'))
  assert.ok(source.includes('actor.trim()'))
  assert.ok(source.includes('rationale.trim()'))
  for (const format of ['jsonl', 'csv', 'xlsx']) {
    assert.ok(source.includes(`value: '${format}'`))
  }
  assert.ok(source.includes('临时负责人（不保存）'))
  assert.ok(source.includes('Uint8Array.from(atob(value.content)'))
  assert.ok(source.includes('URL.revokeObjectURL(url)'))
})

test('the deliverables tab exposes coverage, client-ready checks and versioned saves', () => {
  const source = readFileSync(new URL('../src/client/client.js', import.meta.url), 'utf8')
  assert.ok(source.includes('function DeliverablesPanel'))
  assert.ok(source.includes("tab === 'deliverables' ? 'active' : ''"))
  assert.ok(source.includes("switchTab('deliverables')"))
  assert.ok(source.includes("api('coverage')"))
  assert.ok(source.includes("api('deliverables')"))
  assert.ok(source.includes("api('deliverables/save'"))
  assert.ok(source.includes('requireVerifiedHuman'))
  assert.ok(source.includes('not_evaluated'))
  assert.ok(source.includes('clientReady'))
})

test('the project library includes theme-aware responsive, loading, error and empty states', () => {
  const source = readFileSync(new URL('../src/client/client.js', import.meta.url), 'utf8')
  assert.ok(source.includes('.filter-grid'))
  assert.ok(source.includes('.project-row'))
  assert.ok(source.includes('.timeline-item'))
  assert.ok(source.includes('@media(max-width:860px)'))
  assert.ok(source.includes('@media(max-width:720px)'))
  assert.ok(source.includes('@media(prefers-color-scheme:dark)'))
  assert.ok(source.includes("'aria-busy': loading"))
  assert.ok(source.includes("role: 'alert'"))
  assert.ok(source.includes('没有符合当前筛选条件的项目'))
  assert.ok(source.includes('暂无疑似同一项目'))
})

test('the Agent search tab uses the run APIs and keeps asynchronous submission honest', () => {
  const source = readFileSync(new URL('../src/client/client.js', import.meta.url), 'utf8')
  assert.ok(source.includes('function AgentSearchPanel'))
  assert.ok(source.includes("'Agent检索'"))
  assert.ok(source.includes("tab === 'agent-search' ? 'active' : ''"))
  for (const path of ['agent-search/config', 'agent-search/runs', 'agent-search/run']) {
    assert.ok(source.includes(`'${path}'`), `missing Agent search API: ${path}`)
  }
  assert.ok(source.includes('agent-search/status?searchId=${encodeURIComponent(searchId)}'))
  for (const field of ['actor', 'mode', 'profileIds', 'sourceIds', 'projectId', 'budget']) {
    assert.ok(source.includes(field), `missing Agent run field: ${field}`)
  }
  for (const mode of ['discovery', 'tracking', 'project']) {
    assert.ok(source.includes(`value: '${mode}'`))
  }
  assert.ok(source.includes('agentSearchStatusBadge(queued.status)'))
  assert.ok(source.includes("queued: '排队中'"))
  assert.ok(source.includes('queued.sessionId'))
  assert.ok(source.includes('queued.searchId'))
  assert.ok(source.includes('当前状态为 queued（排队中），不是已完成'))
  assert.ok(source.includes('Agent 在 DSH Session 中异步执行'))
  assert.ok(source.includes('trace 需刷新查看'))
  assert.ok(source.includes('不是供应商账单'))
  assert.ok(source.includes('聚合站只作线索'))
})

test('Agent search lists runs, budget usage and every trace field without duplicating budget editing', () => {
  const source = readFileSync(new URL('../src/client/client.js', import.meta.url), 'utf8')
  assert.ok(source.includes("api('agent-search/runs')"))
  assert.ok(source.includes('AgentSearchDelegations'))
  assert.ok(source.includes('子 Agent 派发（实际 / 上限）'))
  assert.ok(source.includes('子 Agent Token（上报 / 上限）'))
  assert.ok(source.includes('有页面未完成独立复核'))
  assert.ok(source.includes('delegationStatusBadge'))
  assert.ok(source.includes("reviewer: '复核'"))
  assert.ok(source.includes('SnapshotUploadCard'))
  assert.ok(source.includes('上传原文快照'))
  assert.ok(source.includes('导入快照'))
  assert.ok(source.includes('BatchImportCard'))
  assert.ok(source.includes('批量导入'))
  assert.ok(source.includes('确认导入 YAML'))
  assert.ok(source.includes('确认导入 Excel'))
  assert.ok(source.includes('run.searchId'))
  assert.ok(source.includes('run.runId'))
  assert.ok(source.includes('run.createdAt'))
  for (const field of ['action', 'query', 'reason', 'resultCount', 'error']) {
    assert.ok(source.includes(`['${field}'`), `missing trace field: ${field}`)
  }
  for (const field of ['budget?.maxSearchRequests', 'budget?.maxDetailFetches', 'budget?.maxIterations', 'budget?.maxTokens', 'budget?.maxDurationSeconds', 'spent?.searchRequests', 'spent?.detailFetches', 'spent?.iterations', 'spent?.tokensEstimated']) {
    assert.ok(source.includes(field), `missing budget/usage field: ${field}`)
  }
  assert.ok(source.includes('function AgentSearchUsage'))
  assert.ok(source.includes('function AgentSearchTrace'))
  assert.ok(source.includes('function AgentBudgetPanel'))
  assert.ok(source.includes('h(AgentBudgetPanel)'))
  assert.ok(source.includes('预算编辑保留在“来源管理”页，本页不重复配置'))
})

test('project details can prefill a single-project Agent investigation', () => {
  const source = readFileSync(new URL('../src/client/client.js', import.meta.url), 'utf8')
  assert.ok(source.includes('function ProjectDetail({ projectId, onChanged, onInvestigate })'))
  assert.ok(source.includes('function ProjectLibrary({ onInvestigate })'))
  assert.ok(source.includes('onInvestigate?.(project.id ?? projectId)'))
  assert.ok(source.includes('Agent 补充调查'))
  assert.ok(source.includes('const investigateProject = projectId =>'))
  assert.ok(source.includes("setAgentProjectId(projectId)"))
  assert.ok(source.includes("switchTab('agent-search')"))
  assert.ok(source.includes('initialProjectId: agentProjectId'))
  assert.ok(source.includes("useState(initialProjectId ? 'project' : 'discovery')"))
  assert.ok(source.includes('useState(initialProjectId)'))
  assert.ok(source.includes('已从项目详情预填项目 ID'))
})
