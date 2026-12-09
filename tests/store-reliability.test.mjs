import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, writeFile, mkdir } from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { loadConfig } from '../src/core/config.mjs'
import { openStore } from '../src/core/store.mjs'
import { MIGRATIONS, SCHEMA_VERSION } from '../src/core/schema.mjs'
import { runFixtureReplay } from '../src/core/runner.mjs'
import { atomicWriteSync } from '../src/core/util.mjs'

const root = new URL('../', import.meta.url).pathname

function v1Database(path) {
  const db = new DatabaseSync(path)
  db.exec(MIGRATIONS[0].sql)
  db.exec('PRAGMA user_version=1')
  db.prepare("INSERT INTO sources(id,config_json,enabled,updated_at) VALUES ('legacy-source','{}',0,'2026-01-01T00:00:00.000Z')").run()
  db.prepare("INSERT INTO collection_runs(run_id,task_id,config_hash,status,started_at,summary_json) VALUES ('run_legacy','t1','h','completed','2026-01-01T00:00:00.000Z','{\"documentsSucceeded\":1}')").run()
  db.close()
}

test('a v1 database is migrated, backed up and keeps its rows', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-migrate-'))
  const dbPath = join(dir, 'intelligence.sqlite')
  v1Database(dbPath)
  const store = openStore(dbPath, join(dir, 'snapshots'))
  try {
    assert.equal(store.db.prepare('PRAGMA user_version').get().user_version, SCHEMA_VERSION)
    assert.equal(store.count('sources'), 1)
    assert.equal(store.count('collection_runs'), 1)
    const run = store.get('collection_runs', 'run_id', 'run_legacy')
    assert.equal(run.status, 'completed')
    assert.ok('heartbeat_at' in run)
    const backups = (await readdir(dir)).filter(name => name.startsWith('intelligence.sqlite.bak-v1-'))
    assert.equal(backups.length, 1)
    const backup = new DatabaseSync(join(dir, backups[0]))
    try {
      assert.equal(backup.prepare('PRAGMA user_version').get().user_version, 1)
      assert.equal(backup.prepare('SELECT COUNT(*) AS count FROM sources').get().count, 1)
    } finally {
      backup.close()
    }
  } finally {
    store.close()
  }
})

test('migrations run once: reopening a current database neither migrates nor backs up', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-migrate-once-'))
  const dbPath = join(dir, 'intelligence.sqlite')
  const first = openStore(dbPath, join(dir, 'snapshots'))
  first.close()
  const before = (await readdir(dir)).filter(name => name.includes('.bak-'))
  const second = openStore(dbPath, join(dir, 'snapshots'))
  second.close()
  const after = (await readdir(dir)).filter(name => name.includes('.bak-'))
  assert.deepEqual(after, before)
})

test('a failed migration rolls back and leaves the previous version intact', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-migrate-fail-'))
  const dbPath = join(dir, 'intelligence.sqlite')
  const migrations = [
    { version: 1, sql: MIGRATIONS[0].sql },
    { version: 2, sql: 'CREATE TABLE half_done(id TEXT); INSERT INTO missing_table VALUES (1);' },
  ]
  assert.throws(() => openStore(dbPath, join(dir, 'snapshots'), { migrations }), /MIGRATION_FAILED/)
  const db = new DatabaseSync(dbPath)
  try {
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 1)
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name)
    assert.ok(!tables.includes('half_done'))
  } finally {
    db.close()
  }
})

test('a database newer than the code is refused', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-schema-newer-'))
  const dbPath = join(dir, 'intelligence.sqlite')
  const db = new DatabaseSync(dbPath)
  db.exec('PRAGMA user_version=99')
  db.close()
  assert.throws(() => openStore(dbPath, join(dir, 'snapshots')), /SCHEMA_TOO_NEW/)
})

test('a second owner cannot start a run while the task lease is held', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-lease-'))
  const dbPath = join(dir, 'intelligence.sqlite')
  const a = openStore(dbPath, join(dir, 'snapshots'), { owner: 'host-a:1', leaseMs: 60000 })
  const b = openStore(dbPath, join(dir, 'snapshots'), { owner: 'host-b:2', leaseMs: 60000 })
  try {
    const runA = a.startRun({ taskId: 'task-one', configHash: 'cfg' })
    assert.throws(() => b.startRun({ taskId: 'task-one', configHash: 'cfg' }), error => error.code === 'TASK_LOCKED')
    a.finishRun(runA.runId, 'completed', { documentsSucceeded: 1 }, [])
    const runB = b.startRun({ taskId: 'task-one', configHash: 'cfg' })
    b.finishRun(runB.runId, 'completed', { documentsSucceeded: 1 }, [])
    assert.equal(a.count('collection_runs'), 2)
    assert.equal(a.count('task_leases'), 0)
  } finally {
    a.close()
    b.close()
  }
})

