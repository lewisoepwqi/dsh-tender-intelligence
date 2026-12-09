import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { MIGRATIONS, SCHEMA_VERSION } from './schema.mjs'
import { atomicWriteSync, ensureDirectory, newId, nowIso } from './util.mjs'
import { refreshProjectTextIndex, syncProjectLifecycle } from './lifecycle.mjs'

const TABLES = new Set([
  'sources', 'collection_runs', 'collection_run_sources', 'raw_documents', 'discovery_candidates',
  'organizations', 'organization_aliases', 'projects', 'procurement_rounds', 'lots', 'notices',
  'notice_lots', 'notice_documents', 'bid_records', 'awards', 'contracts', 'evidence',
  'match_results', 'match_run_results', 'agent_reviews', 'review_items', 'review_decisions',
  'manual_records', 'source_candidates', 'entity_links', 'export_records', 'task_leases', 'tracking_queue', 'agent_search_runs',
  'agent_search_delegations', 'deliverables', 'deliverable_versions', 'deliverable_refs',
])

const sha256 = content => createHash('sha256').update(content).digest('hex')
const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })

function tableExists(db, name) {
  return Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(name))
}

function userVersion(db) {
  return db.prepare('PRAGMA user_version').get().user_version
}

function safeTimestamp(date) {
  return date.toISOString().replace(/[:.]/g, '-')
}

function backupDatabase(db, databasePath, fromVersion, now) {
  const target = `${databasePath}.bak-v${fromVersion}-${safeTimestamp(now())}`
  db.prepare('VACUUM INTO ?').run(target)
  return target
}

export function migrateDatabase(db, { databasePath, migrations = MIGRATIONS, now = () => new Date(), backup = true } = {}) {
  let current = userVersion(db)
  const latest = migrations.at(-1).version
  if (current > latest) throw fail('SCHEMA_TOO_NEW', `${current} > ${latest}; refusing to open a newer database`)
  if (current === 0 && migrations[0].version === 1 && tableExists(db, 'sources')) current = 1
  const from = current
  if (from === latest) return { from, to: from, applied: [], backupPath: null }
  let backupPath = null
  if (backup && databasePath && from > 0) backupPath = backupDatabase(db, databasePath, from, now)
  const applied = []
  for (const migration of migrations.filter(item => item.version > from).sort((a, b) => a.version - b.version)) {
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec(migration.sql)
      db.exec(`PRAGMA user_version=${migration.version}`)
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw fail('MIGRATION_FAILED', `v${migration.version} (${migration.name ?? 'unnamed'}): ${error.message}`)
    }
    applied.push(migration.version)
  }
  return { from, to: latest, applied, backupPath }
}

const ownerHost = owner => String(owner ?? '').split(':')[0]

function processAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return true
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code === 'EPERM'
  }
}

function leaseAlive(lease, now) {
  if (!lease) return false
  if (lease.expires_at <= now.toISOString()) return false
  const host = ownerHost(lease.owner)
  if (host !== hostname()) return true
  const pid = Number(String(lease.owner).split(':')[1])
  return processAlive(pid)
}

export function recoverInterruptedRuns(db, { now = () => new Date(), taskId } = {}) {
  const timestamp = now().toISOString()
  const recovered = recoverRuns(db, { timestamp, taskId })
  if (tableExists(db, 'agent_search_delegations')) {
    db.prepare(`UPDATE agent_search_delegations SET status='interrupted', finished_at=? WHERE status='running'
      AND search_id IN (SELECT search_id FROM agent_search_runs WHERE status!='running')`).run(timestamp)
  }
  return recovered
}

