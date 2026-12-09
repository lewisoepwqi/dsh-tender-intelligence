import { createHash, randomUUID } from 'node:crypto'
import { closeSync, fsyncSync, mkdirSync, openSync, renameSync, unlinkSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

export const nowIso = () => new Date().toISOString()
export const newId = prefix => `${prefix}_${randomUUID()}`

export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value instanceof Date) return JSON.stringify(value.toISOString())
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`
}

export function stableHash(value) {
  return createHash('sha256').update(stableStringify(value)).digest('hex')
}

export const makeId = (prefix, ...parts) => `${prefix}_${stableHash(parts).slice(0, 32)}`

export function normalizeWhitespace(value) {
  return String(value ?? '').replace(/[\u00a0\u3000]/g, ' ').replace(/\s+/g, ' ').trim()
}

export function normalizeKey(value) {
  return normalizeWhitespace(value).toLocaleLowerCase('zh-CN').replace(/[\s()（）\[\]【】._—–-]/g, '')
}

export function canonicalizeUrl(rawUrl, baseUrl, { upgradeHttp = true } = {}) {
  const url = new URL(normalizeWhitespace(rawUrl), baseUrl)
  if (upgradeHttp && url.protocol === 'http:') url.protocol = 'https:'
  if ((url.protocol === 'https:' && url.port === '443') || (url.protocol === 'http:' && url.port === '80')) url.port = ''
  url.username = ''
  url.password = ''
  return url.toString()
}

export function assertAllowedUrl(rawUrl, source, options = {}) {
  const url = new URL(rawUrl)
  const allowHttp = options.allowInsecureHttp ?? source.allowInsecureHttp ?? false
  if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:')) {
    throw new Error(`PROTOCOL_NOT_ALLOWED: ${url.protocol}`)
  }
  if (url.username || url.password) throw new Error('URL_CREDENTIALS_NOT_ALLOWED')
  const hostname = url.hostname.toLocaleLowerCase()
  const allowed = (source.allowedHosts ?? []).map(host => host.toLocaleLowerCase())
  if (!allowed.includes(hostname)) throw new Error(`HOST_NOT_ALLOWED: ${hostname}`)
  return url.toString()
}

function fsyncPath(path, flags) {
  let descriptor
  try {
    descriptor = openSync(path, flags)
    fsyncSync(descriptor)
  } catch (error) {
    if (!['EINVAL', 'ENOTSUP', 'EISDIR'].includes(error.code)) throw error
  } finally {
    if (descriptor !== undefined) closeSync(descriptor)
  }
}

export function atomicWriteSync(path, content, options = {}) {
  const target = resolve(path)
  mkdirSync(dirname(target), { recursive: true })
  const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`
  const durable = options.fsync !== false
  try {
    const descriptor = openSync(temporary, 'w', options.mode ?? 0o600)
    try {
      writeFileSync(descriptor, content)
      if (durable) fsyncSync(descriptor)
    } finally {
      closeSync(descriptor)
    }
    renameSync(temporary, target)
  } catch (error) {
    try {
      unlinkSync(temporary)
    } catch {}
    throw error
  }
  if (durable) fsyncPath(dirname(target), 'r')
  return target
}

export function readJsonSync(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

export function writeJsonSync(path, value) {
  return atomicWriteSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

export function ensureDirectory(path) {
  mkdirSync(path, { recursive: true })
  return path
}

export function pathExists(path) {
  return existsSync(path)
}

export function errorInfo(error) {
  return {
    name: error?.name ?? 'Error',
    code: error?.code ?? 'UNKNOWN_ERROR',
    message: String(error?.message ?? error),
  }
}

export const sleep = milliseconds => new Promise(resolveSleep => setTimeout(resolveSleep, milliseconds))

export const isAbortError = error => error?.name === 'AbortError' || error?.code === 'ABORT_ERR'
