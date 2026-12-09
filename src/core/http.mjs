import robotsParser from 'robots-parser'
import { assertAllowedUrl, sleep } from './util.mjs'

const USER_AGENT = 'dsh-tender-intelligence/0.1-poc'

async function readLimited(response, maxBytes) {
  const declared = Number(response.headers.get('content-length') ?? 0)
  if (declared > maxBytes) throw new Error(`RESPONSE_TOO_LARGE: ${declared}`)
  const chunks = []
  let size = 0
  if (response.body) {
    const reader = response.body.getReader()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) {
        await reader.cancel()
        throw new Error(`RESPONSE_TOO_LARGE: ${size}`)
      }
      chunks.push(value)
    }
  }
  return Buffer.concat(chunks.map(chunk => Buffer.from(chunk)))
}

export class PolicyHttpClient {
  constructor(source) {
    this.source = source
    this.queue = Promise.resolve()
    this.lastRequestAt = 0
    this.robots = new Map()
  }

  async get(url) {
    const operation = this.queue.catch(() => {}).then(() => this.getSerialized(url))
    this.queue = operation
    return operation
  }

  async throttle() {
    const interval = this.source.request?.intervalMs ?? 1500
    const remaining = this.lastRequestAt + interval - Date.now()
    if (remaining > 0) await sleep(remaining)
    this.lastRequestAt = Date.now()
  }

  async request(url, { maxBytes, allowNotFound = false, redirects = 0 } = {}) {
    const allowedUrl = assertAllowedUrl(url, this.source)
    await this.throttle()
    let response
    try {
      response = await fetch(allowedUrl, {
        redirect: 'manual',
        signal: AbortSignal.timeout(this.source.request?.timeoutMs ?? 30000),
        headers: { 'user-agent': `${USER_AGENT} (source=${this.source.id})`, accept: 'text/html,text/plain,application/xhtml+xml' },
      })
    } catch (error) {
      throw new Error(`FETCH_FAILED: ${error?.message ?? error}`, { cause: error })
    }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      if (redirects >= 3) throw new Error('TOO_MANY_REDIRECTS')
      const location = response.headers.get('location')
      if (!location) throw new Error('REDIRECT_LOCATION_MISSING')
      const next = new URL(location, allowedUrl)
      assertAllowedUrl(next, this.source)
      return this.request(next, { maxBytes, allowNotFound, redirects: redirects + 1 })
    }
    if (allowNotFound && response.status === 404) return { status: 404, url: allowedUrl, notFound: true }
    if (response.status < 200 || response.status >= 300) throw new Error(`HTTP_STATUS_${response.status}`)
    const body = await readLimited(response, maxBytes ?? this.source.request?.maxBytes ?? 3000000)
    return {
      status: response.status,
      url: response.url || allowedUrl,
      body,
      headers: Object.fromEntries(response.headers.entries()),
      contentType: response.headers.get('content-type'),
    }
  }

  async robotsFor(url) {
    const origin = new URL(url).origin
    if (this.robots.has(origin)) return this.robots.get(origin)
    const promise = (async () => {
      try {
        const response = await this.request(`${origin}/robots.txt`, { maxBytes: 65536, allowNotFound: true })
        if (response.notFound) return { status: 'not_found', parser: null }
        return { status: 'found', parser: robotsParser(`${origin}/robots.txt`, response.body.toString('utf8')) }
      } catch (error) {
        return { status: 'error', error: error?.message ?? String(error) }
      }
    })()
    this.robots.set(origin, promise)
    return promise
  }

  async getSerialized(url) {
    const allowedUrl = assertAllowedUrl(url, this.source)
    const robots = await this.robotsFor(allowedUrl)
    if (robots.status === 'error') throw new Error(`ROBOTS_CHECK_FAILED: ${robots.error}`)
    if (robots.parser && robots.parser.isAllowed(allowedUrl, USER_AGENT) === false) {
      const error = new Error(`ROBOTS_DISALLOWED: ${allowedUrl}`)
      error.code = 'ROBOTS_DISALLOWED'
      throw error
    }
    const response = await this.request(allowedUrl)
    return {
      url: allowedUrl,
      finalUrl: response.url,
      html: response.body.toString('utf8'),
      retrievedAt: new Date().toISOString(),
      httpStatus: response.status,
      contentType: response.contentType,
      headers: response.headers,
    }
  }
}
