export const SCHEMA_VERSION = 9

export const SCHEMA_V1_SQL = `
CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  config_json TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0,
  health_status TEXT NOT NULL DEFAULT 'unknown',
  last_success_at TEXT,
  quality_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS collection_runs (
  run_id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  config_hash TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  summary_json TEXT NOT NULL DEFAULT '{}',
  error_json TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS collection_run_sources (
  run_id TEXT NOT NULL REFERENCES collection_runs(run_id) ON DELETE CASCADE,
  source_id TEXT NOT NULL,
  status TEXT NOT NULL,
  fetched_count INTEGER NOT NULL DEFAULT 0,
  parsed_count INTEGER NOT NULL DEFAULT 0,
  error_json TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (run_id, source_id)
);
CREATE TABLE IF NOT EXISTS raw_documents (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources(id),
  url TEXT NOT NULL,
  final_url TEXT NOT NULL,
  source_notice_id TEXT,
  retrieved_at TEXT NOT NULL,
  http_status INTEGER,
  content_type TEXT,
  headers_json TEXT NOT NULL DEFAULT '{}',
  content_hash TEXT NOT NULL,
  snapshot_path TEXT NOT NULL,
  text_content TEXT NOT NULL DEFAULT '',
  parser_version TEXT NOT NULL,
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (source_id, url, content_hash)
);
CREATE INDEX IF NOT EXISTS raw_documents_hash_idx ON raw_documents(content_hash);
CREATE TABLE IF NOT EXISTS discovery_candidates (
  id TEXT PRIMARY KEY,
  raw_document_id TEXT NOT NULL REFERENCES raw_documents(id),
  source_id TEXT NOT NULL REFERENCES sources(id),
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  buyer_name TEXT,
  published_at TEXT,
  notice_type TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  candidate_json TEXT NOT NULL,
  UNIQUE (raw_document_id, url)
);
CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  normalized_name TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS organization_aliases (
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  alias TEXT NOT NULL,
  alias_type TEXT NOT NULL DEFAULT 'source_raw',
  evidence_json TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (organization_id, alias)
);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  project_number TEXT,
  project_name TEXT NOT NULL,
  buyer_id TEXT REFERENCES organizations(id),
  region_raw TEXT,
  identity_status TEXT NOT NULL,
  raw_json TEXT NOT NULL,
  first_discovered_at TEXT NOT NULL,
  last_updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS projects_identity_idx ON projects(project_number, buyer_id);
CREATE TABLE IF NOT EXISTS procurement_rounds (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  round_hint TEXT NOT NULL,
  round_label TEXT,
  raw_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  UNIQUE (project_id, round_hint)
);
CREATE TABLE IF NOT EXISTS lots (
  id TEXT PRIMARY KEY,
  round_id TEXT NOT NULL REFERENCES procurement_rounds(id),
  lot_key TEXT NOT NULL UNIQUE,
  subject_raw TEXT,
  lot_number_raw TEXT,
  lot_name TEXT NOT NULL,
  budget_json TEXT,
  ceiling_json TEXT,
  content_text TEXT NOT NULL DEFAULT '',
  raw_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notices (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources(id),
  source_notice_id TEXT,
  url TEXT NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id),
  round_id TEXT NOT NULL REFERENCES procurement_rounds(id),
  title TEXT NOT NULL,
  notice_type TEXT NOT NULL,
  notice_type_raw TEXT,
  procurement_method_raw TEXT,
  stage_raw TEXT,
  published_at TEXT,
  published_raw TEXT,
  project_amounts_json TEXT NOT NULL DEFAULT '[]',
  content_text TEXT NOT NULL,
  latest_raw_document_id TEXT NOT NULL REFERENCES raw_documents(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (source_id, url)
);
CREATE INDEX IF NOT EXISTS notices_project_idx ON notices(project_id, round_id, published_at);
CREATE TABLE IF NOT EXISTS notice_lots (
  notice_id TEXT NOT NULL REFERENCES notices(id) ON DELETE CASCADE,
  lot_id TEXT NOT NULL REFERENCES lots(id),
  PRIMARY KEY (notice_id, lot_id)
);
CREATE TABLE IF NOT EXISTS notice_documents (
  notice_id TEXT NOT NULL REFERENCES notices(id) ON DELETE CASCADE,
  raw_document_id TEXT NOT NULL REFERENCES raw_documents(id),
  relation TEXT NOT NULL DEFAULT 'source_snapshot',
  PRIMARY KEY (notice_id, raw_document_id)
);
CREATE TABLE IF NOT EXISTS bid_records (
  id TEXT PRIMARY KEY,
  notice_id TEXT NOT NULL REFERENCES notices(id),
  lot_id TEXT NOT NULL REFERENCES lots(id),
  supplier_id TEXT NOT NULL REFERENCES organizations(id),
  role TEXT NOT NULL,
  rank INTEGER,
  price_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS bid_records_lot_supplier_idx ON bid_records(lot_id, supplier_id, role);
CREATE TABLE IF NOT EXISTS awards (
  id TEXT PRIMARY KEY,
  notice_id TEXT NOT NULL REFERENCES notices(id),
  lot_id TEXT NOT NULL REFERENCES lots(id),
  supplier_id TEXT NOT NULL REFERENCES organizations(id),
  amount_json TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS contracts (
  id TEXT PRIMARY KEY,
  award_id TEXT REFERENCES awards(id),
  notice_id TEXT REFERENCES notices(id),
  contract_number TEXT,
  amount_json TEXT,
  status TEXT NOT NULL DEFAULT 'reported',
  raw_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS evidence (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  field_name TEXT NOT NULL,
  quote TEXT NOT NULL,
  extracted_json TEXT,
  raw_document_id TEXT NOT NULL REFERENCES raw_documents(id),
  extraction_method TEXT NOT NULL,
  claim_type TEXT NOT NULL,
  confidence REAL NOT NULL,
  verification_status TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS evidence_entity_idx ON evidence(entity_type, entity_id, field_name);
CREATE TABLE IF NOT EXISTS match_results (
  id TEXT PRIMARY KEY,
  profile_version TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  disposition TEXT NOT NULL,
  matches_json TEXT NOT NULL,
  exclusion_json TEXT NOT NULL DEFAULT '[]',
  reason TEXT NOT NULL,
  review_required INTEGER NOT NULL DEFAULT 0,
  first_run_id TEXT NOT NULL REFERENCES collection_runs(run_id),
  last_run_id TEXT NOT NULL REFERENCES collection_runs(run_id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS match_results_run_idx ON match_results(last_run_id, disposition);
CREATE TABLE IF NOT EXISTS match_run_results (
  run_id TEXT NOT NULL REFERENCES collection_runs(run_id) ON DELETE CASCADE,
  match_id TEXT NOT NULL,
  profile_version TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  disposition TEXT NOT NULL,
  matches_json TEXT NOT NULL,
  exclusion_json TEXT NOT NULL DEFAULT '[]',
  reason TEXT NOT NULL,
  review_required INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  PRIMARY KEY (run_id, match_id)
);
CREATE INDEX IF NOT EXISTS match_run_results_entity_idx ON match_run_results(entity_type, entity_id, disposition);
CREATE TABLE IF NOT EXISTS agent_reviews (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES collection_runs(run_id),
  match_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  relevant INTEGER,
  match_degree TEXT,
  matched_modules_json TEXT NOT NULL,
  reason TEXT NOT NULL,
  uncertainty TEXT,
  confidence REAL,
  needs_human_review INTEGER NOT NULL DEFAULT 1,
  claim_type TEXT NOT NULL DEFAULT 'agent_inferred',
  input_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS agent_reviews_entity_idx ON agent_reviews(entity_type, entity_id, created_at);
CREATE TABLE IF NOT EXISTS review_items (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS manual_records (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources(id),
  raw_document_id TEXT NOT NULL REFERENCES raw_documents(id),
  record_type TEXT NOT NULL,
  external_id TEXT NOT NULL,
  row_number INTEGER NOT NULL,
  fingerprint TEXT NOT NULL,
  raw_json TEXT NOT NULL,
  normalized_json TEXT NOT NULL,
  verification_status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (source_id, external_id)
);
CREATE INDEX IF NOT EXISTS manual_records_fingerprint_idx ON manual_records(fingerprint, record_type);
CREATE TABLE IF NOT EXISTS source_candidates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  discovery_evidence_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'candidate',
  quality_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS entity_links (
  id TEXT PRIMARY KEY,
  left_type TEXT NOT NULL,
  left_id TEXT NOT NULL,
  right_type TEXT NOT NULL,
  right_id TEXT NOT NULL,
  relation TEXT NOT NULL,
  method TEXT NOT NULL,
  confidence REAL,
  evidence_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'candidate',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS export_records (
  id TEXT PRIMARY KEY,
  output_profile_id TEXT NOT NULL,
  adapter TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  run_id TEXT NOT NULL REFERENCES collection_runs(run_id),
  output_path TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (output_profile_id, entity_type, entity_id, content_hash)
);
`

