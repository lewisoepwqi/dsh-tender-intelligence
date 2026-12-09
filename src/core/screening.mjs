import { normalizeWhitespace } from './util.mjs'

const includesTerm = (text, term) => normalizeWhitespace(term) && text.toLocaleLowerCase('zh-CN').includes(normalizeWhitespace(term).toLocaleLowerCase('zh-CN'))
const unique = values => [...new Set(values)]

export function screenEntity({ text, targetProfiles, entityType = 'project', entityKey = 'project', context = {} }) {
  const content = normalizeWhitespace(text)
  const matches = []
  const exclusions = []
  for (const profile of targetProfiles.profiles) {
    if (profile.enabled === false) continue
    if (profile.regions?.length && context.regionRaw && !profile.regions.some(region => String(context.regionRaw).includes(region))) continue
    if (profile.stages?.length && context.stageRaw && !profile.stages.some(stage => String(context.stageRaw).includes(stage))) continue
    if (typeof profile.minimumAmountCny === 'number' && typeof context.amountCny === 'number' && context.amountCny < profile.minimumAmountCny) continue
    if (typeof profile.maximumAmountCny === 'number' && typeof context.amountCny === 'number' && context.amountCny > profile.maximumAmountCny) continue
    const dictionaryModules = targetProfiles.dictionaries?.modules
    const dictionaryIds = dictionaryModules ? new Set(dictionaryModules.map(module => module.id)) : null
    const modules = targetProfiles.modules.filter(module => {
      if (!((module.profileId ?? targetProfiles.version) === profile.id || targetProfiles.profiles.length === 1)) return false
      if (module.id === profile.id) return true
      if (Array.isArray(profile.moduleIds) && !profile.moduleIds.includes(module.id)) return false
      if (Array.isArray(profile.moduleIds) && dictionaryIds && !dictionaryIds.has(module.id)) return false
      return true
    })
    const selectedModules = (dictionaryModules ?? []).filter(module => profile.moduleIds?.includes(module.id))
    const profileModules = profile.modules?.length && ['positiveTerms', 'broadTerms', 'serviceTerms', 'excludeTerms'].some(key => profile[key]?.length) ? [{
      id: `${profile.id}-profile-terms`, primaryModule: profile.name, moduleName: profile.name,
      keywords: profile.positiveTerms ?? [], broadTerms: profile.broadTerms ?? [], serviceTerms: profile.serviceTerms ?? [], excludeTerms: profile.excludeTerms ?? [],
    }] : []
    const combinedModules = [...selectedModules.map(module => ({
      id: module.id, primaryModule: module.name, moduleName: module.name,
      keywords: module.keywords ?? [], broadTerms: [], serviceTerms: [], excludeTerms: [],
    })), ...profileModules, ...modules.filter(module => !dictionaryIds?.has(module.id))]
    const seenModules = new Set()
    for (const module of combinedModules) {
      if (seenModules.has(module.id)) continue
      seenModules.add(module.id)
      const moduleRule = targetProfiles.matching?.moduleRules?.[module.id]
      if (moduleRule?.requireAny?.length && !moduleRule.requireAny.some(term => includesTerm(content, term))) continue
      const positive = (module.keywords ?? []).filter(term => includesTerm(content, term))
      const broad = (module.broadTerms ?? []).filter(term => includesTerm(content, term))
      const service = (module.serviceTerms ?? []).filter(term => includesTerm(content, term))
      const excluded = (module.excludeTerms ?? []).filter(term => includesTerm(content, term))
      exclusions.push(...excluded)
      if (positive.length > 0 || (broad.length > 0 && service.length > 0)) {
        matches.push({
          profileId: profile.id,
          moduleId: module.id,
          primaryModule: module.primaryModule ?? null,
          moduleName: module.moduleName ?? module.id,
          matchedTerms: unique([...positive, ...broad, ...service]),
          exclusionTerms: unique(excluded),
          matchMethod: 'deterministic_keyword_candidate',
        })
      }
    }
  }
  let disposition = 'no_profile_match'
  if (matches.length > 0) disposition = 'needs_semantic_review'
  else if (exclusions.length > 0) disposition = 'excluded'
  return {
    profileVersion: targetProfiles.version,
    entityType,
    entityKey,
    disposition,
    matches,
    exclusionTerms: unique(exclusions),
    semanticRelevance: null,
    biddingFeasibility: null,
    businessValue: null,
    reviewRequired: disposition === 'needs_semantic_review',
    reason: matches.length > 0
      ? 'Keyword candidate only; business relevance requires semantic review.'
      : exclusions.length > 0 ? 'Matched configured exclusion terms without a positive module match.' : 'No configured module keyword matched.',
  }
}

function reportedAmount(values) {
  for (const value of values) {
    if (value?.status === 'reported' && value.normalizedCny != null) {
      const amount = Number(value.normalizedCny)
      if (Number.isFinite(amount)) return amount
    }
  }
  return null
}

export function screenNotice({ notice, targetProfiles }) {
  if (notice.lots?.length) {
    return notice.lots.map(lot => screenEntity({
      text: [notice.title, notice.overviewText, lot.lotName, lot.subjectRaw, lot.contextText ?? lot.contentText].filter(Boolean).join(' '),
      targetProfiles,
      context: {
        regionRaw: notice.regionRaw,
        stageRaw: notice.stageRaw ?? notice.title,
        amountCny: reportedAmount([lot.ceiling, lot.budget, ...(notice.projectAmounts ?? [])]),
      },
      entityType: 'lot',
      entityKey: lot.lotKey,
    }))
  }
  return [screenEntity({
    text: [notice.title, notice.projectName, notice.contentText].filter(Boolean).join(' '),
    targetProfiles,
    context: {
      regionRaw: notice.regionRaw,
      stageRaw: notice.stageRaw ?? notice.title,
      amountCny: reportedAmount(notice.projectAmounts ?? []),
    },
    entityType: 'project',
    entityKey: notice.projectNumber ?? notice.sourceNoticeId,
  })]
}
