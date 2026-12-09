import { stageLabel, STAGES } from './stage.mjs'
import { findProjectIdentityCandidates } from './lifecycle.mjs'

const parse = value => { try { return JSON.parse(value ?? 'null') } catch { return null } }
const reported = value => value?.status === 'reported' && value.normalizedCny != null ? Number(value.normalizedCny) : null
const METHOD_LABELS = { open_tendering: '公开招标', invited_tendering: '邀请招标', competitive_negotiation: '竞争性谈判', competitive_consultation: '竞争性磋商', inquiry: '询价', single_source: '单一来源', direct_procurement_single: '单源直接采购', framework_agreement: '框架协议采购', comparison_selection: '比选采购', competitive_bidding: '竞价采购', negotiation_procurement: '谈判采购' }
const DISPOSITION_LABELS = { needs_semantic_review: '待语义复核', confirmed_relevant: '已确认相关', human_excluded: '人工排除', needs_human_review: '需人工复核', no_profile_match: '未命中画像', excluded: '已排除' }
const TRACKING_LABELS = { active: '跟踪中', paused: '已暂停', completed: '已结束' }

function projectIds(store, projectId) {
  const ids = [projectId]
  for (const row of store.db.prepare('SELECT id FROM projects WHERE merge_into_id=?').all(projectId)) ids.push(...projectIds(store, row.id))
  return ids
}

function aggregate(store, project) {
  const ids = projectIds(store, project.id)
  const placeholders = ids.map(() => '?').join(',')
  const buyer = project.buyer_id ? store.db.prepare('SELECT display_name FROM organizations WHERE id=?').get(project.buyer_id)?.display_name ?? null : null
  const notices = store.db.prepare(`SELECT * FROM notices WHERE project_id IN (${placeholders}) ORDER BY COALESCE(published_at,created_at) DESC,rowid DESC`).all(...ids)
  const lots = store.db.prepare(`SELECT l.*,r.project_id FROM lots l JOIN procurement_rounds r ON r.id=l.round_id WHERE r.project_id IN (${placeholders})`).all(...ids)
  const lotIds = lots.map(lot => lot.id)
  const bids = lotIds.length ? store.db.prepare(`SELECT b.*,o.display_name AS supplier_name FROM bid_records b JOIN organizations o ON o.id=b.supplier_id WHERE b.lot_id IN (${lotIds.map(() => '?').join(',')})`).all(...lotIds) : []
  const awards = lotIds.length ? store.db.prepare(`SELECT a.*,o.display_name AS supplier_name FROM awards a JOIN organizations o ON o.id=a.supplier_id WHERE a.lot_id IN (${lotIds.map(() => '?').join(',')})`).all(...lotIds) : []
  const entityKeys = [...lots.map(lot => ['lot', lot.id]), ...ids.map(id => ['project', id])]
  const matches = entityKeys.length ? store.db.prepare(`SELECT * FROM match_results WHERE ${entityKeys.map(() => '(entity_type=? AND entity_id=?)').join(' OR ')} ORDER BY updated_at DESC`).all(...entityKeys.flat()) : []
  const latestMatches = [...matches.reduce((map, match) => {
    const key = `${match.entity_type}:${match.entity_id}`
    if (!map.has(key)) map.set(key, match)
    return map
  }, new Map()).values()]
  const amounts = [
    ...lots.flatMap(lot => [reported(parse(lot.budget_json)), reported(parse(lot.ceiling_json))]),
    ...notices.flatMap(notice => (parse(notice.project_amounts_json) ?? []).map(reported)),
    ...awards.map(award => reported(parse(award.amount_json))),
  ].filter(value => value != null)
  const stage = lots.length ? lots.find(lot => lot.current_stage === project.current_stage_summary) : null
  return {
    id: project.id, projectNumber: project.project_number, projectName: project.project_name, buyerName: buyer, regionRaw: project.region_raw,
    stageCode: project.current_stage_summary ?? stage?.current_stage ?? 'other', stageLabel: stageLabel(project.current_stage_summary ?? stage?.current_stage),
    stageSummary: lots.length ? { lotCount: lots.length, terminalCount: lots.filter(lot => lot.is_terminal).length, stages: [...new Set(lots.map(lot => lot.current_stage))] } : { lotCount: 0, terminalCount: 0, stages: [project.current_stage_summary ?? 'other'] },
    procurementMethods: [...new Set(notices.map(notice => notice.procurement_method_code).filter(Boolean))],
    procurementMethodLabels: [...new Set(notices.map(notice => notice.procurement_method_code).filter(Boolean))].map(code => METHOD_LABELS[code] ?? code),
    latestNoticeAt: notices.map(notice => notice.published_at).filter(Boolean).sort().at(-1) ?? null,
    amountMinCny: amounts.length ? Math.min(...amounts) : null, amountMaxCny: amounts.length ? Math.max(...amounts) : null,
    winners: [...new Set(awards.map(award => award.supplier_name).filter(Boolean))],
    suppliers: [...new Set(bids.map(bid => bid.supplier_name).filter(Boolean))],
    profileIds: [...new Set(latestMatches.flatMap(match => (parse(match.matches_json) ?? []).map(item => item.profileId)).filter(Boolean))],
    dispositions: [...new Set(latestMatches.map(match => match.disposition))],
    sourceIds: [...new Set(notices.map(notice => notice.source_id))],
    originStatus: project.origin_status, trackingStatus: project.tracking_status, lotCount: lots.length, noticeCount: notices.length,
    _search: [project.project_name, project.project_number, buyer, ...notices.flatMap(notice => [notice.title, notice.content_text]), ...bids.map(bid => bid.supplier_name)].filter(Boolean).join(' ').toLowerCase(),
  }
}

