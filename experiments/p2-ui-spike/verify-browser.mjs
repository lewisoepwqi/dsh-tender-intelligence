import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const baseUrlArgument = process.argv[2] ?? 'http://127.0.0.1:3083/'
const evidencePath = process.argv[3] ?? '.runtime/evidence/p2-ui-spike-browser.json'
const authLog = process.argv[4]
const baseUrl = authLog ? readFileSync(authLog, 'utf8').match(/dsh web: (http:\/\/\S+)/)?.[1] : baseUrlArgument
if (!baseUrl) throw new Error('No authenticated dsh web URL found in log')
const safeUrl = value => String(value).replace(/([?&]token=)[^&]+/g, '$1REDACTED')
const debuggingPort = 9223
const profileDir = mkdtempSync(join(tmpdir(), 'p2-ui-spike-chrome-'))
const chrome = spawn('/usr/bin/google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=${debuggingPort}`, `--user-data-dir=${profileDir}`, 'about:blank',
], { stdio: 'ignore' })

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
async function waitForJson(url, attempts = 60) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(url)
      if (response.ok) return await response.json()
    } catch {}
    await sleep(250)
  }
  throw new Error(`Chrome debugging endpoint not ready: ${url}`)
}

let socket
let nextId = 1
const pending = new Map()
const consoleErrors = []
function send(method, params = {}) {
  const id = nextId++
  const promise = new Promise((resolve, reject) => pending.set(id, { resolve, reject }))
  socket.send(JSON.stringify({ id, method, params }))
  return promise
}

try {
  const version = await waitForJson(`http://127.0.0.1:${debuggingPort}/json/version`)
  const targets = await waitForJson(`http://127.0.0.1:${debuggingPort}/json/list`)
  const page = targets.find(target => target.type === 'page')
  if (!page) throw new Error('No Chrome page target')
  socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = reject
  })
  socket.onmessage = event => {
    const message = JSON.parse(event.data)
    if (message.id) {
      const handler = pending.get(message.id)
      if (!handler) return
      pending.delete(message.id)
      if (message.error) handler.reject(new Error(JSON.stringify(message.error)))
      else handler.resolve(message.result)
    } else if (message.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(message.params.exceptionDetails?.text ?? 'Runtime.exceptionThrown')
    } else if (message.method === 'Log.entryAdded' && message.params.entry?.level === 'error') {
      consoleErrors.push(message.params.entry.text)
    }
  }
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Log.enable')
  await send('Page.navigate', { url: baseUrl })
  await sleep(3500)

  const before = await send('Runtime.evaluate', {
    expression: `(() => {
      const entries = window.__DSH_BOOT__?.entries ?? []
      const labels = [...document.querySelectorAll('button,[role="button"],a')].map(el => el.textContent.trim()).filter(Boolean)
      return { title: document.title, url: location.href, text: document.body.innerText.slice(0, 1200), labels: labels.slice(0, 80), spikeEntry: entries.some(entry => entry.id === '@local/dsh-p2-ui-spike') }
    })()`,
    returnByValue: true,
  })
  const beforeValue = before.result.value

  const modeResult = await send('Runtime.evaluate', {
    expression: `(() => {
      const target = [...document.querySelectorAll('button,[role="button"],a')].find(el => /^standard mode$/i.test(el.textContent.trim()))
      if (!target) return false
      target.click()
      return true
    })()`,
    returnByValue: true,
  })
  await sleep(600)
  const modeLabels = await send('Runtime.evaluate', {
    expression: `[...document.querySelectorAll('button,[role="button"],a,[role="option"]')].map(el => el.textContent.trim()).filter(Boolean)`,
    returnByValue: true,
  })
  const previewResult = await send('Runtime.evaluate', {
    expression: `(() => {
      const target = [...document.querySelectorAll('button,[role="button"],a,[role="option"]')].find(el => /^preview( mode)?$/i.test(el.textContent.trim()))
      if (!target) return false
      target.click()
      return true
    })()`,
    returnByValue: true,
  })
  await sleep(600)
  const dismissResult = await send('Runtime.evaluate', {
    expression: `(() => {
      const candidates = [...document.querySelectorAll('button,[role="button"],a')]
      const target = candidates.find(el => /^(plugins?|插件)$/i.test(el.textContent.trim()))
      if (target) { target.click(); return 'plugins' }
      const continueButton = candidates.find(el => /^continue$/i.test(el.textContent.trim()))
      if (continueButton) { continueButton.click(); return 'continue' }
      return false
    })()`,
    returnByValue: true,
  })
  await sleep(1800)
  const clickResult = await send('Runtime.evaluate', {
    expression: `(() => {
      const candidates = [...document.querySelectorAll('button,[role="button"],a')]
      const target = candidates.find(el => /^(plugins?|插件)$/i.test(el.textContent.trim()))
      if (!target) return false
      target.click()
      return true
    })()`,
    returnByValue: true,
  })
  await sleep(2500)

  const after = await send('Runtime.evaluate', {
    expression: `(() => ({
      title: document.title,
      url: location.href,
      text: document.body.innerText.slice(0, 2400),
      hasTenderTitle: document.body.innerText.includes('招投标助手'),
      hasSpikeCopy: document.body.innerText.includes('P2 原生伴生页 spike 已加载'),
      hasTestButton: [...document.querySelectorAll('button')].some(button => button.textContent.includes('测试认证写通道')),
    }))()`,
    returnByValue: true,
  })
  const afterValue = after.result.value
  const evidence = {
    schemaVersion: 1,
    observedAt: new Date().toISOString(),
    chromeVersion: version.Browser,
    baseUrl: safeUrl(baseUrl),
    before: { ...beforeValue, url: safeUrl(beforeValue.url) },
    clickedPlugins: clickResult.result.value,
    dismissAction: dismissResult.result.value,
    modeClicked: modeResult.result.value,
    modeLabels: modeLabels.result.value,
    previewSelected: previewResult.result.value,
    after: { ...afterValue, url: safeUrl(afterValue.url) },
    consoleErrors,
    passed: Boolean(beforeValue.spikeEntry && clickResult.result.value && afterValue.hasTenderTitle && afterValue.hasSpikeCopy),
  }
  writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`, { mode: 0o600 })
  console.log(JSON.stringify(evidence, null, 2))
  if (!evidence.passed) process.exitCode = 2
} finally {
  socket?.close()
  chrome.kill('SIGTERM')
  await sleep(300)
  rmSync(profileDir, { recursive: true, force: true })
}
