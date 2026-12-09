import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFile, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { loadConfig } from '../src/core/config.mjs'

const root = new URL('../', import.meta.url).pathname
const files = ['sources.yaml', 'target-profiles.yaml', 'output-profiles.yaml', 'tasks.yaml', 'rule-pack.yaml']

async function syntheticConfig(mutate) {
  const dir = await mkdtemp(join(tmpdir(), 'ti-config-synthetic-'))
  for (const name of files) await copyFile(join(root, 'config/examples', name), join(dir, name))
  for (const name of files) {
    const path = join(dir, name)
    const doc = parse(await readFile(path, 'utf8'))
    mutate(doc, name)
    await writeFile(path, stringify(doc))
  }
  return dir
}

async function invalid(mutate, pattern) {
  const dir = await syntheticConfig(mutate)
  await assert.rejects(() => loadConfig(dir), error => {
    assert.equal(error.code, 'CONFIG_INVALID')
    assert.match(error.message, pattern)
    assert.ok(Array.isArray(error.issues) && error.issues.length > 0)
    return true
  })
}

test('duplicate source ids are rejected with a file and path', async () => {
  await invalid(doc => {
    if (doc.sources) doc.sources.push({ ...doc.sources[0] })
  }, /sources\.yaml.*sources\[1\]\.id|duplicate source/i)
})

test('wrong field types are rejected', async () => {
  await invalid(doc => {
    if (doc.sources) doc.sources = {}
  }, /sources\.yaml.*sources.*array/i)
})

test('unknown adapters are rejected', async () => {
  await invalid(doc => {
    if (doc.sources) doc.sources[0].adapter = 'made-up-adapter'
  }, /adapter.*must be one of|unknown source adapter/i)
})

test('task references to unknown sources, outputs and target profiles are rejected', async () => {
  await invalid(doc => {
    if (doc.tasks) doc.tasks[0].sources = ['missing-source']
  }, /unknown source/i)
  await invalid(doc => {
    if (doc.tasks) doc.tasks[0].outputProfiles = ['missing-output']
  }, /unknown output/i)
  await invalid(doc => {
    if (doc.tasks) doc.tasks[0].targetProfiles = ['missing-profile']
  }, /unknown target profile/i)
})

test('duplicate task and output ids are rejected', async () => {
  await invalid(doc => {
    if (doc.tasks) doc.tasks.push({ ...doc.tasks[0] })
  }, /duplicate task/i)
  await invalid(doc => {
    if (doc.profiles) doc.profiles.push({ ...doc.profiles[0] })
  }, /duplicate output/i)
})

test('enabled sources need a valid base URL and an allowlisted host', async () => {
  await invalid(doc => {
    if (doc.sources) {
      doc.sources[0].enabled = true
      doc.sources[0].baseUrl = 'not-a-url'
    }
  }, /baseUrl/i)
  await invalid(doc => {
    if (doc.sources) {
      doc.sources[0].enabled = true
      doc.sources[0].allowedHosts = []
    }
  }, /allowedHosts/i)
})

test('fixture tasks require a fixtures array and positive resource limits', async () => {
  await invalid(doc => {
    if (doc.tasks) delete doc.tasks[0].fixtures
  }, /fixtures/i)
  await invalid(doc => {
    if (doc.tasks) doc.tasks[0].maxDurationSeconds = 0
  }, /maxDurationSeconds/i)
})

test('unknown fields are warnings, not silent acceptance or hard failures', async () => {
  const dir = await syntheticConfig(doc => {
    if (doc.sources) doc.sources[0].futureExtension = { enabledLater: true }
  })
  const config = await loadConfig(dir)
  assert.ok(config.warnings.some(issue => issue.severity === 'warning' && issue.path.includes('futureExtension')))
})

test('unknown output adapters and duplicate module ids are rejected', async () => {
  await invalid(doc => {
    if (doc.profiles) doc.profiles[0].adapter = 'made-up-output'
  }, /adapter.*must be one of/i)
  await invalid(doc => {
    if (doc.profiles) doc.modules = [{ id: 'dup-module' }, { id: 'dup-module' }]
  }, /duplicate module/i)
})

test('a missing required file is reported with its file name', async () => {
  const dir = await syntheticConfig(() => {})
  const { unlink } = await import('node:fs/promises')
  await unlink(join(dir, 'rule-pack.yaml'))
  await assert.rejects(() => loadConfig(dir), error => {
    assert.equal(error.code, 'CONFIG_INVALID')
    assert.match(error.message, /rule-pack\.yaml/)
    assert.ok(Array.isArray(error.issues))
    return true
  })
})

test('malformed YAML is reported as CONFIG_INVALID with the file name', async () => {
  const dir = await syntheticConfig(() => {})
  await writeFile(join(dir, 'sources.yaml'), 'sources: [\n')
  await assert.rejects(() => loadConfig(dir), error => {
    assert.equal(error.code, 'CONFIG_INVALID')
    assert.match(error.message, /sources\.yaml/)
    return true
  })
})
