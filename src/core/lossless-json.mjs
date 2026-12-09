const TAG = '__ti_json_type__'

function encode(value) {
  if (value === undefined) return { [TAG]: 'undefined' }
  if (typeof value === 'bigint') return { [TAG]: 'bigint', value: value.toString() }
  if (typeof value === 'number' && (!Number.isFinite(value) || Object.is(value, -0))) {
    return { [TAG]: 'number', value: Object.is(value, -0) ? '-0' : String(value) }
  }
  if (value instanceof Date) return { [TAG]: 'date', value: value.toISOString() }
  if (Array.isArray(value)) return value.map(encode)
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value).map(([key, item]) => [key, encode(item)])
    if (Object.hasOwn(value, TAG)) return { [TAG]: 'object', value: entries }
    return Object.fromEntries(entries)
  }
  return value
}

function decode(value) {
  if (Array.isArray(value)) return value.map(decode)
  if (value === null || typeof value !== 'object') return value
  if (Object.hasOwn(value, TAG)) {
    if (value[TAG] === 'undefined') return undefined
    if (value[TAG] === 'bigint') return BigInt(value.value)
    if (value[TAG] === 'number') {
      if (value.value === '-0') return -0
      if (value.value === 'NaN') return NaN
      if (value.value === 'Infinity') return Infinity
      if (value.value === '-Infinity') return -Infinity
    }
    if (value[TAG] === 'date') return new Date(value.value)
    if (value[TAG] === 'object') return Object.fromEntries(value.value.map(([key, item]) => [key, decode(item)]))
  }
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decode(item)]))
}

export function losslessStringify(value, space = 0) {
  return JSON.stringify(encode(value), null, space)
}

export function losslessParse(text) {
  return decode(JSON.parse(text))
}
