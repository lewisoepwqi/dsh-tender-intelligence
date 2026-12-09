const VERSION = { type: ['string', 'number'], minLength: 1 }
const STRING_LIST = { type: 'array', items: { type: 'string', minLength: 1 } }
const FREE_OBJECT = { type: 'object', free: true }

const SOURCE_ADAPTERS = ['ccgp', 'csg', 'static-html', 'authorized_api_only', 'unassigned', 'manual']
const OUTPUT_ADAPTERS = ['jsonl', 'markdown_run_report', 'markdown_opportunities', 'legacy_excel']
const TASK_TYPES = ['fixture_replay', 'online_discovery', 'legacy_excel_import']

const sourceSchema = {
  type: 'object',
  required: ['id', 'name', 'adapter'],
  properties: {
    id: { type: 'string', minLength: 1 },
    name: { type: 'string', minLength: 1 },
    type: { type: 'string' },
    adapter: { type: 'string', enum: SOURCE_ADAPTERS },
    baseUrl: { type: 'string' },
    searchUrl: { type: 'string' },
    listUrl: { type: 'string' },
    allowedHosts: STRING_LIST,
    originalPublisher: { type: 'boolean' },
    role: { type: 'string', enum: ['original_publisher', 'aggregator', 'authorized_api'] },
    authority: { type: 'string' },
    enabled: { type: 'boolean' },
    status: { type: 'string' },
    accessReview: FREE_OBJECT,
    request: {
      type: 'object',
      properties: {
        intervalMs: { type: 'integer', minimum: 1 },
        timeoutMs: { type: 'integer', minimum: 1 },
        maxBytes: { type: 'integer', minimum: 1 },
        maxPages: { type: 'integer', minimum: 1 },
        maxDetails: { type: 'integer', minimum: 1 },
      },
    },
    allowInsecureHttp: { type: 'boolean' },
    historicalReferenceCount: { type: 'integer', minimum: 0 },
    exampleNoticeUrls: STRING_LIST,
    note: { type: 'string' },
  },
}

const profileSchema = {
  type: 'object',
  required: ['id', 'name'],
  properties: {
    id: { type: 'string', minLength: 1 },
    name: { type: 'string', minLength: 1 },
    enabled: { type: 'boolean' },
    description: { type: 'string' },
    positiveTerms: STRING_LIST,
    broadTerms: STRING_LIST,
    serviceTerms: STRING_LIST,
    excludeTerms: STRING_LIST,
    regions: STRING_LIST,
    stages: STRING_LIST,
    minimumAmountCny: { type: ['number', 'string', 'null'] },
    maximumAmountCny: { type: ['number', 'string', 'null'] },
    priority: { type: 'integer' },
    moduleIds: STRING_LIST,
    industries: STRING_LIST,
    unitTypes: STRING_LIST,
    tags: STRING_LIST,
    modules: { type: 'array', items: FREE_OBJECT },
    status: { type: 'string' },
    reviewMode: { type: 'string' },
    examples: FREE_OBJECT,
  },
}

const moduleSchema = {
  type: 'object',
  required: ['id'],
  properties: {
    id: { type: 'string', minLength: 1 },
    profileId: { type: 'string' },
    row: { type: 'integer', minimum: 1 },
    leadType: { type: 'string' },
    primaryModule: { type: 'string' },
    moduleCode: { type: 'string' },
    moduleName: { type: 'string' },
    definition: { type: 'string' },
    keywordsRaw: { type: 'string' },
    keywords: STRING_LIST,
    requireAny: STRING_LIST,
    broadTerms: STRING_LIST,
    serviceTerms: STRING_LIST,
    excludeTerms: STRING_LIST,
  },
}