function unique(values) {
  return [...new Set(values.filter(value => value != null && value !== ''))].sort((a, b) => String(a).localeCompare(String(b), 'zh-CN'))
}

export function listProjects({ store, filters = {}, page = 1, pageSize = 20, sort = 'latest' }) {
  const rows = store.db.prepare('SELECT * FROM projects WHERE merge_into_id IS NULL').all()
  let items = rows.map(project => aggregate(store, project))
  const sourceRows = store.db.prepare('SELECT id,config_json FROM sources').all().map(row => { let name = row.id; try { name = JSON.parse(row.config_json).name ?? name } catch {} return { value: row.id, label: name } })
  const facets = {
    regions: unique(items.map(item => item.regionRaw)), sources: sourceRows.filter(source => items.some(item => item.sourceIds.includes(source.value))), stages: Object.keys(STAGES).filter(code => items.some(item => item.stageCode === code)).map(code => ({ value: code, label: stageLabel(code) })),
    methods: unique(items.flatMap(item => item.procurementMethods)).map(code => ({ value: code, label: METHOD_LABELS[code] ?? code })), buyers: unique(items.map(item => item.buyerName)), suppliers: unique(items.flatMap(item => [...item.winners, ...item.suppliers])),
    profiles: unique(items.flatMap(item => item.profileIds)), dispositions: unique(items.flatMap(item => item.dispositions)).map(code => ({ value: code, label: DISPOSITION_LABELS[code] ?? code })), trackingStatuses: unique(items.map(item => item.trackingStatus)).map(code => ({ value: code, label: TRACKING_LABELS[code] ?? code })),
  }
  if (filters.keyword) {
    const keyword = String(filters.keyword).trim()
    if (keyword.length >= 3) {
      let ids = []
      try { ids = store.db.prepare('SELECT project_id FROM project_fts WHERE project_fts MATCH ?').all(`"${keyword.replaceAll('"', '""')}"`).map(row => row.project_id) } catch {}
      items = items.filter(item => ids.includes(item.id))
    } else items = items.filter(item => item._search.includes(keyword.toLowerCase()))
  }
  const includes = (value, selected) => !selected?.length || selected.includes(value)
  items = items.filter(item => {
    if (filters.regions?.length && !filters.regions.some(region => item.regionRaw?.includes(region))) return false
    if (!includes(item.stageCode, filters.stages)) return false
    if (filters.methods?.length && !filters.methods.some(method => item.procurementMethods.includes(method))) return false
    if (filters.sources?.length && !filters.sources.some(source => item.sourceIds.includes(source))) return false
    if (filters.buyer && !item.buyerName?.includes(filters.buyer)) return false
    if (filters.supplier && ![...item.winners, ...item.suppliers].some(name => name?.includes(filters.supplier))) return false
    if (filters.profiles?.length && !filters.profiles.some(profile => item.profileIds.includes(profile))) return false
    if (filters.dispositions?.length && !filters.dispositions.some(disposition => item.dispositions.includes(disposition))) return false
    if (!includes(item.trackingStatus, filters.trackingStatuses)) return false
    if (filters.originStatus && item.originStatus !== filters.originStatus) return false
    if (filters.from && item.latestNoticeAt && item.latestNoticeAt.slice(0, 10) < filters.from) return false
    if (filters.to && item.latestNoticeAt && item.latestNoticeAt.slice(0, 10) > filters.to) return false
    if (filters.minAmount != null || filters.maxAmount != null) {
      if (item.amountMinCny == null) { if (filters.includeUnknownAmount === false) return false }
      else {
        if (filters.minAmount != null && item.amountMaxCny < filters.minAmount) return false
        if (filters.maxAmount != null && item.amountMinCny > filters.maxAmount) return false
      }
    }
    return true
  })
  items.sort((left, right) => {
    const direction = filters.sortOrder === 'asc' ? 1 : -1
    if (sort === 'name') return direction * left.projectName.localeCompare(right.projectName, 'zh-CN')
    if (sort === 'amount') return direction * ((left.amountMaxCny ?? -1) - (right.amountMaxCny ?? -1))
    const comparison = (left.latestNoticeAt ?? '').localeCompare(right.latestNoticeAt ?? '')
    return direction === -1 ? -comparison : comparison
  })
  const total = items.length
  const size = Math.max(1, Math.min(100, Number(pageSize) || 20))
  const currentPage = Math.max(1, Number(page) || 1)
  const paged = items.slice((currentPage - 1) * size, currentPage * size).map(({ _search, ...item }) => item)
  return { items: paged, total, page: currentPage, pageSize: size, totalPages: Math.max(1, Math.ceil(total / size)), facets, appliedFilters: filters }
}

