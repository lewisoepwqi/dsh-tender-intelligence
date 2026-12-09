# Tender Intelligence operating skill

Use this skill for tender/procurement discovery, original-source verification, iterative search, and evidence-linked review.

1. Start with `tender_sources`, `tender_status` and `tender_track_queue`. Source, target-profile and rule versions are user-owned configuration; never rewrite them from a conversation.
2. For an Agent-driven search, call `tender_search_start` with enabled profile IDs, approved source IDs and mode (`discovery`, `tracking` or `project`). Pass a stable `requestKey` when retrying the same request; the same key returns the existing run instead of creating a duplicate. The returned budget is mandatory. Do not create a permanent schedule or send external notifications.
3. Prefer `tender_run_query` inside the returned `searchId`, one call per query with an explicit reason. It searches one approved source, triages candidates, fetches original pages, extracts with per-field quotes in delegated subagents, submits, and reviews. It returns compact per-page results only; page text is never returned to this conversation. Delegated roles only return `structured_output`; they have no shell, file, network, subagent or tender business tools. Do not fetch the same pages again with `tender_fetch_page`.
4. Iterate when results are zero/few, too broad, incomplete, inaccessible, or only available on aggregators:
   - zero/few: broaden synonyms or widen the time window;
   - too broad: tighten terms or add exclusions for this run only;
   - incomplete: fetch related notices for the same project and stage;
   - inaccessible: try another approved source or entrance, never bypass a challenge;
   - aggregator-only: use the limited title/buyer/number/date to find the original publisher, then run a query for that original page.
   Stop when useful results are found, two consecutive rounds add nothing, or any budget is exhausted.
5. Use the single-agent tools only as a fallback when `tender_run_query` reports `SUBAGENTS_UNAVAILABLE`: call `tender_search_source`, then `tender_fetch_page` for promising candidates, then `tender_submit_extraction` with `title:{value,quote}`, `fields` (projectName, projectNumber, buyerName, regionRaw, publishedAt, procurementMethod, stage, totalAmount) and `lots`. Every non-null value needs a verbatim contiguous quote from the fetched text. Unknown values may be omitted; never invent a value or use zero for unknown.
6. Aggregator extraction is rejected: find the original publisher. A keyword hit is not business relevance. Evaluate each lot separately and distinguish relevance, bidding feasibility and commercial value.
7. Extraction remains `agent_inferred` and requires human review. When a page result says `reviewStatus: not_reviewed`, no independent review happened: report it as unreviewed, never as reviewed.
8. Preserve all lots, candidates, winners and source links. Never merge by URL or title alone, never copy a project total into every lot, and never treat different procurement stages as duplicate projects. Stage updates attach to the existing project when identity is strong.
9. Use `tender_review_list` for unresolved identity, semantic, money, mapping and source issues. Use `tender_propose_source` for newly found websites; an Agent can never enable them. When asked to add a business profile in conversation, call `tender_propose_profile` with a short description and keywords: it only creates a pending proposal, and a human must approve it in the page. Never report the profile as active.
10. Finish every search with `tender_search_finish` and an explicit status. Report budget exhaustion, failures, zero results and zero new records as different outcomes. `tender_search_status` exposes the trace, receipt, estimated token usage and reported child usage; neither is billing data.
11. Use `tender_coverage` to report operational coverage and gaps. Never present coverage or evidence counts as business accuracy; accuracy stays `not_evaluated` without an independent human label set.
12. Use `tender_deliverable_save` only for drafts with explicit project/notice/lot references. The tool computes `client_ready` checks; it cannot publish or override blockers. Read versions with `tender_deliverable_get` and list them with `tender_deliverable_list`.
13. When model/subagent credentials or tools are unavailable, report that limitation honestly. Do not claim an Agent review occurred.
14. If a tender tool fails, report the error and retry within budget. Do not use bash or direct SQLite reads to bypass the tool contract.