export const SCHEMA_V2_SQL = `
ALTER TABLE collection_runs ADD COLUMN heartbeat_at TEXT;
CREATE TABLE IF NOT EXISTS task_leases (
  task_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  owner TEXT NOT NULL,
  acquired_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS task_leases_run_idx ON task_leases(run_id);
CREATE TABLE IF NOT EXISTS review_decisions (
  id TEXT PRIMARY KEY,
  review_item_id TEXT NOT NULL REFERENCES review_items(id),
  decision TEXT NOT NULL,
  decided_by TEXT NOT NULL,
  rationale TEXT NOT NULL,
  decided_at TEXT NOT NULL,
  supersedes_id TEXT REFERENCES review_decisions(id),
  origin TEXT NOT NULL DEFAULT 'human'
);
CREATE INDEX IF NOT EXISTS review_decisions_item_idx ON review_decisions(review_item_id, decided_at);
`

export const SCHEMA_V3_SQL = `
ALTER TABLE collection_runs ADD COLUMN metrics_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE collection_run_sources ADD COLUMN ingested_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE collection_run_sources ADD COLUMN duration_ms INTEGER;
ALTER TABLE collection_run_sources ADD COLUMN failure_class TEXT;
ALTER TABLE collection_run_sources ADD COLUMN started_at TEXT;
ALTER TABLE collection_run_sources ADD COLUMN finished_at TEXT;
ALTER TABLE collection_run_sources ADD COLUMN metrics_json TEXT NOT NULL DEFAULT '{}';
`

