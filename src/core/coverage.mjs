const count = (store, sql, params = []) => Number(store.db.prepare(sql).get(...params)?.count ?? 0)

function countsBy(store, sql, params = []) {
  return Object.fromEntries(store.db.prepare(sql).all(...params).map(row => [row.key ?? 'unknown', Number(row.count ?? 0)]))
}

function parse(value, fallback) {
  try { return JSON.parse(value ?? '') ?? fallback } catch { return fallback }
}

export function buildCoverageReport({ store, config, runId = null, now = () => new Date() }) {
  if (runId && !store.db.prepare('SELECT run_id FROM collection_runs WHERE run_id=?').get(runId)) {
    throw Object.assign(new Error(`RUN_NOT_FOUND: ${runId}`), { code: 'RUN_NOT_FOUND' })
  }
  const runFilter = runId ? 'WHERE run_id=?' : ''
  const params = runId ? [runId] : []
  const runs = store.db.prepare(`SELECT run_id,task_id,status,started_at,finished_at,summary_json,metrics_json FROM collection_runs ${runFilter} ORDER BY started_at DESC LIMIT 20`).all(...params)
  const runStatus = countsBy(store, `SELECT status AS key, COUNT(*) AS count FROM collection_runs ${runFilter} GROUP BY status`, params)
  const sourceStatus = countsBy(store, `SELECT status AS key, COUNT(*) AS count FROM collection_run_sources ${runFilter} GROUP BY status`, params)
  const failures = countsBy(store, `SELECT COALESCE(failure_class,'unknown') AS key, COUNT(*) AS count FROM collection_run_sources ${runFilter} GROUP BY COALESCE(failure_class,'unknown')`, params)
  const sources = store.db.prepare('SELECT id,enabled,health_status,last_success_at FROM sources').all()
  const sourceById = new Map(sources.map(row => [row.id, row]))
  const configuredSources = config ? config.sources.size : sources.length
  const enabledSources = config ? [...config.sources.values()].filter(source => source.enabled).length : sources.filter(row => row.enabled).length
  const fetchedSources = new Set(store.db.prepare(`SELECT DISTINCT source_id FROM collection_run_sources ${runFilter}`).all(...params).map(row => row.source_id)).size

  const evidenceByStatus = countsBy(store, 'SELECT verification_status AS key, COUNT(*) AS count FROM evidence GROUP BY verification_status')
  const evidenceByClaim = countsBy(store, 'SELECT claim_type AS key, COUNT(*) AS count FROM evidence GROUP BY claim_type')
  const evidenceTotal = Object.values(evidenceByStatus).reduce((sum, value) => sum + value, 0)
  const evidenceVerified = (evidenceByStatus.verified_quote ?? 0) + (evidenceByStatus.quote_verified ?? 0)
  const reviewByStatus = countsBy(store, 'SELECT status AS key, COUNT(*) AS count FROM review_items GROUP BY status')
  const decisionsByAssurance = countsBy(store, 'SELECT identity_assurance AS key, COUNT(*) AS count FROM review_decisions GROUP BY identity_assurance')
  const decisionTotal = Object.values(decisionsByAssurance).reduce((sum, value) => sum + value, 0)
  const delegationByRole = countsBy(store, 'SELECT role AS key, COUNT(*) AS count FROM agent_search_delegations GROUP BY role')
  const delegationByStatus = countsBy(store, 'SELECT status AS key, COUNT(*) AS count FROM agent_search_delegations GROUP BY status')
  const missingUsageChildren = count(store, "SELECT COUNT(*) AS count FROM agent_search_delegations WHERE status!='running' AND usage_json IS NULL")
  const reportedChildTokens = Number(store.db.prepare("SELECT COALESCE(SUM(COALESCE(json_extract(usage_json,'$.totalTokens'),0)),0) AS value FROM agent_search_delegations").get()?.value ?? 0)
  const searchStatus = countsBy(store, 'SELECT status AS key, COUNT(*) AS count FROM agent_search_runs GROUP BY status')
  const searchTotal = Object.values(searchStatus).reduce((sum, value) => sum + value, 0)

  const projectsTotal = count(store, 'SELECT COUNT(*) AS count FROM projects')
  const projectsWithBuyer = count(store, 'SELECT COUNT(*) AS count FROM projects WHERE buyer_id IS NOT NULL')
  const projectsWithNumber = count(store, "SELECT COUNT(*) AS count FROM projects WHERE project_number IS NOT NULL AND project_number != ''")
  const noticesTotal = count(store, 'SELECT COUNT(*) AS count FROM notices')
  const noticesWithPublishedAt = count(store, 'SELECT COUNT(*) AS count FROM notices WHERE published_at IS NOT NULL')
  const noticesWithMethod = count(store, 'SELECT COUNT(*) AS count FROM notices WHERE procurement_method_code IS NOT NULL')
  const lotsTotal = count(store, 'SELECT COUNT(*) AS count FROM lots')
  const lotsWithBudget = count(store, 'SELECT COUNT(*) AS count FROM lots WHERE budget_json IS NOT NULL')
  const lotsWithCeiling = count(store, 'SELECT COUNT(*) AS count FROM lots WHERE ceiling_json IS NOT NULL')

  const gaps = []
  const staleSources = sources.filter(row => row.enabled && row.health_status && row.health_status !== 'healthy')
  if (staleSources.length) gaps.push({ code: 'SOURCE_HEALTH', count: staleSources.length, message: `${staleSources.length} 个启用来源健康状态不是 healthy` })
  if (noticesTotal > noticesWithPublishedAt) gaps.push({ code: 'NOTICE_DATE_MISSING', count: noticesTotal - noticesWithPublishedAt, message: `${noticesTotal - noticesWithPublishedAt} 条公告缺少发布时间` })
  if (projectsTotal > projectsWithBuyer) gaps.push({ code: 'PROJECT_BUYER_MISSING', count: projectsTotal - projectsWithBuyer, message: `${projectsTotal - projectsWithBuyer} 个项目缺少采购方` })
  if (evidenceTotal > evidenceVerified) gaps.push({ code: 'EVIDENCE_UNVERIFIED', count: evidenceTotal - evidenceVerified, message: `${evidenceTotal - evidenceVerified} 条证据未通过逐字 quote 校验` })
  if ((reviewByStatus.open ?? 0) > 0) gaps.push({ code: 'REVIEW_OPEN', count: reviewByStatus.open, message: `${reviewByStatus.open} 条复核未处理` })
  if (missingUsageChildren > 0) gaps.push({ code: 'CHILD_USAGE_MISSING', count: missingUsageChildren, message: `${missingUsageChildren} 次子 Agent 派发缺少上报用量` })
  const failedRuns = (runStatus.failed ?? 0) + (runStatus.interrupted ?? 0) + (runStatus.completed_with_errors ?? 0)
  if (failedRuns > 0) gaps.push({ code: 'RUN_INCOMPLETE', count: failedRuns, message: `${failedRuns} 次运行失败、中断或带错误完成` })

  return {
    generatedAt: now().toISOString(),
    scope: { runId: runId ?? null, note: runId ? '运行范围只筛选运行/来源统计；业务对象统计为当前全库' : '当前全库' },
    runs: runs.map(row => ({
      runId: row.run_id,
      taskId: row.task_id,
      status: row.status,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      summary: parse(row.summary_json, {}),
      metrics: parse(row.metrics_json, {}),
    })),
    coverage: {
      sources: { configured: configuredSources, enabled: enabledSources, fetched: fetchedSources, seen: sourceById.size, byStatus: sourceStatus },
      runs: { total: Object.values(runStatus).reduce((sum, value) => sum + value, 0), byStatus: runStatus },
      documents: {
        raw: count(store, 'SELECT COUNT(*) AS count FROM raw_documents'),
        candidates: count(store, 'SELECT COUNT(*) AS count FROM discovery_candidates'),
        candidatesNew: count(store, "SELECT COUNT(*) AS count FROM discovery_candidates WHERE status='new'"),
      },
      business: {
        projects: projectsTotal,
        notices: noticesTotal,
        lots: lotsTotal,
        bids: count(store, 'SELECT COUNT(*) AS count FROM bid_records'),
        awards: count(store, 'SELECT COUNT(*) AS count FROM awards'),
        contracts: count(store, 'SELECT COUNT(*) AS count FROM contracts'),
        manualRecords: count(store, 'SELECT COUNT(*) AS count FROM manual_records'),
      },
      evidence: {
        total: evidenceTotal,
        verified: evidenceVerified,
        unverified: evidenceTotal - evidenceVerified,
        byStatus: evidenceByStatus,
        byClaimType: evidenceByClaim,
      },
      review: {
        open: reviewByStatus.open ?? 0,
        resolved: reviewByStatus.resolved ?? 0,
        dismissed: reviewByStatus.dismissed ?? 0,
        decisions: decisionTotal,
        verifiedHuman: decisionsByAssurance.verified_human ?? 0,
        agentCapable: decisionsByAssurance.agent_capable_channel ?? 0,
        unverified: decisionsByAssurance.unverified ?? 0,
      },
      agentSearch: {
        runs: searchTotal,
        byStatus: searchStatus,
        delegations: {
          total: Object.values(delegationByRole).reduce((sum, value) => sum + value, 0),
          byRole: delegationByRole,
          byStatus: delegationByStatus,
          missingUsageChildren,
          reportedChildTokens,
          tokenBasis: 'reported_child_usage_not_provider_billing',
        },
      },
      fields: {
        projectsWithBuyer,
        projectsWithNumber,
        noticesWithPublishedAt,
        noticesWithMethod,
        lotsWithBudget,
        lotsWithCeiling,
      },
      failures,
      cost: { amountCny: null, status: 'unknown', basis: 'no_provider_billing_feed' },
      accuracy: { status: 'not_evaluated', basis: 'no_independent_human_label_set' },
    },
    gaps,
  }
}