const outputSchema = {
  type: 'object',
  required: ['id', 'adapter'],
  properties: {
    id: { type: 'string', minLength: 1 },
    adapter: { type: 'string', enum: OUTPUT_ADAPTERS },
    enabled: { type: 'boolean' },
    includeStages: STRING_LIST,
    includeEvidence: { type: 'boolean' },
    fileName: { type: 'string', minLength: 1 },
    templatePath: { type: ['string', 'null'] },
    contract: { type: 'string' },
    note: { type: 'string' },
    status: { type: 'string' },
  },
}

const taskSchema = {
  type: 'object',
  required: ['id', 'type'],
  properties: {
    id: { type: 'string', minLength: 1 },
    type: { type: 'string', enum: TASK_TYPES },
    enabled: { type: 'boolean' },
    sources: STRING_LIST,
    targetProfiles: STRING_LIST,
    outputProfiles: STRING_LIST,
    fixtures: STRING_LIST,
    keywords: STRING_LIST,
    lookbackHours: { type: 'number', exclusiveMinimum: 0 },
    overlapHours: { type: 'number', minimum: 0 },
    maxPagesPerSource: { type: 'integer', minimum: 1 },
    maxDetailsPerSource: { type: 'integer', minimum: 1 },
    maxDurationSeconds: { type: 'number', exclusiveMinimum: 0 },
    timeZone: { type: 'string' },
    schedule: FREE_OBJECT,
    sourceWorkbook: { type: 'string', minLength: 1 },
    historyIsUnverifiedBusinessData: { type: 'boolean' },
    note: { type: 'string' },
  },
}

const ruleSchema = {
  type: 'object',
  required: ['id'],
  properties: {
    id: { type: 'string', minLength: 1 },
    scope: { type: 'string' },
    severity: { type: 'string', enum: ['error', 'warning', 'review', 'info'] },
    thresholdCny: { type: ['string', 'number'] },
    text: { type: 'string' },
    status: { type: 'string' },
  },
}

const SCHEMAS = {
  'sources.yaml': {
    type: 'object', required: ['version', 'sources'], properties: {
      version: VERSION,
      sources: { type: 'array', items: sourceSchema },
    },
  },
  'target-profiles.yaml': {
    type: 'object', required: ['version'], properties: {
      version: VERSION,
      status: { type: 'string' },
      profiles: { type: 'array', items: profileSchema },
      modules: { type: 'array', items: moduleSchema },
      sourceWorkbook: FREE_OBJECT,
      matching: FREE_OBJECT,
      customerDimensions: FREE_OBJECT,
      dictionaries: FREE_OBJECT,
      versions: FREE_OBJECT,
      samplePolicy: FREE_OBJECT,
    },
  },
  'output-profiles.yaml': {
    type: 'object', required: ['version', 'profiles'], properties: {
      version: VERSION,
      profiles: { type: 'array', items: outputSchema },
    },
  },
  'tasks.yaml': {
    type: 'object', required: ['version', 'tasks'], properties: {
      version: VERSION,
      tasks: { type: 'array', items: taskSchema },
    },
  },
  'rule-pack.yaml': {
    type: 'object', required: ['version'], properties: {
      version: VERSION,
      id: { type: 'string' },
      status: { type: 'string' },
      rules: { type: 'array', items: ruleSchema },
      genericRules: FREE_OBJECT,
      legacyExcelRules: { type: 'array', items: ruleSchema },
      legacyExcelCandidateRules: FREE_OBJECT,
    },
  },
}

function typeMatches(value, type) {
  if (type === 'null') return value === null
  if (type === 'array') return Array.isArray(value)
  if (type === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value)
  if (type === 'integer') return Number.isInteger(value)
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value)
  return typeof value === type
}