function recoverRuns(db, { timestamp, taskId }) {
  const clauses = ["status='running'"]
  const params = []
  if (taskId) {
    clauses.push('task_id=?')
    params.push(taskId)
  }
  const runs = db.prepare(`SELECT * FROM collection_runs WHERE ${clauses.join(' AND ')}`).all(...params)
  const recovered = []
  for (const run of runs) {
    const lease = db.prepare('SELECT * FROM task_leases WHERE run_id=?').get(run.run_id)
      ?? db.prepare('SELECT * FROM task_leases WHERE task_id=?').get(run.task_id)
    if (leaseAlive(lease, new Date(timestamp))) continue
    const errors = JSON.parse(run.error_json || '[]')
    errors.push({ code: 'RUN_INTERRUPTED_RECOVERED', message: `Run was still marked running without a live lease at ${timestamp}; rerun the task to reconcile.` })
    const summary = { ...JSON.parse(run.summary_json || '{}'), status: 'interrupted', interruptedRecoveredAt: timestamp }
    db.prepare('UPDATE collection_runs SET status=?, finished_at=?, summary_json=?, error_json=? WHERE run_id=?')
      .run('interrupted', timestamp, JSON.stringify(summary), JSON.stringify(errors), run.run_id)
    db.prepare('DELETE FROM task_leases WHERE run_id=?').run(run.run_id)
    if (tableExists(db, 'agent_search_runs')) db.prepare("UPDATE agent_search_runs SET status='interrupted',updated_at=? WHERE collection_run_id=?").run(timestamp, run.run_id)
    recovered.push(run.run_id)
  }
  return recovered
}

function acquireLease(db, { taskId, runId, owner, now, leaseMs }) {
  const timestamp = now.toISOString()
  const expiresAt = new Date(now.getTime() + leaseMs).toISOString()
  const existing = db.prepare('SELECT * FROM task_leases WHERE task_id=?').get(taskId)
  if (existing && existing.run_id !== runId) {
    if (leaseAlive(existing, now)) throw fail('TASK_LOCKED', `task ${taskId} is held by ${existing.owner} until ${existing.expires_at}`)
    db.prepare("UPDATE collection_runs SET status='interrupted', finished_at=?, summary_json=?, error_json=? WHERE run_id=? AND status='running'")
      .run(timestamp,
        JSON.stringify({ status: 'interrupted', interruptedRecoveredAt: timestamp, supersededByRunId: runId }),
        JSON.stringify([{ code: 'RUN_LEASE_TAKEN_OVER', message: `Expired lease superseded by ${runId}` }]),
        existing.run_id)
    if (tableExists(db, 'agent_search_runs')) db.prepare("UPDATE agent_search_runs SET status='interrupted',updated_at=? WHERE collection_run_id=?").run(timestamp, existing.run_id)
    if (tableExists(db, 'agent_search_delegations')) db.prepare("UPDATE agent_search_delegations SET status='interrupted', finished_at=? WHERE status='running' AND search_id IN (SELECT search_id FROM agent_search_runs WHERE collection_run_id=?)").run(timestamp, existing.run_id)
  }
  db.prepare(`INSERT INTO task_leases(task_id,run_id,owner,acquired_at,expires_at) VALUES (?,?,?,?,?)
    ON CONFLICT(task_id) DO UPDATE SET run_id=excluded.run_id, owner=excluded.owner, acquired_at=excluded.acquired_at, expires_at=excluded.expires_at`)
    .run(taskId, runId, owner, timestamp, expiresAt)
  return { taskId, runId, owner, acquiredAt: timestamp, expiresAt }
}

