import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

export const name = 'ti-p0-schedule-probe'
export const inject = ['schedule', 'sessionController']

export async function apply(ctx, config = {}) {
  const evidencePath = resolve(config.evidencePath ?? './.runtime/evidence/p0-schedule.json')
  const report = {
    schemaVersion: 1,
    probe: 'dsh-schedule-management',
    observedAt: new Date().toISOString(),
    status: 'started',
    deliveryExercised: false,
  }
  let id
  try {
    const created = await ctx.schedule.create({
      title: 'TI P0 disposable schedule probe',
      prompt: 'Management API probe only; this task is deleted before any delivery.',
      timing: { kind: 'after', after_seconds: 3600 },
      target: { kind: 'new_once' },
    })
    id = created.id
    const listed = await ctx.schedule.list({ limit: 100 })
    const viewed = await ctx.schedule.view({ id })
    await ctx.schedule.edit({ id, action: 'delete' })
    const afterDelete = await ctx.schedule.view({ id })
    report.status = listed.items.some(item => item.id === id) && viewed.id === id && !('code' in viewed) && afterDelete.code === 'schedule_not_found' ? 'passed' : 'failed'
    report.createdId = id
    report.deleted = true
  } catch (error) {
    report.status = 'failed'
    report.error = { name: error?.name, code: error?.code, message: String(error?.message ?? error) }
    if (id) {
      try {
        await ctx.schedule.edit({ id, action: 'delete' })
        report.cleanup = 'deleted_after_failure'
      } catch (cleanupError) {
        report.cleanup = String(cleanupError?.message ?? cleanupError)
      }
    }
  } finally {
    mkdirSync(dirname(evidencePath), { recursive: true })
    writeFileSync(evidencePath, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 })
  }
}