export const SCHEMA_V4_SQL = `
ALTER TABLE projects ADD COLUMN merge_into_id TEXT REFERENCES projects(id);
ALTER TABLE projects ADD COLUMN current_stage_summary TEXT;
ALTER TABLE projects ADD COLUMN origin_status TEXT NOT NULL DEFAULT 'original_confirmed';
ALTER TABLE projects ADD COLUMN tracking_status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE notices ADD COLUMN stage_code TEXT NOT NULL DEFAULT 'other';
ALTER TABLE notices ADD COLUMN stage_source TEXT NOT NULL DEFAULT 'rule';
ALTER TABLE notices ADD COLUMN procurement_method_code TEXT;
ALTER TABLE notices ADD COLUMN procurement_regime TEXT;
ALTER TABLE notices ADD COLUMN notice_action TEXT NOT NULL DEFAULT 'original';
ALTER TABLE notices ADD COLUMN source_role TEXT NOT NULL DEFAULT 'original_publisher';
ALTER TABLE notices ADD COLUMN canonical_notice_id TEXT;
ALTER TABLE lots ADD COLUMN current_stage TEXT NOT NULL DEFAULT 'other';
ALTER TABLE lots ADD COLUMN stage_updated_at TEXT;
ALTER TABLE lots ADD COLUMN is_terminal INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lots ADD COLUMN tracking_status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE lots ADD COLUMN next_expected_at TEXT;
CREATE TABLE IF NOT EXISTS tracking_queue (
  lot_id TEXT PRIMARY KEY REFERENCES lots(id) ON DELETE CASCADE,
  priority INTEGER NOT NULL DEFAULT 0,
  next_expected_at TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  last_checked_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE VIRTUAL TABLE IF NOT EXISTS project_fts USING fts5(
  project_id UNINDEXED, project_name, buyer_name, notice_titles, notice_content, supplier_names, tokenize='trigram'
);
CREATE INDEX IF NOT EXISTS notices_project_stage_idx ON notices(project_id,stage_code,published_at);
CREATE INDEX IF NOT EXISTS lots_stage_idx ON lots(current_stage,is_terminal);
`

