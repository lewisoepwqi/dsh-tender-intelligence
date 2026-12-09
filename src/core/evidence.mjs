import { makeId, normalizeWhitespace } from './util.mjs'

export function createEvidence({
  entityType,
  entityKey,
  fieldName,
  quote,
  extractedValue,
  rawDocumentId,
  contentText,
  extractionMethod = 'deterministic_parser',
  claimType = 'source_fact',
  confidence = 1,
  verificationStatus = 'verified_quote',
}) {
  const normalizedQuote = normalizeWhitespace(quote)
  const normalizedDocument = normalizeWhitespace(contentText)
  if (!normalizedQuote || !normalizedDocument.includes(normalizedQuote)) {
    throw new Error(`EVIDENCE_QUOTE_NOT_FOUND: ${entityType}.${fieldName}`)
  }
  return {
    id: makeId('evd', entityType, entityKey, fieldName, rawDocumentId, extractionMethod, extractedValue),
    entityType,
    entityKey,
    fieldName,
    quote: normalizedQuote,
    extractedValue,
    rawDocumentId,
    extractionMethod,
    claimType,
    confidence,
    verificationStatus,
  }
}

export function evidenceForFields({ entityType, entityKey, fields, rawDocumentId, contentText }) {
  return Object.entries(fields)
    .filter(([, value]) => value !== null && value !== undefined && String(value) !== '')
    .map(([fieldName, value]) => createEvidence({
      entityType,
      entityKey,
      fieldName,
      quote: value,
      extractedValue: value,
      rawDocumentId,
      contentText,
    }))
}