export function openStore(databasePath, snapshotDirectory, options = {}) {
  ensureDirectory(resolve(databasePath, '..'))
  ensureDirectory(snapshotDirectory)
  const db = new DatabaseSync(databasePath)
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;')
  const migration = migrateDatabase(db, {
    databasePath,
    migrations: options.migrations,
    now: options.now,
    backup: options.backup ?? true,
  })
  const recoveredRuns = recoverInterruptedRuns(db, { now: options.now, taskId: options.recoverTaskId })
  const owner = options.owner ?? `${hostname()}:${process.pid}`
  const leaseMs = options.leaseMs ?? 600000
  const now = options.now ?? (() => new Date())

  const tableName = table => {
    if (!TABLES.has(table)) throw new Error(`UNKNOWN_TABLE: ${table}`)
    return table
  }
  const store = {
    db,
    snapshotDirectory,
    migration,
    recoveredRuns,
    count(table) {
      return db.prepare(`SELECT COUNT(*) AS count FROM ${tableName(table)}`).get().count
    },
    all(table) {
      return db.prepare(`SELECT * FROM ${tableName(table)}`).all()
    },
    get(table, idColumn, id) {
      if (!/^[a-z_]+$/.test(idColumn)) throw new Error('INVALID_ID_COLUMN')
      return db.prepare(`SELECT * FROM ${tableName(table)} WHERE ${idColumn}=?`).get(id)
    },
    transaction(work) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const result = work()
        db.exec('COMMIT')
        return result
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
    writeSnapshot(contentHash, content, extension = 'html') {
      if (sha256(content) !== contentHash) throw fail('SNAPSHOT_HASH_MISMATCH', 'content hash does not match the provided hash')
      const path = join(snapshotDirectory, `${contentHash}.${extension}`)
      if (existsSync(path)) {
        if (sha256(readFileSync(path)) !== contentHash) {
          throw fail('SNAPSHOT_CORRUPT', `existing snapshot ${path} no longer matches its content hash; left untouched for review`)
        }
        return path
      }
      atomicWriteSync(path, content)
      return path
    },
    startRun({ taskId, configHash }) {
      const runId = newId('run')
      const startedAt = now().toISOString()
      const lease = store.transaction(() => {
        const acquired = acquireLease(db, { taskId, runId, owner, now: now(), leaseMs })
        db.prepare('INSERT INTO collection_runs(run_id,task_id,config_hash,status,started_at,heartbeat_at,summary_json,metrics_json) VALUES (?,?,?,?,?,?,?,?)')
          .run(runId, taskId, configHash, 'running', startedAt, startedAt, '{}', '{}')
        return acquired
      })
      return { runId, startedAt, lease }
    },
    heartbeatRun(runId) {
      const timestamp = now().toISOString()
      const run = db.prepare('SELECT task_id FROM collection_runs WHERE run_id=?').get(runId)
      if (!run) throw fail('RUN_NOT_FOUND', runId)
      store.transaction(() => {
        db.prepare('UPDATE collection_runs SET heartbeat_at=? WHERE run_id=?').run(timestamp, runId)
        db.prepare('UPDATE task_leases SET expires_at=? WHERE task_id=? AND run_id=?')
          .run(new Date(now().getTime() + leaseMs).toISOString(), run.task_id, runId)
      })
      return timestamp
    },
    startHeartbeat(runId, intervalMs = 60000) {
      let stopped = false
      const timer = setInterval(() => {
        if (stopped) return
        try {
          store.heartbeatRun(runId)
        } catch {
          stopped = true
          clearInterval(timer)
        }
      }, intervalMs)
      timer.unref?.()
      return () => {
        stopped = true
        clearInterval(timer)
      }
    },
    finishRun(runId, status, summary, errors = [], metrics = {}) {
      const finishedAt = now().toISOString()
      const run = db.prepare('SELECT started_at FROM collection_runs WHERE run_id=?').get(runId)
      const durationMs = run ? Math.max(0, Date.parse(finishedAt) - Date.parse(run.started_at)) : null
      store.transaction(() => {
        db.prepare('UPDATE collection_runs SET status=?,finished_at=?,heartbeat_at=?,summary_json=?,error_json=?,metrics_json=? WHERE run_id=?')
          .run(status, finishedAt, finishedAt, JSON.stringify(summary), JSON.stringify(errors), JSON.stringify({ durationMs, ...metrics, durationMs }), runId)
        db.prepare('DELETE FROM task_leases WHERE run_id=?').run(runId)
      })
    },
    close() {
      db.close()
    },
  }
  if (migration.to >= 4 && tableExists(db, 'tracking_queue')) {
    syncProjectLifecycle(store)
    refreshProjectTextIndex(store)
  }
  return store
}
