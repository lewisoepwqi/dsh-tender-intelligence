import { normalizeWhitespace } from '../util.mjs'
import { createEvidence, evidenceForFields } from '../evidence.mjs'

export const text = value => normalizeWhitespace(value)

export function fullText($, selector) {
  const clone = $.root().clone()
  clone.find('script,style,noscript').remove()
  const selected = selector ? clone.find(selector) : clone
  return normalizeWhitespace(selected.text())
}

export function tableRows($, table) {
  const matrix = []
  $(table).find('tr').each((rowIndex, row) => {
    matrix[rowIndex] ??= []
    let column = 0
    $(row).find('th,td').each((_, cell) => {
      while (matrix[rowIndex][column] !== undefined) column += 1
      const value = text($(cell).text())
      const rowspan = Math.max(1, Number($(cell).attr('rowspan') ?? 1))
      const colspan = Math.max(1, Number($(cell).attr('colspan') ?? 1))
      for (let r = 0; r < rowspan; r += 1) {
        for (let c = 0; c < colspan; c += 1) {
          matrix[rowIndex + r] ??= []
          matrix[rowIndex + r][column + c] = value
        }
      }
      column += colspan
    })
  })
  return matrix.filter(row => row?.some(value => value !== undefined && value !== '')).map(row => row.map(value => value ?? ''))
}

export function rowObjects(matrix) {
  if (!matrix.length) return []
  const headers = matrix[0]
  return matrix.slice(1).filter(row => row.some(Boolean)).map(row => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ''])))
}

export function fieldEvidence(args) {
  return evidenceForFields(args)
}

export function customEvidence(args) {
  return createEvidence(args)
}

export function parseDateRaw(raw) {
  const value = text(raw)
  let match = /(\d{4})年(\d{1,2})月(\d{1,2})日(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(value)
  if (!match) match = /(\d{4})[.-](\d{1,2})[.-](\d{1,2})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(value)
  if (!match) return null
  const [, year, month, day, hour = '00', minute = '00', second = '00'] = match
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${hour.padStart(2, '0')}:${minute}:${second}+08:00`
}

export function roundHint(projectName) {
  const value = text(projectName)
  if (/二次|第二次|重新采购|重新招标/.test(value)) return '二次'
  if (/三次|第三次/.test(value)) return '三次'
  if (/四次|第四次/.test(value)) return '四次'
  return 'initial'
}

export function sourceNoticeId(url) {
  const path = new URL(url).pathname
  const file = path.split('/').pop() ?? path
  return file.replace(/\.(?:html?|jhtml)$/i, '') || path
}