test('an expired lease is taken over and the abandoned run is marked interrupted', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-lease-expired-'))
  const dbPath = join(dir, 'intelligence.sqlite')
  const a = openStore(dbPath, join(dir, 'snapshots'), { owner: `${hostname()}:999999`, leaseMs: 60000 })
  const runA = a.startRun({ taskId: 'task-two', configHash: 'cfg' })
  a.db.prepare("UPDATE task_leases SET expires_at='2000-01-01T00:00:00.000Z'").run()
  a.close()
  const b = openStore(dbPath, join(dir, 'snapshots'), { owner: 'host-b:2', leaseMs: 60000 })
  try {
    const recovered = b.get('collection_runs', 'run_id', runA.runId)
    assert.equal(recovered.status, 'interrupted')
    const runB = b.startRun({ taskId: 'task-two', configHash: 'cfg' })
    b.finishRun(runB.runId, 'completed', {}, [])
  } finally {
    b.close()
  }
})

test('heartbeat renews the task lease for long-running work', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-heartbeat-'))
  let current = new Date('2026-12-09T00:00:00.000Z')
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'), { now: () => current, leaseMs: 60000 })
  try {
    const run = store.startRun({ taskId: 'long-task', configHash: 'cfg' })
    const before = store.db.prepare('SELECT expires_at FROM task_leases WHERE task_id=?').get('long-task').expires_at
    current = new Date(current.getTime() + 30000)
    store.heartbeatRun(run.runId)
    const after = store.db.prepare('SELECT expires_at FROM task_leases WHERE task_id=?').get('long-task').expires_at
    assert.ok(Date.parse(after) > Date.parse(before))
    assert.equal(store.db.prepare('SELECT heartbeat_at FROM collection_runs WHERE run_id=?').get(run.runId).heartbeat_at, current.toISOString())
  } finally {
    store.close()
  }
})

test('a killed process leaves an interrupted run that can be rerun', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-crash-'))
  const dbPath = join(dir, 'intelligence.sqlite')
  const snapshots = join(dir, 'snapshots')
  const script = `
    import { openStore } from ${JSON.stringify(join(root, 'src/core/store.mjs'))}
    const store = openStore(${JSON.stringify(dbPath)}, ${JSON.stringify(snapshots)})
    store.startRun({ taskId: 'crash-task', configHash: 'cfg' })
    process.kill(process.pid, 'SIGKILL')
  `
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: 'ignore' })
  const exitCode = await new Promise(resolve => child.on('exit', (code, signal) => resolve(signal ?? code)))
  assert.equal(exitCode, 'SIGKILL')
  const store = openStore(dbPath, snapshots)
  try {
    const runs = store.all('collection_runs')
    assert.equal(runs.length, 1)
    assert.equal(runs[0].status, 'interrupted')
    const errors = JSON.parse(runs[0].error_json)
    assert.ok(errors.some(item => item.code === 'RUN_INTERRUPTED_RECOVERED'))
    const rerun = store.startRun({ taskId: 'crash-task', configHash: 'cfg' })
    store.finishRun(rerun.runId, 'completed', {}, [])
  } finally {
    store.close()
  }
})

test('a tampered snapshot is detected and never overwritten', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-snapshot-'))
  const config = await loadConfig(`${root}config/examples`)
  const store = openStore(join(dir, 'intelligence.sqlite'), join(dir, 'snapshots'))
  try {
    const task = config.tasks.get('public-fixture-smoke')
    const first = await runFixtureReplay({ store, config, task, workspaceRoot: root })
    assert.equal(first.summary.status, 'completed')
    const snapshot = store.db.prepare('SELECT snapshot_path, content_hash FROM raw_documents LIMIT 1').get()
    const original = readFileSync(snapshot.snapshot_path, 'utf8')
    await writeFile(snapshot.snapshot_path, `${original}<!--tampered-->`)
    const second = await runFixtureReplay({ store, config, task, workspaceRoot: root })
    assert.equal(second.summary.documentsFailed, 1)
    assert.equal(second.summary.status, 'completed_with_errors')
    assert.ok(second.errors.some(error => error.code === 'SNAPSHOT_CORRUPT'), JSON.stringify(second.errors))
    assert.equal(readFileSync(snapshot.snapshot_path, 'utf8'), `${original}<!--tampered-->`)
  } finally {
    store.close()
  }
})

test('atomic writes leave no temporary files behind', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ti-atomic-'))
  const target = join(dir, 'nested', 'report.json')
  atomicWriteSync(target, '{"a":1}\n')
  assert.equal(await readFile(target, 'utf8'), '{"a":1}\n')
  const files = await readdir(join(dir, 'nested'))
  assert.deepEqual(files, ['report.json'])
  const hash = createHash('sha256').update('{"a":1}\n').digest('hex')
  assert.equal(hash.length, 64)
  await mkdir(join(dir, 'nested'), { recursive: true })
  assert.ok(existsSync(target))
})
