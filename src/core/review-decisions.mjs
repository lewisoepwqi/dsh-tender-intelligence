import { newId, nowIso } from './util.mjs'

const STATUS_BY_DECISION = {
  resolve: 'resolved',
  dismiss: 'dismissed',
  reopen: 'open',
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
  const id = newId('decision')
  const decidedAt = nowIso()
  return store.transaction(() => {
    store.db.prepare(`INSERT INTO review_decisions(id,review_item_id,decision,decided_by,rationale,decided_at,supersedes_id,origin)
      VALUES (?,?,?,?,?,?,?,'human')`)
      .run(id, reviewItemId, decision, decidedBy.trim(), rationale.trim(), decidedAt, supersedesId)
    store.db.prepare('UPDATE review_items SET status=?,updated_at=? WHERE id=?')
      .run(STATUS_BY_DECISION[decision], decidedAt, reviewItemId)
    return { id, reviewItemId, decision, decidedBy: decidedBy.trim(), rationale: rationale.trim(), decidedAt, supersedesId, origin: 'human' }
  })
}