function childPath(path, key) {
  return /^[A-Za-z_$][\w$]*$/.test(key) ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`
}

function addIssue(issues, severity, file, path, message) {
  issues.push({ severity, file, path, message })
}

export function validateValue(value, schema, { file = '$', path = '$', issues = [] } = {}) {
  if (schema.free) return issues
  if (value === null && schema.nullable) return issues
  const types = Array.isArray(schema.type) ? schema.type : [schema.type]
  if (schema.type && !types.some(type => typeMatches(value, type))) {
    addIssue(issues, 'error', file, path, `expected ${types.join('|')}, received ${value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value}`)
    return issues
  }
  if (schema.enum && !schema.enum.includes(value)) {
    addIssue(issues, 'error', file, path, `must be one of ${schema.enum.join(', ')}; received ${JSON.stringify(value)}`)
  }
  if (typeof value === 'string' && schema.minLength && value.length < schema.minLength) {
    addIssue(issues, 'error', file, path, `must have at least ${schema.minLength} character(s)`)
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) addIssue(issues, 'error', file, path, `must be >= ${schema.minimum}`)
    if (schema.maximum !== undefined && value > schema.maximum) addIssue(issues, 'error', file, path, `must be <= ${schema.maximum}`)
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) addIssue(issues, 'error', file, path, `must be > ${schema.exclusiveMinimum}`)
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) addIssue(issues, 'error', file, path, `must contain at least ${schema.minItems} item(s)`)
    if (schema.items) value.forEach((item, index) => validateValue(item, schema.items, { file, path: `${path}[${index}]`, issues }))
    return issues
  }
  if (value !== null && typeof value === 'object') {
    for (const key of schema.required ?? []) {
      if (!(key in value)) addIssue(issues, 'error', file, childPath(path, key), 'is required')
    }
    const properties = schema.properties ?? {}
    for (const [key, item] of Object.entries(value)) {
      if (properties[key]) validateValue(item, properties[key], { file, path: childPath(path, key), issues })
      else addIssue(issues, 'warning', file, childPath(path, key), 'unknown field; retained in config hash but not interpreted by this version')
    }
  }
  return issues
}

function checkDuplicates(items, file, path, label, issues) {
  if (!Array.isArray(items)) return
  const seen = new Map()
  items.forEach((item, index) => {
    const id = item?.id
    if (typeof id !== 'string') return
    if (seen.has(id)) addIssue(issues, 'error', file, `${path}[${index}].id`, `duplicate ${label} ${JSON.stringify(id)}; first defined at ${path}[${seen.get(id)}]`)
    else seen.set(id, index)
  })
}

function checkUrl(value, file, path, issues) {
  if (typeof value !== 'string') return null
  let url
  try {
    url = new URL(value)
  } catch {
    addIssue(issues, 'error', file, path, 'must be an absolute http(s) URL')
    return null
  }
  if (!['http:', 'https:'].includes(url.protocol)) addIssue(issues, 'error', file, path, 'must use http or https')
  if (url.username || url.password) addIssue(issues, 'error', file, path, 'must not contain credentials')
  return url
}

function crossValidate(documents, issues) {
  const sources = documents['sources.yaml'].sources
  const outputs = documents['output-profiles.yaml'].profiles
  const tasks = documents['tasks.yaml'].tasks
  const targets = documents['target-profiles.yaml']
  const rules = documents['rule-pack.yaml']

  checkDuplicates(sources, 'sources.yaml', '$.sources', 'source', issues)
  checkDuplicates(outputs, 'output-profiles.yaml', '$.profiles', 'output', issues)
  checkDuplicates(tasks, 'tasks.yaml', '$.tasks', 'task', issues)
  checkDuplicates(targets.profiles, 'target-profiles.yaml', '$.profiles', 'target profile', issues)
  checkDuplicates(targets.modules, 'target-profiles.yaml', '$.modules', 'module', issues)
  checkDuplicates(rules.rules, 'rule-pack.yaml', '$.rules', 'rule', issues)
  checkDuplicates(rules.legacyExcelRules, 'rule-pack.yaml', '$.legacyExcelRules', 'legacy rule', issues)

  if (!Array.isArray(targets.profiles) && !Array.isArray(targets.modules)) {
    addIssue(issues, 'error', 'target-profiles.yaml', '$', 'requires profiles[] or modules[]')
  }

  const sourceIds = new Set(sources.filter(item => typeof item?.id === 'string').map(item => item.id))
  const outputIds = new Set(outputs.filter(item => typeof item?.id === 'string').map(item => item.id))
  const profileIds = new Set([
    targets.version,
    ...(Array.isArray(targets.profiles) ? targets.profiles.map(item => item?.id) : []),
  ].filter(item => typeof item === 'string'))

  sources.forEach((source, index) => {
    const path = `$.sources[${index}]`
    const baseUrl = checkUrl(source.baseUrl, 'sources.yaml', `${path}.baseUrl`, issues)
    for (const key of ['searchUrl', 'listUrl']) {
      if (source[key] !== undefined) checkUrl(source[key], 'sources.yaml', `${path}.${key}`, issues)
    }
    if (source.enabled === true) {
      if (!Array.isArray(source.allowedHosts) || source.allowedHosts.length === 0) {
        addIssue(issues, 'error', 'sources.yaml', `${path}.allowedHosts`, 'enabled sources require at least one allowed host')
      } else if (baseUrl && !source.allowedHosts.includes(baseUrl.hostname)) {
        addIssue(issues, 'error', 'sources.yaml', `${path}.allowedHosts`, `must include the baseUrl host ${baseUrl.hostname}`)
      }
      if (source.accessReview?.status !== 'approved_for_conservative_public_poc') {
        addIssue(issues, 'warning', 'sources.yaml', `${path}.accessReview.status`, 'enabled source does not have the conservative public POC access approval')
      }
    }
  })

  tasks.forEach((task, index) => {
    const path = `$.tasks[${index}]`
    for (const sourceId of task.sources ?? []) {
      if (!sourceIds.has(sourceId)) addIssue(issues, 'error', 'tasks.yaml', `${path}.sources`, `unknown source ${JSON.stringify(sourceId)}`)
    }
    for (const outputId of task.outputProfiles ?? []) {
      if (!outputIds.has(outputId)) addIssue(issues, 'error', 'tasks.yaml', `${path}.outputProfiles`, `unknown output ${JSON.stringify(outputId)}`)
    }
    for (const profileId of task.targetProfiles ?? []) {
      if (!profileIds.has(profileId)) addIssue(issues, 'error', 'tasks.yaml', `${path}.targetProfiles`, `unknown target profile ${JSON.stringify(profileId)}`)
    }
    if (task.type === 'fixture_replay' && !Array.isArray(task.fixtures)) {
      addIssue(issues, 'error', 'tasks.yaml', `${path}.fixtures`, 'fixture_replay tasks require fixtures[]')
    }
    if (task.type === 'online_discovery' && task.enabled === true && (task.sources ?? []).length === 0) {
      addIssue(issues, 'error', 'tasks.yaml', `${path}.sources`, 'enabled online_discovery tasks require at least one source')
    }
    if (task.type === 'legacy_excel_import' && typeof task.sourceWorkbook !== 'string') {
      addIssue(issues, 'error', 'tasks.yaml', `${path}.sourceWorkbook`, 'legacy_excel_import tasks require sourceWorkbook')
    }
  })
}

export function validateConfigDocuments(documents) {
  const issues = []
  for (const [file, schema] of Object.entries(SCHEMAS)) {
    if (!(file in documents)) addIssue(issues, 'error', file, '$', 'required file is missing')
    else validateValue(documents[file], schema, { file, issues })
  }
  if (issues.every(issue => issue.severity === 'warning')) crossValidate(documents, issues)
  return issues
}

export function configError(issues) {
  const errors = issues.filter(issue => issue.severity === 'error')
  const error = new Error(errors.map(issue => `${issue.file}:${issue.path}: ${issue.message}`).join('\n'))
  error.code = 'CONFIG_INVALID'
  error.issues = issues
  return error
}
