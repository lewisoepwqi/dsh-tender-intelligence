import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { stringify, parse } from 'yaml'

const root = new URL('../../', import.meta.url).pathname

export async function makeLegacyConfig(dir) {
  const configDir = join(dir, 'legacy-config')
  await mkdir(configDir, { recursive: true })
  for (const name of ['sources.yaml', 'target-profiles.yaml', 'output-profiles.yaml', 'tasks.yaml', 'rule-pack.yaml']) {
    await copyFile(join(root, 'config/examples', name), join(configDir, name))
  }
  const target = {
    version: 'legacy-profile-v1',
    status: 'generic_test_fixture',
    modules: [
      { id: 'M1', primaryModule: '研究咨询', moduleName: '研究咨询', keywords: ['知识库'], requireAny: ['知识库'] },
      { id: 'M2', primaryModule: '平台建设', moduleName: '平台建设', keywords: ['智能体'] },
      { id: 'M3', primaryModule: '人才服务', moduleName: '人才服务', keywords: ['竞聘'] },
    ],
    matching: { moduleRules: { M3: { requireAny: ['竞聘'] } } },
    customerDimensions: { industries: [], unitTypes: [], tags: [] },
  }
  await writeFile(join(configDir, 'target-profiles.yaml'), stringify(target))
  const tasks = parse(await readFile(join(configDir, 'tasks.yaml'), 'utf8'))
  for (const task of tasks.tasks) task.targetProfiles = ['legacy-profile-v1']
  await writeFile(join(configDir, 'tasks.yaml'), stringify(tasks))
  return configDir
}
