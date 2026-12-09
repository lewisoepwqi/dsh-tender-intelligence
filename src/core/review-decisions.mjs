import { newId, nowIso } from './util.mjs'

const STATUS_BY_DECISION = {
  resolve: 'resolved',
  dismiss: 'dismissed',
  reopen: 'open',
  confirm_relevant: 'resolved',
  not_relevant: 'dismissed',
  information_issue: 'open',
}

const MATCH_STATE_BY_DECISION = {
  confirm_relevant: { disposition: 'confirmed_relevant', reviewRequired: 0 },
  not_relevant: { disposition: 'human_excluded', reviewRequired: 0 },
  information_issue: { disposition: 'needs_human_review', reviewRequired: 1 },
  reopen: { disposition: 'needs_human_review', reviewRequired: 1 },
}

const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })

export function recordHumanDecision({ store, reviewItemId, decision, decidedBy, rationale, supersedesId = null }) {
  if (!Object.hasOwn(STATUS_BY_DECISION, decision)) throw fail('DECISION_INVALID', `decision must be one of ${Object.keys(STATUS_BY_DECISION).join(', ')}`)
  if (typeof decidedBy !== 'string' || !decidedBy.trim()) throw fail('DECIDED_BY_REQUIRED', 'an explicit human actor is required')
  if (typeof rationale !== 'string' || !rationale.trim()) throw fail('RATIONALE_REQUIRED', 'a rationale is required')
  const reviewItem = store.db.prepare('SELECT * FROM review_items WHERE id=?').get(reviewItemId)
  if (!reviewItem) throw fail('REVIEW_ITEM_NOT_FOUND', reviewItemId)
  if (supersedesId) {
    const previous = store.db.prepare('SELECT * FROM review_decisions WHERE id=?').get(supersedesId)
    if (!previous) throw fail('SUPERSEDES_NOT_FOUND', supersedesId)
    if (previous.review_item_id !== reviewItemId) throw fail('SUPERSEDES_REVIEW_ITEM_MISMATCH', 'superseded decision belongs to another review item')
  }
  const matchState = MATCH_STATE_BY_DECISION[decision]
  let profileVersion = null
  try { profileVersion = JSON.parse(reviewItem.details_json)?.profileVersion ?? null } catch {}
  const match = matchState
    ? profileVersion
      ? store.db.prepare('SELECT * FROM match_results WHERE entity_type=? AND entity_id=? AND profile_version=? ORDER BY updated_at DESC LIMIT 1').get(reviewItem.entity_type, reviewItem.entity_id, String(profileVersion))
      : store.db.prepare('SELECT * FROM match_results WHERE entity_type=? AND entity_id=? ORDER BY updated_at DESC LIMIT 1').get(reviewItem.entity_type, reviewItem.entity_id)
    : null
  if (matchState && decision !== 'reopen' && !match) throw fail('MATCH_RESULT_NOT_FOUND', `${reviewItem.entity_type}:${reviewItem.entity_id}`)
  const id = newId('decision')
  const decidedAt = nowIso()
  return store.transaction(() => {
    store.db.prepare(`INSERT INTO review_decisions(id,review_item_id,decision,decided_by,rationale,decided_at,supersedes_id,origin)
      VALUES (?,?,?,?,?,?,?,'human')`)
      .run(id, reviewItemId, decision, decidedBy.trim(), rationale.trim(), decidedAt, supersedesId)
    store.db.prepare('UPDATE review_items SET status=?,updated_at=? WHERE id=?')
      .run(STATUS_BY_DECISION[decision], decidedAt, reviewItemId)
    if (matchState && match) {
      store.db.prepare('UPDATE match_results SET disposition=?,reason=?,review_required=?,updated_at=? WHERE id=?')
        .run(matchState.disposition, rationale.trim(), matchState.reviewRequired, decidedAt, match.id)
    }
    return {
      id,
      reviewItemId,
      decision,
      decidedBy: decidedBy.trim(),
      rationale: rationale.trim(),
      decidedAt,
      supersedesId,
      origin: 'human',
      matchDisposition: matchState && match ? matchState.disposition : null,
    }
  })
}