export const SCHEMA_V5_SQL = `
CREATE TABLE IF NOT EXISTS agent_search_runs (
  search_id TEXT PRIMARY KEY,
  collection_run_id TEXT NOT NULL REFERENCES collection_runs(run_id),
  status TEXT NOT NULL DEFAULT 'running',
  budget_json TEXT NOT NULL,
  spent_json TEXT NOT NULL,
  trace_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`

export const SCHEMA_V6_SQL = `
CREATE TABLE IF NOT EXISTS agent_search_delegations (
  delegation_id TEXT PRIMARY KEY,
  search_id TEXT NOT NULL REFERENCES agent_search_runs(search_id),
  role TEXT NOT NULL,
  child_session_id TEXT,
  preset TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running',
  stop_reason TEXT,
  prompt_sha256 TEXT NOT NULL,
  result_sha256 TEXT,
  usage_json TEXT,
  error_json TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS agent_search_delegations_search_idx ON agent_search_delegations(search_id, started_at);
`

export const SCHEMA_V7_SQL = `
ALTER TABLE review_decisions ADD COLUMN channel TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE review_decisions ADD COLUMN identity_assurance TEXT NOT NULL DEFAULT 'unverified';
ALTER TABLE review_decisions ADD COLUMN auth_method TEXT;
ALTER TABLE review_decisions ADD COLUMN session_principal TEXT;
CREATE INDEX IF NOT EXISTS review_decisions_item_assurance_idx ON review_decisions(review_item_id, identity_assurance);
`

export const SCHEMA_V8_SQL = `
ALTER TABLE agent_search_runs ADD COLUMN request_key TEXT;
ALTER TABLE agent_search_runs ADD COLUMN request_json TEXT;
ALTER TABLE agent_search_runs ADD COLUMN receipt_json TEXT;
ALTER TABLE agent_search_runs ADD COLUMN session_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS agent_search_runs_request_key_idx ON agent_search_runs(request_key) WHERE request_key IS NOT NULL;
`

export const SCHEMA_V9_SQL = `
CREATE TABLE IF NOT EXISTS deliverables (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'brief',
  status TEXT NOT NULL DEFAULT 'draft',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS deliverable_versions (
  deliverable_id TEXT NOT NULL REFERENCES deliverables(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  content_md TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  client_ready INTEGER NOT NULL DEFAULT 0,
  check_json TEXT NOT NULL DEFAULT '{}',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (deliverable_id, version)
);
CREATE TABLE IF NOT EXISTS deliverable_refs (
  deliverable_id TEXT NOT NULL REFERENCES deliverables(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'included',
  evidence_required INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  PRIMARY KEY (deliverable_id, version, entity_type, entity_id)
);
CREATE INDEX IF NOT EXISTS deliverable_refs_entity_idx ON deliverable_refs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS deliverable_versions_ready_idx ON deliverable_versions(deliverable_id, client_ready);
`

export const MIGRATIONS = [
  { version: 1, name: 'baseline', sql: SCHEMA_V1_SQL },
  { version: 2, name: 'leases-recovery-and-human-decisions', sql: SCHEMA_V2_SQL },
  { version: 3, name: 'run-observability', sql: SCHEMA_V3_SQL },
  { version: 4, name: 'project-lifecycle-and-search', sql: SCHEMA_V4_SQL },
  { version: 5, name: 'agent-search-budget-and-trace', sql: SCHEMA_V5_SQL },
  { version: 6, name: 'agent-search-delegations', sql: SCHEMA_V6_SQL },
  { version: 7, name: 'human-decision-channel', sql: SCHEMA_V7_SQL },
  { version: 8, name: 'agent-search-request-key', sql: SCHEMA_V8_SQL },
  { version: 9, name: 'deliverables', sql: SCHEMA_V9_SQL },
]
