import { normalizeWhitespace } from './util.mjs'

const SCALE = 1_000_000n
const UNIT_FACTORS = new Map([['元', 1n], ['万元', 10000n], ['亿元', 100000000n]])
const UNKNOWN = new Set(['', '/', '//', '-', '—', '--', '无', '未公开', '未知', '待定', '暂无', '详见公告', '详见招标文件'])

function fail(code, message) {
  throw new Error(`${code}: ${message}`)
}

function scaledDecimal(text) {
  const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(text)
  if (!match) fail('INVALID_MONEY', `Expected a decimal number, received ${text}`)
  const [, sign, integer, fraction = ''] = match
  if (fraction.length > 6) fail('SCALE_OVERFLOW', 'More than 6 decimal places in CNY value')
  const scaled = BigInt(integer) * SCALE + BigInt((fraction + '000000').slice(0, 6))
  return sign === '-' ? -scaled : scaled
}

function formatScaled(scaled) {
  const negative = scaled < 0n
  const value = negative ? -scaled : scaled
  const integer = (value / SCALE).toString()
  const fraction = (value % SCALE).toString().padStart(6, '0').replace(/0+$/, '').padEnd(2, '0')
  return `${negative ? '-' : ''}${integer}.${fraction}`
}

function shiftDecimal(value, places) {
  const negative = value.startsWith('-')
  const unsigned = negative ? value.slice(1) : value
  const [integer, fraction = ''] = unsigned.split('.')
  const digits = `${integer}${fraction}`.replace(/^0+(?=\d)/, '')
  const decimalPosition = integer.length + places
  let output
  if (decimalPosition <= 0) output = `0.${'0'.repeat(-decimalPosition)}${digits}`
  else output = `${digits.slice(0, decimalPosition).padEnd(decimalPosition, '0')}.${digits.slice(decimalPosition)}`
  const [whole, frac = ''] = output.split('.')
  const trimmedFraction = frac.replace(/0+$/, '')
  const result = trimmedFraction ? `${whole}.${trimmedFraction}` : whole
  return `${negative ? '-' : ''}${result}`
}

export function parseMoney(raw, { unit = null, kind, currency = 'CNY', missingReason = null } = {}) {
  const original = raw
  const text = normalizeWhitespace(raw)
  if (raw === null || raw === undefined || UNKNOWN.has(text)) {
    return { kind, raw: original ?? null, currency, unit, normalizedCny: null, status: 'unknown', missingReason: missingReason ?? 'not_published_or_unparsed' }
  }
  if (typeof raw === 'number' && !Number.isFinite(raw)) fail('INVALID_MONEY', 'Non-finite number')
  if (unit !== null && !UNIT_FACTORS.has(unit)) fail('UNSUPPORTED_UNIT', unit)
  if (currency !== 'CNY') fail('UNSUPPORTED_CURRENCY', currency)
  if (/\$|美元|USD/i.test(text)) fail('UNSUPPORTED_CURRENCY', text)

  let detectedUnit = null
  if (text.includes('亿元')) detectedUnit = '亿元'
  else if (text.includes('万元')) detectedUnit = '万元'
  else if (text.includes('元')) detectedUnit = '元'
  if (detectedUnit && unit !== null && unit !== detectedUnit) fail('UNIT_CONFLICT', `${unit} versus ${detectedUnit}`)
  const effectiveUnit = detectedUnit ?? unit ?? '元'
  let numeric = text
    .replace(/[￥¥,\s]/g, '')
    .replace(/人民币|CNY/gi, '')
    .replace(/亿元|万元|元/g, '')
    .replace(/[（(][^（）()]*[）)]/g, '')
    .replace(/^[+-]?(?=\d)/, match => match)
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(numeric)) fail('INVALID_MONEY', text)
  if (numeric.startsWith('.')) numeric = `0${numeric}`
  if (numeric.startsWith('-.')) numeric = numeric.replace('-.', '-0.')
  if (numeric.startsWith('+.')) numeric = numeric.replace('+.', '+0.')
  const scaled = scaledDecimal(numeric) * UNIT_FACTORS.get(effectiveUnit)
  return {
    kind,
    raw: original,
    currency,
    unit: effectiveUnit,
    normalizedCny: formatScaled(scaled),
    status: 'reported',
    missingReason: null,
  }
}

export function moneyToWan(money) {
  if (!money || money.normalizedCny === null || money.normalizedCny === undefined) return null
  const result = shiftDecimal(money.normalizedCny, -4)
  return result === '-0' ? '0' : result
}