export function getProjectDetail({ store, projectId }) {
  const project = store.db.prepare('SELECT * FROM projects WHERE id=?').get(projectId)
  if (!project) throw Object.assign(new Error('PROJECT_NOT_FOUND'), { code: 'PROJECT_NOT_FOUND' })
  const ids = projectIds(store, projectId)
  const placeholders = ids.map(() => '?').join(',')
  const notices = store.db.prepare(`SELECT n.* FROM notices n WHERE n.project_id IN (${placeholders}) ORDER BY COALESCE(n.published_at,n.created_at),n.rowid`).all(...ids).map(notice => {
    const source = store.db.prepare('SELECT config_json FROM sources WHERE id=?').get(notice.source_id)
    let sourceName = notice.source_id
    try { sourceName = JSON.parse(source?.config_json ?? '{}').name ?? sourceName } catch {}
    return {
      id: notice.id, title: notice.title, url: notice.url, sourceId: notice.source_id, sourceName,
      stageCode: notice.stage_code, stageLabel: stageLabel(notice.stage_code), publishedAt: notice.published_at,
      procurementMethodCode: notice.procurement_method_code, procurementMethodLabel: notice.procurement_method_raw,
      sourceRole: notice.source_role, isOriginal: notice.source_role === 'original_publisher' || notice.source_role === 'authorized_api', canonicalNoticeId: notice.canonical_notice_id,
    }
  })
  const lots = store.db.prepare(`SELECT l.* FROM lots l JOIN procurement_rounds r ON r.id=l.round_id WHERE r.project_id IN (${placeholders}) ORDER BY l.created_at,l.rowid`).all(...ids).map(lot => ({
    id: lot.id, lotName: lot.lot_name, subjectRaw: lot.subject_raw, currentStage: lot.current_stage, stageLabel: stageLabel(lot.current_stage), isTerminal: Boolean(lot.is_terminal),
    budget: parse(lot.budget_json), ceiling: parse(lot.ceiling_json), trackingStatus: lot.tracking_status,
  }))
  const entityKeys = [...lots.map(lot => ['lot', lot.id]), ...ids.map(id => ['project', id])]
  const matches = store.db.prepare(`SELECT * FROM match_results WHERE ${entityKeys.map(() => '(entity_type=? AND entity_id=?)').join(' OR ')} ORDER BY updated_at DESC`).all(...entityKeys.flat()).map(match => ({ ...match, matches: parse(match.matches_json), exclusionTerms: parse(match.exclusion_json) }))
  const evidence = store.db.prepare(`SELECT * FROM evidence WHERE ${entityKeys.map(() => '(entity_type=? AND entity_id=?)').join(' OR ')} ORDER BY created_at DESC LIMIT 200`).all(...entityKeys.flat()).map(item => ({ ...item, extracted: parse(item.extracted_json) }))
  const lotIds = lots.map(lot => lot.id)
  const bids = lotIds.length ? store.db.prepare(`SELECT b.*,o.display_name AS supplier_name FROM bid_records b JOIN organizations o ON o.id=b.supplier_id WHERE b.lot_id IN (${lotIds.map(() => '?').join(',')})`).all(...lotIds).map(bid => ({ ...bid, price: parse(bid.price_json) })) : []
  const awards = lotIds.length ? store.db.prepare(`SELECT a.*,o.display_name AS supplier_name FROM awards a JOIN organizations o ON o.id=a.supplier_id WHERE a.lot_id IN (${lotIds.map(() => '?').join(',')})`).all(...lotIds).map(award => ({ ...award, amount: parse(award.amount_json) })) : []
  const reviewItems = store.db.prepare(`SELECT * FROM review_items WHERE status='open' AND ${entityKeys.map(() => '(entity_type=? AND entity_id=?)').join(' OR ')}`).all(...entityKeys.flat())
  const { _search, ...projectSummary } = aggregate(store, project)
  return { project: projectSummary, lots, notices, matches, evidence, bids, awards, mergeCandidates: findProjectIdentityCandidates({ store, projectId }), reviewItems }
}
