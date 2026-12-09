import { readFileSync, writeFileSync } from 'node:fs'

const logPath = process.argv[2]
const evidencePath = process.argv[3]
const origin = 'http://127.0.0.1:3083'
const launchUrl = readFileSync(logPath, 'utf8').match(/dsh web: (http:\/\/\S+)/)?.[1]
if (!launchUrl) throw new Error('No authenticated launch URL found')
const exchange = await fetch(launchUrl, { redirect: 'manual' })
const setCookie = exchange.headers.get('set-cookie')
if (!setCookie) throw new Error(`Token exchange did not set a cookie: ${exchange.status}`)
const cookie = setCookie.split(';')[0]
const endpoint = `${origin}/api/tender-p2-spike`

const unauthenticated = await fetch(endpoint)
const authenticatedGet = await fetch(endpoint, { headers: { cookie } })
const authenticatedPost = await fetch(endpoint, {
  method: 'POST',
  headers: { cookie, origin, 'content-type': 'application/json', 'x-dsh-tender-spike': '1' },
  body: JSON.stringify({ message: 'P2 authenticated write-channel spike' }),
})
const crossOrigin = await fetch(endpoint, {
  method: 'POST',
  headers: { cookie, origin: 'https://evil.example', 'content-type': 'application/json', 'x-dsh-tender-spike': '1' },
  body: JSON.stringify({ message: 'must be rejected' }),
})
const missingHeader = await fetch(endpoint, {
  method: 'POST',
  headers: { cookie, origin, 'content-type': 'application/json' },
  body: JSON.stringify({ message: 'must be rejected' }),
})
const evidence = {
  schemaVersion: 1,
  observedAt: new Date().toISOString(),
  tokenExchangeStatus: exchange.status,
  unauthenticated: { status: unauthenticated.status, body: await unauthenticated.json() },
  authenticatedGet: { status: authenticatedGet.status, body: await authenticatedGet.json() },
  authenticatedPost: { status: authenticatedPost.status, body: await authenticatedPost.json() },
  crossOrigin: { status: crossOrigin.status, body: await crossOrigin.json() },
  missingHeader: { status: missingHeader.status, body: await missingHeader.json() },
  passed: [302, 303].includes(exchange.status) && unauthenticated.status === 401 && authenticatedGet.status === 200 && authenticatedPost.status === 200 && crossOrigin.status === 403 && missingHeader.status === 400,
  note: 'The launch token and cookie were read only inside this process and are not included in evidence.',
}
writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`, { mode: 0o600 })
console.log(JSON.stringify(evidence, null, 2))
if (!evidence.passed) process.exitCode = 2
