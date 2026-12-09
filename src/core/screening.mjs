import { normalizeWhitespace } from './util.mjs'

const includesTerm = (text, term) => normalizeWhitespace(term) && text.toLocaleLowerCase('zh-CN').includes(normalizeWhitespace(term).toLocaleLowerCase('zh-CN'))
const unique = values => [...new Set(values)]

export function screenEntity({ text, targetProfiles, entityType = 'project', entityKey = 'project' }) {
  const content = normalizeWhitespace(text)
  const matches = []
  const exclusions = []
  for (const profile of targetProfiles.profiles) {
    if (profile.enabled === false) continue
    const modules = targetProfiles.modules.filter(module => (module.profileId ?? targetProfiles.version) === profile.id || targetProfiles.profiles.length === 1)
    for (const module of modules) {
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

export function screenNotice({ notice, targetProfiles }) {
  if (notice.lots?.length) {
    return notice.lots.map(lot => screenEntity({
      text: [notice.title, notice.overviewText, lot.lotName, lot.subjectRaw, lot.contextText ?? lot.contentText].filter(Boolean).join(' '),
      targetProfiles,
      entityType: 'lot',
      entityKey: lot.lotKey,
    }))
  }
  return [screenEntity({
    text: [notice.title, notice.projectName, notice.contentText].filter(Boolean).join(' '),
    targetProfiles,
    entityType: 'project',
    entityKey: notice.projectNumber ?? notice.sourceNoticeId,
  })]
}
