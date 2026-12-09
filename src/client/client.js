window.__ModuleLoader__.load({
  id: 'dsh-tender-intelligence',
  factory: require => {
    const React = require('react')
    const h = React.createElement
    const inject = ['slots']

    const css = `
      .ti-companion{--ti-bg:var(--dsw-alias-bg-base,#f6f8fb);--ti-card:var(--dsw-alias-bg-layer-1,#fff);--ti-elevated:var(--dsw-alias-bg-layer-2,#fff);--ti-input:var(--dsw-alias-bg-layer-1,#fff);--ti-ink:var(--dsw-alias-label-primary,#172033);--ti-muted:var(--dsw-alias-label-secondary,#667085);--ti-faint:var(--dsw-alias-label-tertiary,#98a2b3);--ti-line:var(--dsw-alias-border-l2,#d9e0ea);--ti-line-strong:var(--dsw-alias-border-l3,#cbd5e1);--ti-accent:var(--dsw-alias-state-business-primary,#2457d6);--ti-accent-soft:var(--dsw-alias-state-business-tertiary,#eaf0ff);--ti-on-accent:var(--dsw-alias-label-on-color,#fff);--ti-good:var(--dsw-alias-state-success-primary,#176b45);--ti-good-soft:var(--dsw-alias-state-success-tertiary,#e8f5ee);--ti-warn:var(--dsw-alias-state-warn-label,#8a4b0f);--ti-warn-soft:var(--dsw-alias-state-warn-tertiary,#fff3df);--ti-bad:var(--dsw-alias-state-error-primary,#a12b2b);--ti-bad-soft:color-mix(in srgb,var(--dsw-alias-state-error-primary,#a12b2b) 14%,var(--ti-card,#fff));--ti-hover:var(--dsw-alias-interactive-bg-hover,#f1f5f9);--ti-active:var(--dsw-alias-interactive-bg-active,#e8eefc);--ti-selection:var(--dsw-alias-bg-document-selection,#dbe8ff);--ti-blockquote:var(--dsw-alias-bg-layer-2,#fafbfc);font-family:var(--dsw-font-family,inherit);color:var(--ti-ink);background:var(--ti-bg);max-width:980px;margin:0 auto;padding:24px;line-height:1.55;color-scheme:normal;accent-color:var(--ti-accent)}
      .ti-companion *{box-sizing:border-box}.ti-companion ::selection{background:var(--ti-selection)}.ti-companion h1{font-size:26px;line-height:1.25;margin:0 0 8px;letter-spacing:-.02em}.ti-companion h2{font-size:20px;margin:0 0 12px;letter-spacing:-.01em}.ti-companion h3{font-size:16px;margin:0 0 8px}.ti-companion p{margin:0 0 12px}.ti-companion .muted{color:var(--ti-muted)}.ti-companion .small{font-size:13px}.ti-companion .card{background:var(--ti-card);border:1px solid var(--ti-line);border-radius:14px;padding:20px;margin:0 0 16px;box-shadow:var(--dsw-elevation-soft,0 1px 2px rgba(16,24,40,.04))}.ti-companion .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.ti-companion .stack{display:grid;gap:12px}.ti-companion .row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.ti-companion .spread{display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap}.ti-companion label{display:grid;gap:6px;font-weight:600;font-size:14px}.ti-companion input[type=text],.ti-companion input[type=number],.ti-companion textarea{width:100%;border:1px solid var(--ti-line);border-radius:9px;padding:10px 12px;font:inherit;background:var(--ti-input);color:var(--ti-ink)}.ti-companion textarea{min-height:88px;resize:vertical}.ti-companion input::placeholder,.ti-companion textarea::placeholder{color:var(--ti-faint);opacity:1}.ti-companion input:focus,.ti-companion textarea:focus,.ti-companion button:focus-visible{outline:2px solid color-mix(in srgb,var(--ti-accent) 55%,transparent);outline-offset:2px}.ti-companion button{border:1px solid var(--ti-line);border-radius:9px;padding:9px 14px;font:inherit;font-weight:600;background:var(--ti-card);color:var(--ti-ink);cursor:pointer;transition:background-color .15s ease,border-color .15s ease}.ti-companion button.primary{background:var(--ti-accent);border-color:var(--ti-accent);color:var(--ti-on-accent)}.ti-companion button.ghost{background:transparent}.ti-companion button:disabled{opacity:.55;cursor:not-allowed}.ti-companion .choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.ti-companion .choice{text-align:left;padding:18px;border:1px solid var(--ti-line);border-radius:12px;background:var(--ti-card);cursor:pointer;color:var(--ti-ink)}.ti-companion .choice strong{display:block;font-size:17px;margin-bottom:6px}.ti-companion .steps{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0}.ti-companion .step{padding:6px 10px;border-radius:999px;background:var(--ti-elevated);color:var(--ti-muted);font-size:13px;font-weight:600}.ti-companion .step.active{background:var(--ti-accent-soft);color:var(--ti-accent)}.ti-companion .step.done{background:var(--ti-good-soft);color:var(--ti-good)}.ti-companion .badge{display:inline-flex;align-items:center;border-radius:999px;padding:3px 9px;font-size:12px;font-weight:700;background:var(--ti-elevated);color:var(--ti-muted)}.ti-companion .badge.good{background:var(--ti-good-soft);color:var(--ti-good)}.ti-companion .badge.warn{background:var(--ti-warn-soft);color:var(--ti-warn)}.ti-companion .badge.bad{background:var(--ti-bad-soft);color:var(--ti-bad)}.ti-companion .notice{padding:12px 14px;border-radius:10px;background:var(--ti-accent-soft);color:var(--ti-ink);margin:0 0 14px}.ti-companion .error{padding:12px 14px;border-radius:10px;background:var(--ti-bad-soft);color:var(--ti-bad);margin:0 0 14px}.ti-companion .metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:14px 0}.ti-companion .metric{border:1px solid var(--ti-line);border-radius:10px;padding:12px;background:var(--ti-card)}.ti-companion .metric b{display:block;font-size:22px}.ti-companion .review{border-top:1px solid var(--ti-line);padding-top:14px;margin-top:14px}.ti-companion details{margin:8px 0}.ti-companion summary{cursor:pointer;font-weight:600}.ti-companion blockquote{margin:8px 0;padding:10px 12px;border:1px solid var(--ti-line);border-radius:8px;background:var(--ti-blockquote);white-space:pre-wrap}.ti-companion fieldset{border:1px solid var(--ti-line);border-radius:10px;padding:12px;margin:0}.ti-companion legend{font-weight:600;padding:0 6px}.ti-companion .check{display:flex;gap:8px;align-items:flex-start;font-weight:500}.ti-companion .check input{margin-top:5px}.ti-companion .divider{height:1px;background:var(--ti-line);margin:16px 0}
      .ti-companion .tabs{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0}.ti-companion .tabs button.active{background:var(--ti-accent-soft);border-color:var(--ti-accent);color:var(--ti-accent)}.ti-companion select{width:100%;border:1px solid var(--ti-line);border-radius:9px;padding:10px 12px;font:inherit;background:var(--ti-input);color:var(--ti-ink)}.ti-companion pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--ti-blockquote);border:1px solid var(--ti-line);border-radius:10px;padding:14px;font:inherit;font-size:14px;line-height:1.55}.ti-companion .check-list{display:grid;gap:8px;max-height:260px;overflow:auto;padding:4px}.ti-companion .dictionary-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 14px;max-height:260px;overflow:auto;padding:4px}.ti-companion .dictionary-options .check{align-items:center}.ti-companion .dictionary-options .check input{flex:0 0 auto;margin-top:0}.ti-companion .dictionary-entry{padding:14px 0;border-top:1px solid var(--ti-line)}.ti-companion .dictionary-entry:first-child{border-top:0;padding-top:0}.ti-companion .status-line{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .ti-companion input[type=date]{width:100%;border:1px solid var(--ti-line);border-radius:9px;padding:9px 12px;font:inherit;background:var(--ti-input);color:var(--ti-ink)}.ti-companion input:focus,.ti-companion select:focus,.ti-companion textarea:focus{outline:2px solid color-mix(in srgb,var(--ti-accent) 55%,transparent);outline-offset:2px}.ti-companion .filter-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.ti-companion .filter-grid .wide{grid-column:1/-1}.ti-companion .project-row{display:grid;grid-template-columns:minmax(220px,1.5fr) minmax(150px,1fr) minmax(180px,1.2fr);gap:14px;padding:16px 0;border-top:1px solid var(--ti-line);align-items:start}.ti-companion .project-row:first-child{border-top:0;padding-top:0}.ti-companion .project-title{text-align:left;background:transparent;border:0;padding:0;color:var(--ti-accent);font-size:16px;white-space:normal}.ti-companion .project-meta{display:grid;gap:4px;font-size:13px;color:var(--ti-muted);min-width:0}.ti-companion .project-meta strong{color:var(--ti-ink)}.ti-companion .project-tags{display:flex;gap:6px;flex-wrap:wrap}.ti-companion .timeline{display:grid;gap:0}.ti-companion .timeline-item{display:grid;grid-template-columns:120px 1fr;gap:14px;padding:14px 0;border-top:1px solid var(--ti-line)}.ti-companion .timeline-item:first-child{border-top:0}.ti-companion .table-wrap{overflow-x:auto}.ti-companion table{border-collapse:collapse;width:100%;font-size:13px}.ti-companion th,.ti-companion td{text-align:left;vertical-align:top;padding:10px;border-bottom:1px solid var(--ti-line);min-width:110px}.ti-companion th{color:var(--ti-muted);white-space:nowrap}.ti-companion a{color:var(--ti-accent)}.ti-companion .pager{display:flex;gap:10px;align-items:center;justify-content:flex-end;flex-wrap:wrap}.ti-companion .empty{padding:28px 12px;text-align:center;color:var(--ti-muted)}
      .ti-companion .agent-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.ti-companion .agent-form .wide{grid-column:1/-1}.ti-companion .agent-run{text-align:left;width:100%;white-space:normal}.ti-companion .agent-run.active{border-color:var(--ti-accent);background:var(--ti-accent-soft)}.ti-companion .agent-run-meta{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0}.ti-companion .agent-budget{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:10px 0;font-size:13px}.ti-companion .agent-budget>div{padding:8px 10px;border:1px solid var(--ti-line);border-radius:8px;background:var(--ti-elevated)}.ti-companion .agent-budget span{display:block;color:var(--ti-muted);font-size:12px}.ti-companion .agent-trace{display:grid;gap:10px}.ti-companion .agent-trace-entry{border:1px solid var(--ti-line);border-radius:10px;padding:12px;background:var(--ti-elevated)}.ti-companion .agent-trace-entry dl{display:grid;grid-template-columns:90px minmax(0,1fr);gap:6px 12px;margin:10px 0 0;font-size:13px}.ti-companion .agent-trace-entry dt{color:var(--ti-muted)}.ti-companion .agent-trace-entry dd{margin:0;min-width:0;overflow-wrap:anywhere;white-space:pre-wrap}.ti-companion .agent-identifiers{display:grid;gap:4px;margin:10px 0;font-size:13px}.ti-companion .agent-identifiers code{overflow-wrap:anywhere}.ti-companion .agent-inline-error{margin:10px 0 0}
      @media(hover:hover){.ti-companion button:hover:not(:disabled){background:var(--ti-hover);border-color:var(--ti-line-strong)}.ti-companion button.primary:hover:not(:disabled){background:color-mix(in srgb,var(--ti-accent) 90%,var(--ti-ink));border-color:color-mix(in srgb,var(--ti-accent) 90%,var(--ti-ink))}.ti-companion .choice:hover{border-color:var(--ti-accent);background:var(--ti-accent-soft)}.ti-companion .project-title:hover:not(:disabled){background:transparent;text-decoration:underline}}
      @media(max-width:860px){.ti-companion .filter-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.ti-companion .project-row{grid-template-columns:1fr 1fr}.ti-companion .project-row>div:last-child{grid-column:1/-1}}
      @media(max-width:720px){.ti-companion{padding:16px}.ti-companion .grid,.ti-companion .choices,.ti-companion .metrics,.ti-companion .dictionary-options,.ti-companion .filter-grid,.ti-companion .project-row,.ti-companion .agent-form,.ti-companion .agent-budget{grid-template-columns:1fr}.ti-companion .project-row>div:last-child,.ti-companion .agent-form .wide{grid-column:auto}.ti-companion .metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.ti-companion .timeline-item,.ti-companion .agent-trace-entry dl{grid-template-columns:1fr;gap:4px}.ti-companion .pager{justify-content:flex-start}}
      @media(prefers-color-scheme:dark){:root:not([data-ds-theme-source]) .ti-companion{--ti-bg:#151517;--ti-card:#232325;--ti-elevated:#2b2b2e;--ti-input:#232325;--ti-ink:#f2f3f5;--ti-muted:#b7bac2;--ti-faint:#8b909a;--ti-line:#ffffff1f;--ti-line-strong:#ffffff29;--ti-accent:#8aabff;--ti-accent-soft:#26345a;--ti-on-accent:#101526;--ti-good:#7ee2ae;--ti-good-soft:#203a2d;--ti-warn:#f5c178;--ti-warn-soft:#3a2f20;--ti-bad:#ff9d9d;--ti-bad-soft:#402525;--ti-hover:#ffffff0f;--ti-active:#ffffff1f;--ti-selection:#36538f;--ti-blockquote:#2b2b2e}}
    `

    async function api(path, body) {
      const response = await fetch(`/api/tender/companion/${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: body === undefined ? {} : { 'content-type': 'application/json', 'x-dsh-tender-request': '1' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const value = await response.json()
      if (!response.ok || !value.ok) throw new Error(value.error?.message ?? `请求失败（${response.status}）`)
      return value.value
    }

    function splitTerms(value) {
      return String(value ?? '').split(/[,，、\n]+/).map(item => item.trim()).filter(Boolean)
    }

    function Steps({ step }) {
      const labels = ['开始', '来源与范围', '确认方案', '运行结果']
      return h('div', { className: 'steps', 'aria-label': '首次使用进度' }, labels.map((label, index) => h(
        'span',
        { key: label, className: `step ${index + 1 === step ? 'active' : index + 1 < step ? 'done' : ''}` },
        `${index + 1}. ${label}`,
      )))
    }

    function Metric({ label, value, tone = '' }) {
      return h('div', { className: 'metric' }, h('span', { className: 'muted small' }, label), h('b', null, value), tone ? h('span', { className: `badge ${tone}` }, tone === 'good' ? '正常' : tone === 'warn' ? '需注意' : '失败') : null)
    }

    function ReviewCard({ review, onDecide, busy }) {
      const [actor, setActor] = React.useState('')
      const [rationale, setRationale] = React.useState('')
      const decide = decision => onDecide(review.id, decision, actor, rationale)
      return h(
        'article',
        { className: 'review', key: review.id },
        h('div', { className: 'spread' }, h('h3', null, review.reason), h('span', { className: 'badge warn' }, '待你判断')),
        h('p', { className: 'small muted' }, `${review.entityType} · ${review.entityId}`),
        review.evidence?.length ? h('details', null, h('summary', null, '查看原文依据'), review.evidence.map((item, index) => h('blockquote', { key: `${item.field_name}-${index}` }, item.quote))) : h('p', { className: 'small muted' }, '暂无可用原文依据。'),
        h('div', { className: 'grid' },
          h('label', null, '处理人', h('input', { type: 'text', value: actor, onChange: event => setActor(event.target.value), placeholder: '填写你的名字' })),
          h('label', null, '判断依据', h('input', { type: 'text', value: rationale, onChange: event => setRationale(event.target.value), placeholder: '例如：已核对公告原文，属于我司业务范围' })),
        ),
        h('div', { className: 'row', style: { marginTop: '10px' } },
          h('button', { type: 'button', className: 'primary', disabled: busy || !actor.trim() || !rationale.trim(), onClick: () => decide('confirm_relevant') }, '确认与业务相关'),
          h('button', { type: 'button', disabled: busy || !actor.trim() || !rationale.trim(), onClick: () => decide('not_relevant') }, '暂不考虑'),
          h('button', { type: 'button', disabled: busy || !actor.trim() || !rationale.trim(), onClick: () => decide('information_issue') }, '信息有误，需要核对'),
        ),
      )
    }

    function AgentBudgetPanel() {
      const [data, setData] = React.useState(null)
      const [draft, setDraft] = React.useState(null)
      const [actor, setActor] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')
      const [message, setMessage] = React.useState('')
      const load = async () => {
        try { const value = await api('agent-search/config'); setData(value); setDraft(value.budget) } catch (reason) { setError(reason.message) }
      }
      React.useEffect(() => { void load() }, [])
      const save = async () => {
        setBusy(true); setError(''); setMessage('')
        try { const value = await api('agent-search/config/save', { actor, expectedCurrentVersionId: data.currentVersionId, budget: draft }); setData(value); setDraft(value.budget); setMessage('检索预算已保存并生效。') } catch (reason) { setError(reason.message) } finally { setBusy(false) }
      }
      if (!draft) return h('div', { className: 'card' }, error ? h('div', { className: 'error' }, error) : '正在读取检索预算…')
      const field = (key, label, min, max) => h('label', { key }, label, h('input', { type: 'number', min, max, value: draft[key], onChange: event => setDraft(current => ({ ...current, [key]: Number(event.target.value) })) }))
      return h('div', { className: 'card' },
        h('h2', null, 'Agent 检索预算'),
        h('p', { className: 'muted small' }, '这些上限用于 Agent 自主迭代检索。Token 按文本长度估算，不是供应商账单；预算耗尽会明确记录，不会当成“无商机”。'),
        h('label', null, '操作人', h('input', { type: 'text', value: actor, onChange: event => setActor(event.target.value) })),
        h('div', { className: 'grid', style: { marginTop: '12px' } },
          field('maxSearchRequests', '最大搜索请求数', 1, 20), field('maxDetailFetches', '最大详情抓取数', 1, 50),
          field('maxIterations', '最大迭代轮数', 1, 10), field('maxTokens', '最大估算 Token 数', 1, 100000),
          field('maxDurationSeconds', '最大时长（秒）', 1, 900), field('trackingShare', '跟踪预算占比（%）', 0, 100),
        ),
        error ? h('div', { className: 'error' }, error) : null,
        message ? h('div', { className: 'notice' }, message) : null,
        h('button', { type: 'button', className: 'primary', disabled: busy || !actor.trim(), onClick: save }, busy ? '正在保存…' : '保存预算并生效'),
      )
    }

    const AGENT_SEARCH_STATUS_LABELS = {
      queued: '排队中', running: '运行中', completed: '已完成', completed_with_errors: '完成（有错误）',
      failed: '失败', interrupted: '已中断', aborted: '已中止', skipped: '已跳过',
    }
    const DELEGATION_ROLE_LABELS = { searcher: '分诊', extractor: '抽取', reviewer: '复核' }

    function delegationStatusBadge(status) {
      const tone = status === 'completed' ? 'good' : ['running', 'interrupted', 'skipped'].includes(status) ? 'warn' : status ? 'bad' : ''
      return h('span', { className: `badge ${tone}` }, AGENT_SEARCH_STATUS_LABELS[status] ?? status ?? '状态未知')
    }

    function agentSearchStatusBadge(status) {
      const tone = status === 'completed' ? 'good' : ['queued', 'running', 'completed_with_errors', 'interrupted'].includes(status) ? 'warn' : status ? 'bad' : ''
      return h('span', { className: `badge ${tone}` }, AGENT_SEARCH_STATUS_LABELS[status] ?? status ?? '状态未知')
    }

    function agentSearchValue(value) {
      return value == null || value === '' ? '—' : String(value)
    }

    function AgentSearchUsage({ budget, spent }) {
      const usage = spent ?? {}
      const durationSeconds = usage.durationSeconds ?? (usage.durationMs == null ? null : Math.ceil(Number(usage.durationMs) / 1000))
      const items = [
        ['搜索请求（实际 / 上限）', `${agentSearchValue(usage.searchRequests)} / ${agentSearchValue(budget?.maxSearchRequests)}`],
        ['详情抓取（实际 / 上限）', `${agentSearchValue(usage.detailFetches)} / ${agentSearchValue(budget?.maxDetailFetches)}`],
        ['迭代轮数（实际 / 上限）', `${agentSearchValue(usage.iterations)} / ${agentSearchValue(budget?.maxIterations)}`],
        ['估算 Token（实际 / 上限）', `${agentSearchValue(usage.tokensEstimated)} / ${agentSearchValue(budget?.maxTokens)}`],
        ['子 Agent 派发（实际 / 上限）', `${agentSearchValue(usage.childSpawns)} / ${agentSearchValue(budget?.maxChildSpawns)}`],
        ['子 Agent Token（上报 / 上限）', `${agentSearchValue(usage.childTokensReported?.totalTokens)} / ${agentSearchValue(budget?.maxChildTokens)}`],
        ['时长（秒）', `${agentSearchValue(durationSeconds)} / ${agentSearchValue(budget?.maxDurationSeconds)}`],
        ['跟踪预算占比', `${agentSearchValue(budget?.trackingShare)}%`],
      ]
      return h('div', { className: 'agent-budget' }, items.map(([label, value]) => h('div', { key: label }, h('span', null, label), value)))
    }

    function AgentSearchDelegations({ delegations }) {
      const byRole = delegations?.byRole ?? []
      const recent = delegations?.recent ?? []
      if (!byRole.length && !recent.length) return h('p', { className: 'muted small' }, '本次运行没有子 Agent 派发记录。')
      return h('div', null,
        delegations?.reviewFailed ? h('div', { className: 'notice', role: 'status' }, '有页面未完成独立复核，相关结果保持未复核状态，需人工复核。') : null,
        h('div', { className: 'agent-budget' }, byRole.map(entry => h('div', { key: entry.role },
          h('span', null, `${DELEGATION_ROLE_LABELS[entry.role] ?? entry.role}（共 ${entry.total} 次）`),
          `成功 ${entry.completed ?? 0} · 失败 ${entry.failed ?? 0} · 中止 ${entry.aborted ?? 0} · 中断 ${entry.interrupted ?? 0}`,
          h('span', null, `上报 Token：${agentSearchValue(entry.totalTokens)}${entry.missingUsage ? ` · 用量缺失 ${entry.missingUsage} 次` : ''}`),
        ))),
        h('div', { className: 'agent-trace' }, recent.map(row => h('article', { className: 'agent-trace-entry', key: row.delegationId },
          h('div', { className: 'spread' },
            h('strong', null, `${DELEGATION_ROLE_LABELS[row.role] ?? row.role} · ${row.preset}`),
            delegationStatusBadge(row.status),
          ),
          h('dl', null,
            h('dt', null, '子会话'), h('dd', null, row.childSessionId ?? '未创建'),
            h('dt', null, '停止原因'), h('dd', null, agentSearchValue(row.stopReason)),
            h('dt', null, '上报 Token'), h('dd', null, row.usage ? `${row.usage.totalTokens ?? '—'}（输入 ${row.usage.inputTokens ?? '—'} / 输出 ${row.usage.outputTokens ?? '—'}）` : '未上报'),
            row.error ? h('dt', null, '错误') : null, row.error ? h('dd', null, `${row.error.code ?? '错误'}：${row.error.message ?? ''}`) : null,
          ),
        ))),
      )
    }

    function AgentSearchTrace({ trace }) {
      if (!trace?.length) return h('p', { className: 'muted small' }, '暂无 trace。Agent 在 DSH Session 中异步执行，请稍后刷新查看。')
      return h('div', { className: 'agent-trace' }, trace.map((entry, index) => {
        const query = entry.query ?? (Array.isArray(entry.queries) ? entry.queries.join('\n') : entry.queries)
        const fields = [
          ['action', '动作', entry.action], ['query', '查询', query], ['reason', '理由', entry.reason],
          ['resultCount', '结果数', entry.resultCount], ['error', '错误', entry.error],
        ]
        return h('article', { className: 'agent-trace-entry', key: `${entry.action ?? 'trace'}-${index}` },
          h('div', { className: 'spread' }, h('strong', null, `第 ${index + 1} 轮 · ${entry.action ?? 'trace'}`), entry.sourceId ? h('span', { className: 'small muted' }, entry.sourceId) : null),
          h('dl', null, fields.map(([key, label, value]) => h(React.Fragment, { key },
            h('dt', null, label), h('dd', null, agentSearchValue(value)),
          ))),
          entry.url ? h('p', { className: 'small muted', style: { marginTop: '8px', overflowWrap: 'anywhere' } }, `地址：${entry.url}`) : null,
        )
      }))
    }

    function AgentSearchPanel({ initialProjectId = '', onClearProject }) {
      const [config, setConfig] = React.useState(null)
      const [configLoading, setConfigLoading] = React.useState(true)
      const [configError, setConfigError] = React.useState('')
      const [profiles, setProfiles] = React.useState([])
      const [sources, setSources] = React.useState([])
      const [referencesLoading, setReferencesLoading] = React.useState(true)
      const [referencesError, setReferencesError] = React.useState('')
      const [runs, setRuns] = React.useState([])
      const [runsLoading, setRunsLoading] = React.useState(true)
      const [runsError, setRunsError] = React.useState('')
      const [mode, setMode] = React.useState(initialProjectId ? 'project' : 'discovery')
      const [profileIds, setProfileIds] = React.useState([])
      const [sourceIds, setSourceIds] = React.useState([])
      const [projectId, setProjectId] = React.useState(initialProjectId)
      const [actor, setActor] = React.useState('')
      const [submitting, setSubmitting] = React.useState(false)
      const [submitError, setSubmitError] = React.useState('')
      const [queued, setQueued] = React.useState(null)
      const [selectedId, setSelectedId] = React.useState('')
      const [selected, setSelected] = React.useState(null)
      const [statusLoading, setStatusLoading] = React.useState(false)
      const [statusError, setStatusError] = React.useState('')
      const requestKeyRef = React.useRef({ signature: '', key: '' })

      const loadConfig = async () => {
        setConfigLoading(true); setConfigError('')
        try { setConfig(await api('agent-search/config')) } catch (reason) { setConfigError(reason.message) } finally { setConfigLoading(false) }
      }
      const loadRuns = async () => {
        setRunsLoading(true); setRunsError('')
        try { setRuns((await api('agent-search/runs')).items ?? []) } catch (reason) { setRunsError(reason.message) } finally { setRunsLoading(false) }
      }
      const loadReferences = async () => {
        setReferencesLoading(true); setReferencesError('')
        try {
          const [profileData, sourceData] = await Promise.all([api('profiles'), api('sources')])
          setProfiles((profileData.profiles ?? []).filter(profile => profile.enabled === true && profile.status !== 'archived'))
          setSources((sourceData.sources ?? []).filter(source => source.enabled === true && source.accessReview?.status === 'approved_for_conservative_public_poc'))
        } catch (reason) { setReferencesError(reason.message) } finally { setReferencesLoading(false) }
      }
      React.useEffect(() => { void loadConfig(); void loadRuns(); void loadReferences() }, [])

      const toggle = (value, setter) => setter(current => current.includes(value) ? current.filter(item => item !== value) : [...current, value])
      const refreshStatus = async searchId => {
        setStatusLoading(true); setStatusError('')
        try {
          const value = await api(`agent-search/status?searchId=${encodeURIComponent(searchId)}`)
          setSelected(current => current?.searchId === searchId ? { ...current, ...value } : current)
          setRuns(current => current.map(run => run.searchId === searchId ? { ...run, ...value } : run))
        } catch (reason) { setStatusError(reason.message) } finally { setStatusLoading(false) }
      }
      const openRun = async run => {
        setSelectedId(run.searchId)
        setSelected(run)
        setStatusError('')
        await refreshStatus(run.searchId)
      }
      const refreshRuns = async () => {
        await loadRuns()
        if (selectedId) await refreshStatus(selectedId)
      }
      const submit = async event => {
        event?.preventDefault()
        setSubmitting(true); setSubmitError(''); setQueued(null)
        const payload = {
          actor: actor.trim(), mode, profileIds, sourceIds, budget: {},
          ...(mode === 'project' ? { projectId: projectId.trim() } : {}),
        }
        const signature = JSON.stringify(payload)
        if (!requestKeyRef.current.key || requestKeyRef.current.signature !== signature) {
          requestKeyRef.current = { signature, key: `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}` }
        }
        try {
          const value = await api('agent-search/run', { ...payload, requestKey: requestKeyRef.current.key })
          requestKeyRef.current = { signature: '', key: '' }
          setQueued(value)
          setSelectedId(value.searchId)
          setSelected({ ...value, spent: value.spent ?? {} })
          await loadRuns()
        } catch (reason) { setSubmitError(reason.message) } finally { setSubmitting(false) }
      }
      const clearProject = () => {
        setProjectId('')
        if (mode === 'project') setMode('discovery')
        onClearProject?.()
      }
      const canSubmit = !submitting && !referencesLoading && !referencesError && Boolean(actor.trim()) && profiles.length > 0 && sources.length > 0 && sourceIds.length > 0 && (mode !== 'project' || Boolean(projectId.trim()))
      const selectedTrace = selected?.trace ?? runs.find(run => run.searchId === selectedId)?.trace ?? []

      return h('div', { className: 'stack' },
        h('section', { className: 'card' },
          h('h2', null, '手动创建检索任务'),
          h('p', { className: 'muted small' }, 'Agent 在 DSH Session 中异步执行。提交成功只表示已进入队列，不代表检索完成；trace 需刷新查看。所有结果仍需人工复核。'),
          h('div', { className: 'notice' }, 'Token 按文本长度估算，不是供应商账单。聚合站只作线索，必须回溯原始发布页并核对原文后才能确认事实；预算耗尽不等于“无商机”。'),
          configError ? h('div', { className: 'error', role: 'alert' }, `预算配置读取失败：${configError}`) : null,
          h('details', { open: true },
            h('summary', null, '当前生效预算（只读）'),
            configLoading ? h('p', { className: 'small muted' }, '正在读取预算…') : config ? h(React.Fragment, null,
              h('p', { className: 'small muted' }, `配置版本：${config.currentVersionId ?? '未知'}。预算编辑保留在“来源管理”页，本页不重复配置。`),
              h(AgentSearchUsage, { budget: config.budget }),
            ) : h('p', { className: 'small muted' }, '暂无预算配置。'),
            configError ? h('button', { type: 'button', onClick: loadConfig }, '重试读取预算') : null,
          ),
          h('form', { onSubmit: submit },
            h('div', { className: 'agent-form' },
              h('label', null, '检索模式', h('select', { value: mode, disabled: submitting, onChange: event => setMode(event.target.value) },
                h('option', { value: 'discovery' }, '发现新项目'), h('option', { value: 'tracking' }, '跟踪已有项目'), h('option', { value: 'project' }, '单项目补充调查'),
              )),
              h('label', null, '操作人', h('input', { type: 'text', value: actor, disabled: submitting, onChange: event => setActor(event.target.value), placeholder: '填写你的名字' })),
              mode === 'project' ? h('label', { className: 'wide' }, '项目 ID', h('input', { type: 'text', value: projectId, disabled: submitting, onChange: event => setProjectId(event.target.value), placeholder: '填写项目库中的项目 ID' })) : null,
              h('fieldset', { className: 'wide' }, h('legend', null, '业务画像（多选，不选表示全部启用画像）'),
                referencesLoading ? h('p', { className: 'small muted' }, '正在读取画像…') : profiles.length ? h('div', { className: 'dictionary-options' }, profiles.map(profile => h('label', { className: 'check', key: profile.id },
                  h('input', { type: 'checkbox', checked: profileIds.includes(profile.id), disabled: submitting, onChange: () => toggle(profile.id, setProfileIds) }),
                  h('span', null, `${profile.name} · ${profile.id}`),
                ))) : h('p', { className: 'small muted' }, '暂无启用画像，请先在“业务画像”页启用至少一幅。'),
              ),
              h('fieldset', { className: 'wide' }, h('legend', null, '允许检索的来源（多选，至少选择一项）'),
                referencesLoading ? h('p', { className: 'small muted' }, '正在读取来源…') : sources.length ? h('div', { className: 'dictionary-options' }, sources.map(source => h('label', { className: 'check', key: source.id },
                  h('input', { type: 'checkbox', checked: sourceIds.includes(source.id), disabled: submitting, onChange: () => toggle(source.id, setSourceIds) }),
                  h('span', null, `${source.name} · ${source.id}`),
                ))) : h('p', { className: 'small muted' }, '暂无已启用且访问审核通过的来源，请先在“来源管理”页完成登记与审核。'),
              ),
            ),
            referencesError ? h('div', { className: 'error', role: 'alert' }, `画像或来源读取失败：${referencesError}`) : null,
            initialProjectId ? h('p', { className: 'small muted' }, `已从项目详情预填项目 ID：${initialProjectId}`) : null,
            submitError ? h('div', { className: 'error', role: 'alert' }, submitError) : null,
            h('div', { className: 'row', style: { marginTop: '14px' } },
              h('button', { type: 'submit', className: 'primary', disabled: !canSubmit }, submitting ? '正在提交…' : '创建检索任务'),
              projectId ? h('button', { type: 'button', className: 'ghost', disabled: submitting, onClick: clearProject }, '清除项目预填') : null,
              referencesError ? h('button', { type: 'button', disabled: referencesLoading, onClick: loadReferences }, '重试读取画像与来源') : null,
            ),
          ),
          queued ? h('div', { className: 'review', role: 'status' },
            h('div', { className: 'spread' }, h('h3', null, '检索任务已提交'), agentSearchStatusBadge(queued.status)),
            h('p', null, '当前状态为 queued（排队中），不是已完成。Agent 将在 DSH Session 中异步执行。'),
            h('div', { className: 'agent-identifiers' },
              h('span', null, 'searchId：', h('code', null, queued.searchId ?? '未知')),
              h('span', null, 'sessionId：', h('code', null, queued.sessionId ?? '未知')),
              h('span', null, 'runId：', h('code', null, queued.runId ?? '未知')),
            ),
            h('button', { type: 'button', onClick: () => void refreshStatus(queued.searchId) }, '刷新状态与 trace'),
          ) : null,
        ),
        h('section', { className: 'card' },
          h('div', { className: 'spread' }, h('h2', null, '最近检索运行'), h('button', { type: 'button', onClick: refreshRuns, disabled: runsLoading || statusLoading }, runsLoading || statusLoading ? '正在刷新…' : '刷新运行与 trace')),
          h('p', { className: 'muted small' }, '点击运行查看状态、预算与实际消耗，以及每轮 action / query / reason / resultCount / error。页面不会自动轮询 DSH Session。'),
          runsError ? h('div', { className: 'error', role: 'alert' }, runsError) : null,
          runsLoading && !runs.length ? h('p', { className: 'empty', role: 'status' }, '正在读取最近检索运行…') : null,
          !runsLoading && !runsError && !runs.length ? h('p', { className: 'empty' }, '暂无检索运行。创建任务后，运行记录会显示在这里。') : null,
          runs.map(run => h('button', {
            key: run.searchId, type: 'button', className: `agent-run review ${selectedId === run.searchId ? 'active' : ''}`,
            onClick: () => void openRun(run), 'aria-pressed': selectedId === run.searchId,
          },
            h('span', { className: 'spread' }, h('strong', null, run.searchId), agentSearchStatusBadge(run.status)),
            h('span', { className: 'agent-run-meta small muted' }, `runId：${run.runId ?? '未知'} · 创建时间：${projectDate(run.createdAt)}`),
            h('span', { className: 'small muted' }, `实际消耗：搜索 ${agentSearchValue(run.spent?.searchRequests)} · 详情 ${agentSearchValue(run.spent?.detailFetches)} · 迭代 ${agentSearchValue(run.spent?.iterations)} · 估算 Token ${agentSearchValue(run.spent?.tokensEstimated)} · 子 Agent ${agentSearchValue(run.spent?.childSpawns)} 次`),
          )),
        ),
        selected ? h('section', { className: 'card', 'aria-busy': statusLoading },
          h('div', { className: 'spread' }, h('h2', null, '运行详情与 trace'), agentSearchStatusBadge(selected.status)),
          h('div', { className: 'agent-identifiers' },
            h('span', null, 'searchId：', h('code', null, selected.searchId)),
            h('span', null, 'runId：', h('code', null, selected.runId ?? '未知')),
            selected.sessionId ? h('span', null, 'sessionId：', h('code', null, selected.sessionId)) : null,
          ),
          h('h3', null, '预算与实际消耗'),
          h(AgentSearchUsage, { budget: selected.budget, spent: selected.spent }),
          h('p', { className: 'small muted' }, 'Token 为估算值，不是账单；子 Agent 用量由模型上报，同样不是账单。实际执行由 DSH Session 异步推进。'),
          h('h3', null, '子 Agent 派发与复核状态'),
          h(AgentSearchDelegations, { delegations: selected.delegations }),
          h('h3', null, '每轮执行 trace'),
          statusError ? h('div', { className: 'error agent-inline-error', role: 'alert' }, `状态刷新失败：${statusError}`) : null,
          h(AgentSearchTrace, { trace: selectedTrace }),
          h('div', { className: 'row', style: { marginTop: '14px' } }, h('button', { type: 'button', onClick: () => void refreshStatus(selected.searchId), disabled: statusLoading }, statusLoading ? '正在刷新…' : '刷新状态与 trace')),
        ) : null,
      )
    }

    function BatchImportCard({ actor, currentVersionId, onApplied }) {
      const [yamlKind, setYamlKind] = React.useState('sources')
      const [yamlPreview, setYamlPreview] = React.useState(null)
      const [yamlResult, setYamlResult] = React.useState(null)
      const [yamlBusy, setYamlBusy] = React.useState(false)
      const [yamlError, setYamlError] = React.useState('')
      const [excelPreview, setExcelPreview] = React.useState(null)
      const [excelResult, setExcelResult] = React.useState(null)
      const [excelBusy, setExcelBusy] = React.useState(false)
      const [excelError, setExcelError] = React.useState('')
      const yamlRef = React.useRef(null)
      const excelRef = React.useRef(null)
      const readYaml = async () => {
        const file = yamlRef.current?.files?.[0]
        if (!file) throw new Error('请选择 YAML 文件')
        return { file, text: await file.text() }
      }
      const readBase64 = async file => new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
        reader.onerror = () => reject(new Error('读取文件失败'))
        reader.readAsDataURL(file)
      })
      const previewYaml = async () => {
        setYamlBusy(true); setYamlError(''); setYamlResult(null)
        try { const { text } = await readYaml(); setYamlPreview(await api('config-import/preview', { kind: yamlKind, document: text })) } catch (reason) { setYamlError(reason.message) } finally { setYamlBusy(false) }
      }
      const applyYaml = async () => {
        setYamlBusy(true); setYamlError(''); setYamlResult(null)
        try {
          if (!actor.trim()) throw new Error('请在上方填写操作人')
          const { text } = await readYaml()
          const value = await api('config-import/apply', { kind: yamlKind, document: text, actor: actor.trim(), expectedCurrentVersionId: currentVersionId })
          setYamlResult(value); setYamlPreview(null); onApplied?.()
        } catch (reason) { setYamlError(reason.message) } finally { setYamlBusy(false) }
      }
      const previewExcel = async () => {
        setExcelBusy(true); setExcelError(''); setExcelResult(null)
        try {
          const file = excelRef.current?.files?.[0]
          if (!file) throw new Error('请选择 .xlsx 文件')
          setExcelPreview(await api('imports/excel/preview', { fileName: file.name, base64: await readBase64(file) }))
        } catch (reason) { setExcelError(reason.message) } finally { setExcelBusy(false) }
      }
      const confirmExcel = async () => {
        setExcelBusy(true); setExcelError(''); setExcelResult(null)
        try {
          if (!actor.trim()) throw new Error('请在上方填写操作人')
          if (!excelPreview) throw new Error('请先预览 Excel')
          setExcelResult(await api('imports/excel/confirm', { previewId: excelPreview.previewId, actor: actor.trim() }))
        } catch (reason) { setExcelError(reason.message) } finally { setExcelBusy(false) }
      }
      return h('div', { className: 'card batch-import' },
        h('h2', null, '批量导入'),
        h('p', { className: 'small muted' }, 'YAML 导入先生成预览，确认后生成新的配置版本；Excel 只接受标准工作簿，先预览再确认导入为未验证的历史记录。'),
        h('h3', null, 'YAML 配置'),
        h('label', null, '配置类型', h('select', { value: yamlKind, disabled: yamlBusy, onChange: event => { setYamlKind(event.target.value); setYamlPreview(null) } },
          h('option', { value: 'sources' }, '来源'),
          h('option', { value: 'target-profiles' }, '业务画像'),
        )),
        h('label', null, 'YAML 文件', h('input', { type: 'file', accept: '.yaml,.yml', ref: yamlRef, disabled: yamlBusy })),
        yamlError ? h('div', { className: 'error', role: 'alert' }, yamlError) : null,
        yamlPreview ? h('div', { className: 'review' },
          h('strong', null, `预览：${yamlPreview.label}（${yamlPreview.counts.before} → ${yamlPreview.counts.after}）`),
          h('p', { className: 'small muted' }, `新增：${yamlPreview.diff.added.join('、') || '无'}；修改：${yamlPreview.diff.changed.join('、') || '无'}；删除：${yamlPreview.diff.removed.join('、') || '无'}`),
          yamlPreview.hasErrors ? h('div', { className: 'error' }, yamlPreview.issues.filter(issue => issue.severity === 'error').slice(0, 5).map(issue => `${issue.file}${issue.path}: ${issue.message}`).join('；')) : h('p', { className: 'small muted' }, '校验通过，可确认导入。'),
        ) : null,
        yamlResult ? h('div', { className: 'notice' }, `已生成新配置版本：${yamlResult.currentVersionId}（${yamlResult.summary}）`) : null,
        h('div', { className: 'row', style: { marginTop: '10px' } },
          h('button', { type: 'button', disabled: yamlBusy, onClick: previewYaml }, yamlBusy ? '处理中…' : '预览 YAML'),
          h('button', { type: 'button', className: 'primary', disabled: yamlBusy || !yamlPreview || yamlPreview.hasErrors || !actor.trim(), onClick: applyYaml }, '确认导入 YAML'),
        ),
        h('h3', null, 'Excel 工作簿'),
        h('label', null, 'XLSX 文件', h('input', { type: 'file', accept: '.xlsx', ref: excelRef, disabled: excelBusy })),
        excelError ? h('div', { className: 'error', role: 'alert' }, excelError) : null,
        excelPreview ? h('div', { className: 'review' },
          h('strong', null, `预览：项目 ${excelPreview.counts.projects} 条 · 报价 ${excelPreview.counts.bids} 条`),
          h('p', { className: 'small muted' }, `文件哈希：${excelPreview.sha256.slice(0, 16)}…`),
          excelPreview.sampleProjects?.length ? h('p', { className: 'small muted' }, `示例：${excelPreview.sampleProjects.map(row => row.projectDisplayName ?? '—').join('、')}`) : null,
        ) : null,
        excelResult ? h('div', { className: 'notice' }, `已导入为未验证历史记录，runId：${excelResult.runId}`) : null,
        h('div', { className: 'row', style: { marginTop: '10px' } },
          h('button', { type: 'button', disabled: excelBusy, onClick: previewExcel }, excelBusy ? '处理中…' : '预览 Excel'),
          h('button', { type: 'button', className: 'primary', disabled: excelBusy || !excelPreview || !actor.trim(), onClick: confirmExcel }, '确认导入 Excel'),
        ),
      )
    }

    function SnapshotUploadCard({ sources, actor }) {
      const [sourceId, setSourceId] = React.useState('')
      const [url, setUrl] = React.useState('')
      const [fileName, setFileName] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')
      const [result, setResult] = React.useState(null)
      const inputRef = React.useRef(null)
      const eligible = (sources ?? []).filter(source => source.enabled && source.accessReview?.status === 'approved_for_conservative_public_poc')
      const selected = eligible.find(source => source.id === sourceId)
      const submit = async () => {
        setBusy(true); setError(''); setResult(null)
        try {
          if (!actor.trim()) throw new Error('请先在上方填写操作人')
          if (!sourceId) throw new Error('请选择已启用且审核通过的来源')
          if (!url.trim()) throw new Error('请填写原文 URL')
          const file = inputRef.current?.files?.[0]
          if (!file) throw new Error('请选择 HTML 文件')
          if (file.size > (selected?.request?.maxBytes ?? 3000000)) throw new Error('文件超过该来源的大小上限')
          const html = await file.text()
          const value = await api('sources/import-snapshot', { sourceId, url: url.trim(), finalUrl: url.trim(), html, actor: actor.trim() })
          setResult(value)
          setUrl('')
          setFileName('')
          if (inputRef.current) inputRef.current.value = ''
        } catch (reason) { setError(reason.message) } finally { setBusy(false) }
      }
      return h('div', { className: 'card snapshot-upload' },
        h('h2', null, '上传原文快照'),
        h('p', { className: 'small muted' }, '用于手工保存已下载的原始公告页。HTML 只作为不可信证据存储，不会执行；来源必须已启用且访问审核通过，URL 必须在该来源的允许域名内。'),
        eligible.length ? h('label', null, '来源', h('select', { value: sourceId, disabled: busy, onChange: event => setSourceId(event.target.value) },
          h('option', { value: '' }, '请选择来源'),
          eligible.map(source => h('option', { key: source.id, value: source.id }, `${source.name} · ${source.id}`)),
        )) : h('p', { className: 'empty' }, '暂无可上传的来源：请先启用并完成访问审核。'),
        h('label', null, '原文 URL', h('input', { type: 'text', value: url, disabled: busy || !eligible.length, placeholder: 'https://…', onChange: event => setUrl(event.target.value) })),
        h('label', null, 'HTML 文件', h('input', { type: 'file', accept: '.html,.htm,.txt', ref: inputRef, disabled: busy || !eligible.length, onChange: event => setFileName(event.target.files?.[0]?.name ?? '') })),
        fileName ? h('p', { className: 'small muted' }, `已选择：${fileName}`) : null,
        error ? h('div', { className: 'error', role: 'alert' }, error) : null,
        result ? h('div', { className: 'notice' }, h('strong', null, '快照已导入'), h('p', null, `runId：${result.runId}`), h('p', null, `新增：公告 ${result.summary?.noticesNew ?? 0} · 项目 ${result.summary?.projectsNew ?? 0} · 标包 ${result.summary?.lotsNew ?? 0} · 证据 ${result.summary?.evidenceNew ?? 0}`)) : null,
        h('button', { type: 'button', className: 'primary', disabled: busy || !eligible.length || !actor.trim(), onClick: submit }, busy ? '正在导入…' : '导入快照'),
      )
    }

    function SourceManager() {
      const [data, setData] = React.useState(null)
      const [draft, setDraft] = React.useState(null)
      const [actor, setActor] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')
      const [message, setMessage] = React.useState('')
      const load = async () => {
        setError('')
        try { setData(await api('sources')) } catch (reason) { setError(reason.message) }
      }
      React.useEffect(() => { void load() }, [])
      const edit = source => {
        setMessage('')
        setError('')
        setDraft(source ? { ...JSON.parse(JSON.stringify(source)), role: source.role ?? (source.adapter === 'authorized_api_only' ? 'authorized_api' : source.originalPublisher === false ? 'aggregator' : 'original_publisher') } : {
          id: '', name: '', type: 'government_procurement', role: 'original_publisher', adapter: 'static-html',
          baseUrl: '', listUrl: '', allowedHosts: [], enabled: false,
          accessReview: { status: 'pending_review', robots: 'not_checked', reviewedBy: '', note: '' },
          request: { intervalMs: 2000, timeoutMs: 30000, maxBytes: 3000000 },
        })
      }
      const update = (key, value) => setDraft(current => ({ ...current, [key]: value }))
      const updateAccess = (key, value) => setDraft(current => ({ ...current, accessReview: { ...current.accessReview, [key]: value } }))
      const updateRequest = (key, value) => setDraft(current => ({ ...current, request: { ...current.request, [key]: Number(value) } }))
      const perform = async (path, body, success) => {
        setBusy(true); setError(''); setMessage('')
        try {
          await api(path, { ...body, actor, expectedCurrentVersionId: data.currentVersionId })
          setDraft(null)
          setMessage(success)
          await load()
        } catch (reason) { setError(reason.message) } finally { setBusy(false) }
      }
      if (!data && !error) return h('div', { className: 'card' }, '正在读取来源…')
      if (!data) return h('div', { className: 'card' }, h('div', { className: 'error', role: 'alert' }, error), h('button', { type: 'button', onClick: load }, '重试'))
      const retryableCandidates = data.candidates.filter(candidate => candidate.status !== 'converted' || !data.sources.some(source => source.id === candidate.convertedSourceId))
      return h('div', { className: 'stack' },
        h('div', { className: 'card' },
          h('div', { className: 'spread' }, h('h2', null, '采集来源'), h('button', { type: 'button', className: 'primary', onClick: () => edit(null) }, '新增来源')),
          h('p', { className: 'muted small' }, '人工保存后立即生效，系统保留版本并可回滚。启用前必须完成访问审核和 robots 检查；不绕过登录、验证码或付费墙。'),
          h('label', null, '操作人（保存、归档、转换和回滚时必填）', h('input', { type: 'text', value: actor, onChange: event => setActor(event.target.value), placeholder: '填写你的名字' })),
          error ? h('div', { className: 'error', role: 'alert' }, error) : null,
          message ? h('div', { className: 'notice' }, message) : null,
          data.sources.map(source => h('article', { key: source.id, className: 'review' },
            h('div', { className: 'spread' },
              h('div', null, h('h3', null, source.name), h('p', { className: 'small muted' }, `${source.id} · ${source.adapter} · ${source.baseUrl}`)),
              h('span', { className: `badge ${source.enabled ? 'good' : ''}` }, source.enabled ? '已启用' : source.status === 'archived' ? '已归档' : '未启用'),
            ),
            h('p', { className: 'small muted' }, `角色：${source.role ?? (source.originalPublisher ? '原始发布' : '聚合线索')}；访问审核：${source.accessReview?.status ?? '未审核'}；robots：${source.accessReview?.robots ?? '未检查'}`),
            h('div', { className: 'row' },
              h('button', { type: 'button', onClick: () => edit(source) }, '编辑'),
              source.status !== 'archived' ? h('button', { type: 'button', disabled: busy || !actor.trim(), onClick: () => perform('sources/archive', { sourceId: source.id }, '来源已归档，历史原文保留。') }, '归档') : null,
            ),
          )),
        ),
        draft ? h('div', { className: 'card' },
          h('h2', null, draft.id && data.sources.some(source => source.id === draft.id) ? '编辑来源' : '新增来源'),
          h('div', { className: 'grid' },
            h('label', null, '来源 ID', h('input', { type: 'text', value: draft.id, disabled: data.sources.some(source => source.id === draft.id), onChange: event => update('id', event.target.value) })),
            h('label', null, '名称', h('input', { type: 'text', value: draft.name, onChange: event => update('name', event.target.value) })),
            h('label', null, '来源类型', h('input', { type: 'text', value: draft.type ?? '', onChange: event => update('type', event.target.value) })),
            h('label', null, '来源角色', h('select', { value: draft.role ?? 'original_publisher', onChange: event => update('role', event.target.value) }, h('option', { value: 'original_publisher' }, '原始发布网站'), h('option', { value: 'aggregator' }, '聚合网站（仅作线索）'), h('option', { value: 'authorized_api' }, '授权接口'))),
            h('label', null, '解析方式', h('select', { value: draft.adapter ?? 'static-html', onChange: event => update('adapter', event.target.value) }, h('option', { value: 'static-html' }, '通用网页解析 + Agent 兜底'), h('option', { value: 'ccgp' }, '中国政府采购网专用解析'), h('option', { value: 'csg' }, '南方电网专用解析'), h('option', { value: 'authorized_api_only' }, '授权接口（本版不可启用）'))),
            h('label', null, '网站入口', h('input', { type: 'text', value: draft.baseUrl ?? '', onChange: event => update('baseUrl', event.target.value), placeholder: 'https://' })),
            h('label', null, '列表页地址', h('input', { type: 'text', value: draft.listUrl ?? '', onChange: event => update('listUrl', event.target.value) })),
            h('label', null, '允许访问的主机（逗号分隔）', h('input', { type: 'text', value: (draft.allowedHosts ?? []).join(', '), onChange: event => update('allowedHosts', splitTerms(event.target.value)) })),
            h('label', null, '请求间隔（毫秒）', h('input', { type: 'number', min: 1, value: draft.request?.intervalMs ?? 2000, onChange: event => updateRequest('intervalMs', event.target.value) })),
            h('label', null, '超时（毫秒）', h('input', { type: 'number', min: 1, value: draft.request?.timeoutMs ?? 30000, onChange: event => updateRequest('timeoutMs', event.target.value) })),
            h('label', null, '单页最大字节数', h('input', { type: 'number', min: 1, value: draft.request?.maxBytes ?? 3000000, onChange: event => updateRequest('maxBytes', event.target.value) })),
            h('label', null, '访问审核状态', h('select', { value: draft.accessReview?.status ?? 'pending_review', onChange: event => updateAccess('status', event.target.value) }, h('option', { value: 'pending_review' }, '待审核'), h('option', { value: 'approved_for_conservative_public_poc' }, '已人工批准公开访问'))),
            h('label', null, 'robots 检查', h('select', { value: draft.accessReview?.robots ?? 'not_checked', onChange: event => updateAccess('robots', event.target.value) }, h('option', { value: 'not_checked' }, '未检查'), h('option', { value: 'not_found' }, '未找到 robots.txt'), h('option', { value: 'allowed' }, '允许访问'), h('option', { value: 'blocked' }, '禁止访问'), h('option', { value: 'error' }, '检查失败'))),
            h('label', null, '审核人', h('input', { type: 'text', value: draft.accessReview?.reviewedBy ?? '', onChange: event => updateAccess('reviewedBy', event.target.value) })),
            h('label', null, '审核说明', h('input', { type: 'text', value: draft.accessReview?.note ?? '', onChange: event => updateAccess('note', event.target.value) })),
          ),
          h('label', { className: 'check', style: { marginTop: '14px' } }, h('input', { type: 'checkbox', checked: draft.enabled === true, onChange: event => update('enabled', event.target.checked) }), h('span', null, '启用此来源')),
          h('p', { className: 'small muted' }, draft.adapter === 'static-html' ? '通用网页解析与 Agent 兜底将在后续检索阶段接入；本阶段先完成来源登记和访问治理。' : '专用解析器仅适用于对应网站。'),
          h('div', { className: 'row', style: { marginTop: '14px' } },
            h('button', { type: 'button', className: 'ghost', onClick: () => setDraft(null) }, '取消'),
            h('button', { type: 'button', className: 'primary', disabled: busy || !actor.trim() || !draft.id.trim() || !draft.name.trim(), onClick: () => perform('sources/save', { source: draft }, '来源已保存并生效。') }, busy ? '正在保存…' : '保存并生效'),
          ),
        ) : null,
        h('div', { className: 'card' },
          h('h2', null, '配置版本'),
          h('p', { className: 'small muted' }, '回滚会生成一个新版本，不删除历史配置。'),
          data.versions.map(version => h('div', { key: version.versionId, className: 'review' },
            h('div', { className: 'spread' }, h('div', null, h('strong', null, version.summary), h('p', { className: 'small muted' }, `${version.actor} · ${version.createdAt}`)), version.versionId !== data.currentVersionId ? h('button', { type: 'button', disabled: busy || !actor.trim(), onClick: () => perform('sources/rollback', { versionId: version.versionId, requestedBy: actor, rationale: '在来源管理页回滚' }, '已回滚为新版本，历史版本保留。') }, '回滚到此版本') : h('span', { className: 'badge good' }, '当前版本')),
          )),
        ),
        h(AgentBudgetPanel),
        h(SnapshotUploadCard, { sources: data.sources, actor }),
        h(BatchImportCard, { actor, currentVersionId: data.currentVersionId, onApplied: load }),
        h('div', { className: 'card' },
          h('h2', null, '候选来源'),
          h('p', { className: 'small muted' }, 'Agent 发现的网站先进入这里；转换后仍需完成访问审核才能启用。'),
          retryableCandidates.length ? retryableCandidates.map(candidate => h('article', { key: candidate.id, className: 'review' },
            h('h3', null, candidate.name), h('p', { className: 'small muted' }, candidate.url),
            h('button', { type: 'button', disabled: busy || !actor.trim(), onClick: () => perform('sources/convert-candidate', { candidateId: candidate.id }, '已转换为未启用的来源草稿。') }, '转为来源草稿'),
          )) : h('p', { className: 'muted' }, '暂无候选来源。'),
        ),
      )
    }

    const PROFILE_DICTIONARIES = [
      { key: 'modules', label: '模块' },
      { key: 'industries', label: '行业' },
      { key: 'unitTypes', label: '单位性质' },
      { key: 'tags', label: '标签' },
    ]

    function listText(value) {
      return (Array.isArray(value) ? value : value == null ? [] : [value]).join('\n')
    }

    function versionLabel(value) {
      if (value == null) return '未知'
      if (typeof value !== 'object') return String(value)
      return value.targetVersionId ?? value.versionId ?? value.version ?? JSON.stringify(value)
    }

    function ProfileEditor({ profile, dictionaries, actor, busy, onSave, onCancel }) {
      const [draft, setDraft] = React.useState(() => ({
        ...(profile ?? {}),
        id: profile?.id ?? '',
        name: profile?.name ?? '',
        enabled: profile?.enabled === true,
        description: profile?.description ?? '',
        priority: profile?.priority ?? 0,
        moduleIds: [...(profile?.moduleIds ?? [])],
        industries: [...(profile?.industries ?? [])],
        unitTypes: [...(profile?.unitTypes ?? [])],
        tags: [...(profile?.tags ?? [])],
        examples: { positive: [], negative: [], boundary: [], ...(profile?.examples ?? {}) },
      }))
      const [terms, setTerms] = React.useState(() => ({
        positiveTerms: listText(profile?.positiveTerms),
        broadTerms: listText(profile?.broadTerms),
        serviceTerms: listText(profile?.serviceTerms),
        excludeTerms: listText(profile?.excludeTerms),
        regions: listText(profile?.regions),
        stages: listText(profile?.stages),
        positiveExamples: listText(profile?.examples?.positive),
        negativeExamples: listText(profile?.examples?.negative),
        boundaryExamples: listText(profile?.examples?.boundary),
      }))
      const [minimumAmount, setMinimumAmount] = React.useState(profile?.minimumAmountCny == null ? '' : String(profile.minimumAmountCny))
      const [maximumAmount, setMaximumAmount] = React.useState(profile?.maximumAmountCny == null ? '' : String(profile.maximumAmountCny))
      const update = (key, value) => setDraft(current => ({ ...current, [key]: value }))
      const updateTerm = (key, value) => setTerms(current => ({ ...current, [key]: value }))
      const toggleDictionaryValue = (key, id) => setDraft(current => ({
        ...current,
        [key]: current[key].includes(id) ? current[key].filter(value => value !== id) : [...current[key], id],
      }))
      const minimum = minimumAmount.trim() === '' ? null : Number(minimumAmount)
      const maximum = maximumAmount.trim() === '' ? null : Number(maximumAmount)
      const amountInvalid = (minimum !== null && (!Number.isFinite(minimum) || minimum < 0))
        || (maximum !== null && (!Number.isFinite(maximum) || maximum < 0))
        || (minimum !== null && maximum !== null && minimum > maximum)
      const priorityInvalid = draft.priority === '' || draft.priority == null || !Number.isInteger(Number(draft.priority)) || Number(draft.priority) < 0
      const idInvalid = !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(draft.id.trim())
      const save = () => onSave({
        ...draft,
        id: draft.id.trim(),
        name: draft.name.trim(),
        priority: Number(draft.priority),
        positiveTerms: splitTerms(terms.positiveTerms),
        broadTerms: splitTerms(terms.broadTerms),
        serviceTerms: splitTerms(terms.serviceTerms),
        excludeTerms: splitTerms(terms.excludeTerms),
        regions: splitTerms(terms.regions),
        stages: splitTerms(terms.stages),
        minimumAmountCny: minimum,
        maximumAmountCny: maximum,
        examples: {
          ...draft.examples,
          positive: splitTerms(terms.positiveExamples),
          negative: splitTerms(terms.negativeExamples),
          boundary: splitTerms(terms.boundaryExamples),
        },
      })
      const dictionaryField = (key, label) => {
        const entries = dictionaries?.[key === 'moduleIds' ? 'modules' : key] ?? []
        const knownIds = new Set(entries.map(entry => entry.id))
        const missingIds = draft[key].filter(id => !knownIds.has(id))
        return h('fieldset', { key, style: { marginBottom: '14px' } },
          h('legend', null, label),
          h('div', { className: 'dictionary-options' },
            entries.length || missingIds.length ? [
              ...entries.map(entry => h('label', { key: entry.id, className: 'check', title: entry.definition ?? entry.id },
                h('input', { type: 'checkbox', checked: draft[key].includes(entry.id), onChange: () => toggleDictionaryValue(key, entry.id) }),
                h('span', null, entry.name, h('span', { className: 'small muted' }, ` · ${entry.id}`)),
              )),
              ...missingIds.map(id => h('label', { key: `missing-${id}`, className: 'check' },
                h('input', { type: 'checkbox', checked: true, onChange: () => toggleDictionaryValue(key, id) }),
                h('span', null, `${id}`, h('span', { className: 'small muted' }, ' · 已不在字典，请移除或先恢复字典条目')),
              )),
            ] : h('p', { className: 'small muted' }, '字典暂无可选条目，请先在下方维护对应字典。'),
          ),
        )
      }
      return h('div', { className: 'card' },
        h('h2', null, profile?.id ? '编辑业务画像' : '新增业务画像'),
        h('p', { className: 'small muted' }, '模块、行业、单位性质、标签作为 Agent 检索目标；关键词匹配仍需人工复核，命中不等于确认商机。'),
        draft.status === 'archived' ? h('div', { className: 'notice' }, '此画像已归档。可编辑保留字段，但不能直接重新启用；如需恢复，请回滚到归档前的已应用版本。') : null,
        h('div', { className: 'grid' },
          h('label', null, '画像 ID', h('input', { type: 'text', value: draft.id, disabled: Boolean(profile?.id), onChange: event => update('id', event.target.value), placeholder: '例如：knowledge-management' })),
          h('label', null, '画像名称', h('input', { type: 'text', value: draft.name, onChange: event => update('name', event.target.value) })),
          h('label', null, '检索优先级', h('input', { type: 'number', min: 0, step: 1, value: draft.priority, onChange: event => update('priority', event.target.value) })),
          h('label', null, '描述', h('textarea', { value: draft.description, onChange: event => update('description', event.target.value), placeholder: '说明这幅画像适用于哪些业务范围' })),
        ),
        h('label', { className: 'check', style: { margin: '14px 0' } },
          h('input', { type: 'checkbox', checked: draft.enabled === true, disabled: draft.status === 'archived', onChange: event => update('enabled', event.target.checked) }),
          h('span', null, '启用此画像'),
        ),
        h('div', { className: 'grid' },
          h('label', null, '关注词（每行一个，或用逗号分隔）', h('textarea', { value: terms.positiveTerms, onChange: event => updateTerm('positiveTerms', event.target.value) })),
          h('label', null, '宽泛词（每行一个，或用逗号分隔）', h('textarea', { value: terms.broadTerms, onChange: event => updateTerm('broadTerms', event.target.value) })),
          h('label', null, '服务词（每行一个，或用逗号分隔）', h('textarea', { value: terms.serviceTerms, onChange: event => updateTerm('serviceTerms', event.target.value) })),
          h('label', null, '排除词（每行一个，或用逗号分隔）', h('textarea', { value: terms.excludeTerms, onChange: event => updateTerm('excludeTerms', event.target.value) })),
          h('label', null, '地区（省/市，每行一个，或用逗号分隔）', h('textarea', { value: terms.regions, onChange: event => updateTerm('regions', event.target.value) })),
          h('label', null, '公告阶段（每行一个，或用逗号分隔）', h('textarea', { value: terms.stages, onChange: event => updateTerm('stages', event.target.value) })),
          h('label', null, '最低金额（元，空=不限）', h('input', { type: 'number', min: 0, step: '0.01', value: minimumAmount, onChange: event => setMinimumAmount(event.target.value) })),
          h('label', null, '最高金额（元，空=不限）', h('input', { type: 'number', min: 0, step: '0.01', value: maximumAmount, onChange: event => setMaximumAmount(event.target.value) })),
        ),
        amountInvalid ? h('p', { className: 'small', style: { color: 'var(--ti-bad)' } }, '金额必须为非负数，且最低金额不能高于最高金额。') : null,
        priorityInvalid ? h('p', { className: 'small', style: { color: 'var(--ti-bad)' } }, '检索优先级必须为非负整数。') : null,
        idInvalid ? h('p', { className: 'small', style: { color: 'var(--ti-bad)' } }, '画像 ID 必须以字母或数字开头，只能包含字母、数字、连字符和下划线。') : null,
        dictionaryField('moduleIds', '模块（多选，来自模块字典）'),
        dictionaryField('industries', '行业（多选，来自行业字典）'),
        dictionaryField('unitTypes', '单位性质（多选，来自单位性质字典）'),
        dictionaryField('tags', '标签（多选，来自标签字典）'),
        h('div', { className: 'grid' },
          h('label', null, '正例（每行一个，或用逗号分隔）', h('textarea', { value: terms.positiveExamples, onChange: event => updateTerm('positiveExamples', event.target.value) })),
          h('label', null, '负例（每行一个，或用逗号分隔）', h('textarea', { value: terms.negativeExamples, onChange: event => updateTerm('negativeExamples', event.target.value) })),
          h('label', null, '边界示例（每行一个，或用逗号分隔）', h('textarea', { value: terms.boundaryExamples, onChange: event => updateTerm('boundaryExamples', event.target.value) })),
        ),
        h('p', { className: 'small muted' }, '金额留空表示不限；未知金额不会被金额范围排除。保存后生成新版本并立即生效。'),
        h('div', { className: 'row', style: { marginTop: '14px' } },
          h('button', { type: 'button', className: 'ghost', onClick: onCancel }, '取消'),
          h('button', { type: 'button', className: 'primary', disabled: busy || !actor.trim() || !draft.id.trim() || !draft.name.trim() || idInvalid || amountInvalid || priorityInvalid, onClick: save }, busy ? '正在保存…' : '保存并生效'),
        ),
      )
    }

    function ProfileManager() {
      const [data, setData] = React.useState(null)
      const [draft, setDraft] = React.useState(null)
      const [actor, setActor] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')
      const [message, setMessage] = React.useState('')
      const [dictionaryTab, setDictionaryTab] = React.useState('modules')
      const [dictionaryDrafts, setDictionaryDrafts] = React.useState({})
      const [rollbackRationales, setRollbackRationales] = React.useState({})
      const [rematch, setRematch] = React.useState(null)
      const load = async () => {
        setError('')
        try {
          const value = await api('profiles')
          setData(value)
          setDictionaryDrafts({})
        } catch (reason) { setError(reason.message) }
      }
      React.useEffect(() => { void load() }, [])
      const edit = profile => {
        setError('')
        setMessage('')
        setDraft({ profile: profile ? JSON.parse(JSON.stringify(profile)) : null, nonce: Date.now() })
      }
      const perform = async (path, body, success, closeDraft = false) => {
        setBusy(true); setError(''); setMessage('')
        try {
          await api(path, { ...body, expectedCurrentVersionId: data.currentVersionId })
          if (closeDraft) setDraft(null)
          setMessage(success)
          await load()
        } catch (reason) { setError(reason.message) } finally { setBusy(false) }
      }
      const saveProfile = profile => {
        const originalId = draft?.profile?.id
        if (data.profiles.some(item => item.id === profile.id && item.id !== originalId)) {
          setError('画像 ID 已存在，请使用唯一 ID。')
          return
        }
        void perform('profiles/save', { profile, actor, create: !draft?.profile?.id }, '业务画像已保存并立即生效。', true)
      }
      const toggleProfile = profile => void perform('profiles/save', {
        profile: { ...profile, enabled: !profile.enabled }, actor,
      }, profile.enabled ? '业务画像已停用。' : '业务画像已启用。')
      const archiveProfile = profile => void perform('profiles/save', {
        profile: { ...profile, enabled: false, status: 'archived' }, actor,
      }, '业务画像已归档，历史配置和匹配结果保留。')
      const dictionaryEntries = dictionaryDrafts[dictionaryTab] ?? data?.dictionaries?.[dictionaryTab] ?? []
      const dictionaryInvalid = dictionaryEntries.some(entry => !String(entry.id ?? '').trim() || !String(entry.name ?? '').trim())
        || new Set(dictionaryEntries.map(entry => String(entry.id ?? '').trim())).size !== dictionaryEntries.length
      const updateDictionaryEntry = (index, key, value) => {
        const current = dictionaryDrafts[dictionaryTab] ?? data.dictionaries[dictionaryTab] ?? []
        setDictionaryDrafts(existing => ({
          ...existing,
          [dictionaryTab]: current.map((entry, entryIndex) => entryIndex === index ? { ...entry, [key]: value } : entry),
        }))
      }
      const addDictionaryEntry = () => {
        const current = dictionaryDrafts[dictionaryTab] ?? data.dictionaries[dictionaryTab] ?? []
        setDictionaryDrafts(existing => ({ ...existing, [dictionaryTab]: [...current, { id: '', name: '', definition: '' }] }))
      }
      const removeDictionaryEntry = index => {
        const current = dictionaryDrafts[dictionaryTab] ?? data.dictionaries[dictionaryTab] ?? []
        setDictionaryDrafts(existing => ({ ...existing, [dictionaryTab]: current.filter((entry, entryIndex) => entryIndex !== index) }))
      }
      const saveDictionary = () => {
        if (dictionaryInvalid) {
          setError('字典条目的 ID 和名称不能为空，且 ID 不能重复。')
          return
        }
        const entries = dictionaryEntries.map(entry => ({
          ...entry,
          id: String(entry.id ?? '').trim(),
          name: String(entry.name ?? '').trim(),
          definition: String(entry.definition ?? ''),
        }))
        void perform('profiles/dictionaries', { dictionary: dictionaryTab, entries, actor }, '字典已保存并立即生效。')
      }
      const rematchProfiles = async () => {
        setBusy(true); setError(''); setMessage('')
        try {
          const value = await api('profiles/rematch', { actor, expectedCurrentVersionId: data.currentVersionId })
          setRematch(value)
          setMessage('重新匹配已完成；匹配结果仍需人工复核。')
        } catch (reason) { setError(reason.message) } finally { setBusy(false) }
      }
      if (!data && !error) return h('div', { className: 'card' }, '正在读取业务画像…')
      if (!data) return h('div', { className: 'card' }, h('div', { className: 'error', role: 'alert' }, error), h('button', { type: 'button', onClick: load }, '重试'))
      const profiles = data.profiles ?? []
      const appliedVersions = (data.versions ?? []).filter(version => version.status === 'applied')
      return h('div', { className: 'stack' },
        h('div', { className: 'card' },
          h('div', { className: 'spread' }, h('h2', null, '业务画像'), h('button', { type: 'button', className: 'primary', onClick: () => edit(null) }, '新增画像')),
          h('p', { className: 'muted small' }, '模块、行业、单位性质、标签作为 Agent 检索目标；关键词匹配仍需人工复核，命中不等于确认商机。删除画像只会归档，不会物理删除历史配置或匹配结果。'),
          h('p', { className: 'small muted' }, `当前配置版本：${versionLabel(data.version)}`),
          h('label', null, '操作人（保存、启停、归档、字典维护、回滚和重新匹配时必填）', h('input', { type: 'text', value: actor, onChange: event => setActor(event.target.value), placeholder: '填写你的名字' })),
          error ? h('div', { className: 'error', role: 'alert' }, error) : null,
          message ? h('div', { className: 'notice', role: 'status' }, message) : null,
          h('p', { className: 'muted small' }, '模块、行业、单位性质、标签作为 Agent 检索目标；关键词匹配仍需人工复核，命中不等于确认商机。删除画像只会归档，不会物理删除历史配置或匹配结果。'),
          profiles.length ? profiles.map(profile => h('article', { key: profile.id, className: 'review' },
            h('div', { className: 'spread' },
              h('div', null, h('h3', null, profile.name), h('p', { className: 'small muted' }, `${profile.id} · 优先级 ${profile.priority ?? 0} · 关注词 ${(profile.positiveTerms ?? []).length} 个`)),
              h('span', { className: `badge ${profile.enabled ? 'good' : profile.status === 'archived' ? 'warn' : ''}` }, profile.enabled ? '已启用' : profile.status === 'archived' ? '已归档' : '未启用'),
            ),
            profile.legacyModuleCount > 1 ? h('p', { className: 'small muted' }, `此画像保留 ${profile.legacyModuleCount} 个历史模块；页面关键词作为画像级补充，不会覆盖或删除这些模块。`) : null,
            profile.description ? h('p', { className: 'small muted' }, profile.description) : null,
            h('div', { className: 'row' },
              h('button', { type: 'button', onClick: () => edit(profile) }, '编辑'),
              profile.status !== 'archived' ? h('button', { type: 'button', disabled: busy || !actor.trim(), onClick: () => toggleProfile(profile) }, profile.enabled ? '停用' : '启用') : null,
              profile.status !== 'archived' ? h('button', { type: 'button', disabled: busy || !actor.trim(), onClick: () => archiveProfile(profile) }, '删除（归档）') : null,
            ),
          )) : h('p', { className: 'muted' }, '暂无业务画像，请新增第一幅画像。'),
        ),
        draft ? h(ProfileEditor, { key: draft.nonce, profile: draft.profile, dictionaries: data.dictionaries, actor, busy, onSave: saveProfile, onCancel: () => setDraft(null) }) : null,
        h('div', { className: 'card' },
          h('h2', null, '检索字典'),
          h('p', { className: 'small muted' }, '四个字典均可增删改。保存会生成新版本并立即生效；编辑条目时，API 返回的其他既有字段会原样保留。'),
          h('div', { className: 'tabs', role: 'tablist', 'aria-label': '业务画像字典' }, PROFILE_DICTIONARIES.map(item => h('button', {
            key: item.key, type: 'button', role: 'tab', 'aria-selected': dictionaryTab === item.key,
            className: dictionaryTab === item.key ? 'active' : '', onClick: () => setDictionaryTab(item.key),
          }, item.label))),
          dictionaryEntries.length ? dictionaryEntries.map((entry, index) => h('div', { key: index, className: 'dictionary-entry' },
            h('div', { className: 'grid' },
              h('label', null, '条目 ID', h('input', { type: 'text', value: entry.id ?? '', onChange: event => updateDictionaryEntry(index, 'id', event.target.value) })),
              h('label', null, '名称', h('input', { type: 'text', value: entry.name ?? '', onChange: event => updateDictionaryEntry(index, 'name', event.target.value) })),
            ),
            h('label', { style: { marginTop: '10px' } }, '定义/说明', h('textarea', { value: entry.definition ?? '', onChange: event => updateDictionaryEntry(index, 'definition', event.target.value) })),
            h('div', { className: 'row', style: { marginTop: '10px' } }, h('button', { type: 'button', disabled: busy, onClick: () => removeDictionaryEntry(index) }, '删除条目')),
          )) : h('p', { className: 'muted' }, '当前字典为空。'),
          h('div', { className: 'row', style: { marginTop: '14px' } },
            h('button', { type: 'button', disabled: busy, onClick: addDictionaryEntry }, '新增条目'),
            h('button', { type: 'button', className: 'primary', disabled: busy || !actor.trim() || dictionaryInvalid, onClick: saveDictionary }, busy ? '正在保存…' : '保存字典并生效'),
          ),
        ),
        h('div', { className: 'card' },
          h('h2', null, '按当前画像重新匹配'),
          h('p', { className: 'small muted' }, '仅在你点击按钮后运行。重新匹配会创建新运行并保留历史快照，不会自动重算历史结果；关键词命中仍需复核，不代表已确认商机。'),
          h('button', { type: 'button', className: 'primary', disabled: busy || !actor.trim(), onClick: rematchProfiles }, busy ? '正在重新匹配…' : '按当前画像重新匹配'),
          rematch ? h('div', { className: 'review' },
            h('div', { className: 'spread' }, h('strong', null, '最近一次手动重新匹配'), h('span', { className: `badge ${rematch.status === 'completed' ? 'good' : 'warn'}` }, rematch.status)),
            h('p', { className: 'small muted' }, `运行：${rematch.runId} · 画像版本：${versionLabel(rematch.profileVersion)}`),
            h('div', { className: 'metrics' },
              h(Metric, { label: '匹配', value: rematch.matched }),
              h(Metric, { label: '未命中', value: rematch.unmatched }),
              h(Metric, { label: '待复核', value: rematch.reviewCount }),
            ),
          ) : null,
        ),
        h('div', { className: 'card' },
          h('h2', null, '配置版本历史'),
          h('p', { className: 'small muted' }, '仅显示 API 返回的已应用（applied）版本。回滚会生成一个新版本，不删除历史配置；请填写回滚原因。'),
          appliedVersions.length ? appliedVersions.map(version => h('div', { key: version.versionId, className: 'review' },
            h('div', { className: 'spread' },
              h('div', null, h('strong', null, version.summary || version.versionId), h('p', { className: 'small muted' }, `${version.kind} · ${version.status} · ${version.actor} · ${version.createdAt}`)),
              version.versionId === data.currentVersionId ? h('span', { className: 'badge good' }, '当前版本') : null,
            ),
            version.versionId !== data.currentVersionId ? h('div', { className: 'grid', style: { marginTop: '10px' } },
              h('label', null, '回滚原因', h('input', { type: 'text', value: rollbackRationales[version.versionId] ?? '', onChange: event => setRollbackRationales(current => ({ ...current, [version.versionId]: event.target.value })), placeholder: '说明为什么回到这个版本' })),
              h('div', { className: 'row', style: { alignItems: 'flex-end' } }, h('button', { type: 'button', disabled: busy || !actor.trim() || !(rollbackRationales[version.versionId] ?? '').trim(), onClick: () => perform('profiles/rollback', { versionId: version.versionId, requestedBy: actor, rationale: rollbackRationales[version.versionId].trim() }, '已回滚为新版本，历史版本保留。') }, '回滚到此版本')),
            ) : null,
          )) : h('p', { className: 'muted' }, '暂无已应用版本。'),
        ),
      )
    }

    const PROJECT_INITIAL_FILTERS = {
      keyword: '', publishedFrom: '', publishedTo: '', region: '', sourceId: '', stage: '',
      method: '', buyer: '', supplier: '', amountMinCny: '', amountMaxCny: '',
      includeUnknownAmount: false, profileId: '', disposition: '', trackingStatus: '',
      originStatus: '', actor: '', page: 1, pageSize: 20, sortBy: 'latestNoticeAt', sortOrder: 'desc',
    }

    function projectText(value) {
      if (value == null) return ''
      if (typeof value === 'string' || typeof value === 'number') return String(value)
      if (Array.isArray(value)) return value.map(projectText).filter(Boolean).join('、')
      return value.label ?? value.name ?? value.value ?? value.id ?? ''
    }

    function projectOption(value) {
      return { value: String(value?.value ?? value?.id ?? value), label: projectText(value?.label ?? value?.name ?? value) }
    }

    function projectOptions(values) {
      return (Array.isArray(values) ? values : []).map(projectOption).filter(item => item.value && item.label)
    }

    function projectDate(value) {
      if (!value) return '未知'
      const date = new Date(value)
      return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('zh-CN', { hour12: false })
    }

    function projectMoney(value) {
      if (value == null) return null
      if (typeof value === 'object') return projectMoney(value.normalizedCny ?? value.amountCny ?? value.value ?? value.amount)
      const number = Number(value)
      return Number.isFinite(number) ? number : null
    }

    function projectAmount(minimum, maximum) {
      minimum = projectMoney(minimum); maximum = projectMoney(maximum)
      if (minimum == null && maximum == null) return '金额未知'
      const format = value => value == null ? '—' : `¥${value.toLocaleString('zh-CN')}`
      return minimum != null && maximum != null && minimum !== maximum ? `${format(minimum)} – ${format(maximum)}` : format(minimum ?? maximum)
    }

    function projectStageSummary(project) {
      if (typeof project.stageSummary === 'string') return project.stageSummary
      if (project.stageSummary && typeof project.stageSummary === 'object') {
        const summary = project.stageSummary
        return `${project.stageLabel ?? projectText(summary.stageLabel) ?? projectText(project.stageCode) ?? '阶段未知'} · ${summary.terminalCount ?? 0}/${summary.lotCount ?? 0} 个标包已出结果`
      }
      return project.stageLabel ?? projectText(project.stageCode) ?? '阶段未知'
    }

    function projectRequestFilters(filters) {
      const list = value => value ? [value] : []
      return {
        keyword: filters.keyword.trim(), from: filters.publishedFrom, to: filters.publishedTo,
        regions: list(filters.region), sources: list(filters.sourceId), stages: list(filters.stage), methods: list(filters.method),
        buyer: filters.buyer.trim(), supplier: filters.supplier.trim(), profiles: list(filters.profileId),
        dispositions: list(filters.disposition), trackingStatuses: list(filters.trackingStatus), originStatus: filters.originStatus,
        minAmount: filters.amountMinCny === '' ? null : Number(filters.amountMinCny),
        maxAmount: filters.amountMaxCny === '' ? null : Number(filters.amountMaxCny), includeUnknownAmount: filters.includeUnknownAmount,
        page: filters.page, pageSize: filters.pageSize,
        sort: filters.sortBy === 'projectName' ? 'name' : filters.sortBy === 'amountMaxCny' ? 'amount' : 'latest',
        sortOrder: filters.sortOrder,
      }
    }

    function projectBadge(value, labels = {}) {
      return h('span', { className: 'badge', key: String(value) }, labels[value] ?? projectText(value) ?? '未知')
    }

    const PROJECT_STATUS_LABELS = {
      active: '跟踪中', paused: '已暂停', stale_stopped: '超期停止', completed: '已结束', stopped: '已停止',
      original: '已回溯原文', original_found: '已回溯原文', original_confirmed: '已回溯原文', lead_only: '仅线索', mixed: '原文与线索并存',
      pending_review: '待复核', needs_semantic_review: '待语义复核', human_confirmed: '人工确认', human_excluded: '人工排除',
      confirmed_relevant: '已确认相关', not_relevant: '暂不考虑', information_issue: '信息有误',
    }

    function ProjectFilterSelect({ label, value, options, onChange, wide = false, placeholder = '不限' }) {
      return h('label', { className: wide ? 'wide' : '' },
        label,
        h('select', { value, onChange: event => onChange(event.target.value) },
          h('option', { value: '' }, placeholder),
          options.map(option => h('option', { key: option.value, value: option.value }, option.label)),
          value && !options.some(option => option.value === value) ? h('option', { value }, projectText(value)) : null,
        ),
      )
    }

    function ProjectDetail({ projectId, onChanged, onInvestigate }) {
      const [detail, setDetail] = React.useState(null)
      const [loading, setLoading] = React.useState(true)
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')
      const [message, setMessage] = React.useState('')
      const [actor, setActor] = React.useState('')
      const [targetProjectId, setTargetProjectId] = React.useState('')
      const [rationale, setRationale] = React.useState('')
      const requestSequence = React.useRef(0)

      const load = async () => {
        const sequence = ++requestSequence.current
        setLoading(true); setError('')
        try {
          const value = await api(`projects/detail?id=${encodeURIComponent(projectId)}`)
          if (sequence === requestSequence.current) setDetail(value)
        } catch (reason) {
          if (sequence === requestSequence.current) setError(reason.message)
        } finally {
          if (sequence === requestSequence.current) setLoading(false)
        }
      }
      React.useEffect(() => { void load() }, [projectId])

      const perform = async (path, body, confirmation, success) => {
        if (!window.confirm(`${confirmation}\n\n此操作非破坏性：不会删除项目、公告、标包或原文快照，操作人与理由会保留。`)) return
        setBusy(true); setError(''); setMessage(''); setRationale('')
        try {
          await api(path, { ...body, actor: actor.trim(), ...(path === 'projects/tracking' ? {} : { rationale: rationale.trim() }) })
          setMessage(success)
          await Promise.all([load(), onChanged()])
        } catch (reason) { setError(reason.message) } finally { setBusy(false) }
      }

      if (loading && !detail) return h('div', { className: 'card', 'aria-live': 'polite' }, '正在读取项目详情…')
      if (!detail) return h('div', { className: 'card' }, h('div', { className: 'error', role: 'alert' }, error || '无法读取项目详情。'), h('button', { type: 'button', onClick: load }, '重试'))
      const project = detail.project ?? {}
      const candidates = detail.mergeCandidates ?? []
      const section = (title, content) => h('section', { className: 'card', key: title }, h('h2', null, title), content)
      const empty = text => h('p', { className: 'empty' }, text)

      return h('article', { className: 'stack', 'aria-busy': loading },
        h('div', { className: 'card' },
          h('div', { className: 'spread' },
            h('div', null, h('h2', null, project.projectName ?? projectNameFallback(projectId)), h('p', { className: 'small muted' }, [project.projectNumber, project.buyerName, project.regionRaw].filter(Boolean).join(' · ') || project.id)),
            h('div', { className: 'row' },
              h('button', { type: 'button', className: 'ghost', onClick: load, disabled: busy }, '刷新详情'),
              h('button', { type: 'button', onClick: () => onInvestigate?.(project.id ?? projectId) }, 'Agent 补充调查'),
            ),
          ),
          h('div', { className: 'row' },
            h('span', { className: 'badge good' }, projectStageSummary(project)),
            h('span', { className: 'badge' }, PROJECT_STATUS_LABELS[project.trackingStatus] ?? projectText(project.trackingStatus) ?? '跟踪状态未知'),
            h('span', { className: 'badge' }, PROJECT_STATUS_LABELS[project.originStatus] ?? projectText(project.originStatus) ?? '来源状态未知'),
          ),
          h('p', { className: 'small muted', style: { marginTop: '10px' } }, `阶段按各标包的公告记录并取项目汇总；同一项目可包含多个标包与采购轮次。${project.lotCount != null ? ` ${project.lotCount} 个标包；` : ''}${project.noticeCount != null ? ` ${project.noticeCount} 条公告。` : ''}`),
          h('p', { className: 'small muted' }, `最近公告：${projectDate(project.latestNoticeAt)} · 金额：${projectAmount(project.amountMinCny, project.amountMaxCny)}`),
          error ? h('div', { className: 'error', role: 'alert' }, error) : null,
          message ? h('div', { className: 'notice', role: 'status' }, message) : null,
        ),
        section('标包阶段', detail.lots?.length ? h('div', { className: 'table-wrap' }, h('table', null,
          h('thead', null, h('tr', null, ['标包', '标的（原文）', '当前阶段', '预算', '限价', '跟踪状态'].map(label => h('th', { key: label }, label)))),
          h('tbody', null, detail.lots.map(lot => h('tr', { key: lot.id },
            h('td', null, lot.lotName ?? lot.id), h('td', null, lot.subjectRaw ?? '未知'),
            h('td', null, `${lot.stageLabel ?? projectText(lot.currentStage) ?? '未知'}${lot.isTerminal ? ' · 终态' : ''}`),
            h('td', null, projectAmount(lot.budget, null)), h('td', null, projectAmount(lot.ceiling, null)),
            h('td', null, PROJECT_STATUS_LABELS[lot.trackingStatus] ?? projectText(lot.trackingStatus) ?? '未知'),
          ))),
        )) : empty('暂无标包记录。')),
        section('公告时间线', detail.notices?.length ? h('div', { className: 'timeline' }, [...detail.notices].sort((a, b) => String(a.publishedAt ?? '').localeCompare(String(b.publishedAt ?? ''))).map(notice => h('article', { className: 'timeline-item', key: notice.id },
          h('div', { className: 'small muted' }, h('strong', null, projectDate(notice.publishedAt)), h('div', null, notice.stageLabel ?? projectText(notice.stageCode) ?? '阶段未知')),
          h('div', null,
            notice.url ? h('a', { href: notice.url, target: '_blank', rel: 'noreferrer noopener' }, notice.title ?? '查看原文') : h('strong', null, notice.title ?? '未命名公告'),
            h('p', { className: 'small muted' }, [notice.sourceName ?? notice.sourceId, notice.procurementMethodLabel ?? projectText(notice.procurementMethodCode), notice.sourceRole === 'lead_only' ? '仅线索（非原文）' : notice.isOriginal === true ? '原始发布' : notice.sourceRole ?? '来源角色未知'].filter(Boolean).join(' · ')),
          ),
        ))) : empty('暂无公告记录。')),
        section('字段证据', detail.evidence?.length ? detail.evidence.map((evidence, index) => h('article', { className: 'review', key: evidence.id ?? `${evidence.fieldName ?? evidence.field_name}-${index}` },
          h('div', { className: 'spread' }, h('strong', null, evidence.fieldLabel ?? evidence.label ?? evidence.fieldName ?? evidence.field_name ?? '字段'), h('span', { className: 'badge' }, evidence.claimType ?? evidence.claim_type ?? evidence.type ?? '来源事实')),
          h('p', { className: 'small' }, `字段值：${projectText(evidence.value ?? evidence.fieldValue ?? evidence.field_value ?? evidence.extracted?.value ?? evidence.extracted) || '未知'}`),
          evidence.quote ? h('blockquote', null, evidence.quote) : h('p', { className: 'small muted' }, '暂无原文引用。'),
          evidence.noticeTitle ?? evidence.noticeTitleText ?? evidence.title ? h('p', { className: 'small muted' }, `依据：${evidence.noticeTitle ?? evidence.noticeTitleText ?? evidence.title}`) : null,
          evidence.url ? h('a', { className: 'small', href: evidence.url, target: '_blank', rel: 'noreferrer noopener' }, '查看原文') : null,
        )) : empty('暂无字段证据。')),
        section('竞对与报价', detail.bids?.length ? h('div', { className: 'table-wrap' }, h('table', null,
          h('thead', null, h('tr', null, ['竞对/供应商', '报价（元）', '结果', '说明'].map(label => h('th', { key: label }, label)))),
          h('tbody', null, detail.bids.map((bid, index) => h('tr', { key: bid.id ?? index },
            h('td', null, bid.supplierName ?? bid.bidderName ?? projectText(bid.supplier) ?? '未知'),
            h('td', null, projectAmount(bid.amountCny ?? bid.priceCny ?? bid.price ?? bid.amount, null)),
            h('td', null, projectText(bid.result ?? bid.status) ?? '未知'), h('td', null, projectText(bid.note ?? bid.summary)),
          ))),
        )) : empty('暂无竞对报价。')),
        section('画像匹配与理由', detail.matches?.length ? detail.matches.map((match, index) => h('article', { className: 'review', key: match.id ?? index },
          h('div', { className: 'spread' }, h('strong', null, match.profileName ?? projectText(match.profileId) ?? '画像匹配'), h('span', { className: 'badge' }, PROJECT_STATUS_LABELS[match.disposition ?? match.status] ?? projectText(match.disposition ?? match.status) ?? '待复核')),
          match.reason ?? match.reasons ? h('p', { className: 'small' }, projectText(match.reason ?? match.reasons)) : null,
          match.matches?.map((profileMatch, profileIndex) => h('div', { className: 'small', key: profileMatch.profileId ?? profileIndex },
            h('strong', null, profileMatch.profileName ?? profileMatch.profileId ?? '命中画像'),
            profileMatch.reason ? `：${projectText(profileMatch.reason)}` : '',
          )),
          match.score != null ? h('p', { className: 'small muted' }, `匹配分：${match.score}`) : null,
        )) : empty('暂无画像匹配。')),
        section('待复核事项', detail.reviewItems?.length ? detail.reviewItems.map((review, index) => h('article', { className: 'review', key: review.id ?? index },
          h('div', { className: 'spread' }, h('strong', null, review.reason ?? review.title ?? '待人工复核'), h('span', { className: 'badge warn' }, review.status ?? '待处理')),
          h('p', { className: 'small muted' }, [review.entityType, review.entityId, projectText(review.fieldName)].filter(Boolean).join(' · ')),
          review.rationale ? h('p', { className: 'small' }, review.rationale) : null,
        )) : empty('暂无待复核事项。')),
        section('疑似同一项目', candidates.length ? h('div', { className: 'stack' },
          h('p', { className: 'small muted' }, '请核对编号、采购方、名称、金额与公告依据后决定。合并会保留来源记录并可撤销。'),
          candidates.map(candidate => h('article', { className: 'review', key: candidate.id },
            h('div', { className: 'spread' }, h('div', null, h('strong', null, candidate.projectName ?? candidate.id), h('p', { className: 'small muted' }, [candidate.projectNumber, candidate.buyerName].filter(Boolean).join(' · '))), h('span', { className: 'badge warn' }, `置信度 ${candidate.confidence ?? '未知'}`)),
            candidate.reasons ? h('p', { className: 'small' }, projectText(candidate.reasons)) : null,
            h('button', { type: 'button', disabled: busy, onClick: () => { setTargetProjectId(candidate.id); setRationale(''); setMessage('') } }, '合并到此候选'),
          )),
        ) : empty('暂无疑似同一项目。')),
        section('人工操作', h('div', { className: 'stack' },
          h('label', null, '操作人（合并、拆分与跟踪调整必填）', h('input', { type: 'text', value: actor, onChange: event => setActor(event.target.value), placeholder: '填写你的名字' })),
          h('div', { className: 'grid' },
            h('label', null, '合并目标项目', h('select', { value: targetProjectId, disabled: busy, onChange: event => setTargetProjectId(event.target.value) }, h('option', { value: '' }, '请选择候选项目'), candidates.map(candidate => h('option', { key: candidate.id, value: candidate.id }, `${candidate.projectName ?? candidate.id}${candidate.projectNumber ? ` · ${candidate.projectNumber}` : ''}`)))),
            h('label', null, '合并/拆分理由', h('input', { type: 'text', value: rationale, disabled: busy, onChange: event => setRationale(event.target.value), placeholder: '填写核对依据，操作后保留' })),
          ),
          h('div', { className: 'row' },
            h('button', { type: 'button', className: 'primary', disabled: busy || !actor.trim() || !rationale.trim() || !targetProjectId, onClick: () => perform('projects/merge', {
              sourceProjectId: projectId, targetProjectId,
              ...(project.updatedAt ? { expectedUpdatedAt: project.updatedAt } : {}),
            }, `确认将“${project.projectName ?? projectId}”合并到所选候选项目？`, '合并已完成，原有项目、公告与证据均保留。') }, busy ? '正在处理…' : '确认合并'),
            h('button', { type: 'button', disabled: busy || !actor.trim() || !rationale.trim(), onClick: () => perform('projects/split', { projectId }, '确认拆分当前项目？请先保存需要保留的合并理由。', '拆分已完成，原有公告与证据均保留。') }, '拆分项目'),
            h('button', { type: 'button', disabled: busy || !actor.trim(), onClick: () => perform('projects/tracking', { projectId, status: project.trackingStatus === 'paused' ? 'active' : 'paused' }, project.trackingStatus === 'paused' ? '确认恢复跟踪当前项目？' : '确认暂停跟踪当前项目？', project.trackingStatus === 'paused' ? '已恢复跟踪。' : '已暂停跟踪。') }, project.trackingStatus === 'paused' ? '恢复跟踪' : '暂停跟踪'),
          ),
          h('p', { className: 'small muted' }, '合并与拆分均为非破坏性操作：不删除公告、标包或原文快照，并保留操作审计；暂停仅影响后续跟踪，不删除已有数据。'),
        )),
      )
    }

    function projectNameFallback(projectId) {
      return `项目 ${projectId}`
    }

    function ProjectLibrary({ onInvestigate }) {
      const [draft, setDraft] = React.useState(PROJECT_INITIAL_FILTERS)
      const [filters, setFilters] = React.useState(PROJECT_INITIAL_FILTERS)
      const [data, setData] = React.useState(null)
      const [loading, setLoading] = React.useState(true)
      const [error, setError] = React.useState('')
      const [message, setMessage] = React.useState('')
      const [selectedId, setSelectedId] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [exportFormat, setExportFormat] = React.useState('jsonl')
      const [exportOwner, setExportOwner] = React.useState('')
      const requestSequence = React.useRef(0)

      const load = async () => {
        const sequence = ++requestSequence.current
        setLoading(true); setError('')
        try {
          const value = await api(`projects?filters=${encodeURIComponent(JSON.stringify(projectRequestFilters(filters)))}`)
          if (sequence === requestSequence.current) setData(value)
        } catch (reason) {
          if (sequence === requestSequence.current) setError(reason.message)
        } finally {
          if (sequence === requestSequence.current) setLoading(false)
        }
      }
      React.useEffect(() => { void load() }, [filters])

      const update = (key, value) => setDraft(current => ({ ...current, [key]: value }))
      const applyFilters = event => {
        event?.preventDefault()
        setMessage('')
        setFilters({ ...draft, page: 1 })
      }
      const reset = () => { setDraft(PROJECT_INITIAL_FILTERS); setFilters(PROJECT_INITIAL_FILTERS) }
      const goToPage = page => setFilters(current => ({ ...current, page }))
      const exportProjects = async () => {
        setBusy(true); setError(''); setMessage('')
        try {
          const value = await api('projects/export', {
            filters: projectRequestFilters(filters), format: exportFormat, actor: draft.actor?.trim() ?? '',
            ...(exportFormat === 'xlsx' ? { owner: exportOwner.trim() } : {}),
          })
          const bytes = Uint8Array.from(atob(value.content), character => character.charCodeAt(0))
          const url = URL.createObjectURL(new Blob([bytes], { type: value.contentType }))
          const anchor = document.createElement('a')
          anchor.href = url; anchor.download = value.fileName
          document.body?.appendChild(anchor)
          anchor.click(); anchor.remove()
          URL.revokeObjectURL(url)
          setExportOwner('')
          setMessage(`已导出 ${value.fileName}；导出负责人仅用于本次文件，不保存到项目。${value.reviewItems ? ` ${value.reviewItems} 条因字段或字典校验未写入，请先核对相关字段。` : ''}`)
        } catch (reason) { setError(reason.message) } finally { setBusy(false) }
      }

      const facets = data?.facets ?? {}
      const items = data?.items ?? []
      const totalPages = Math.max(1, data?.totalPages ?? 1)
      const filterSelect = (label, key, values) => h(ProjectFilterSelect, { key, label, value: draft[key], options: projectOptions(values), onChange: value => update(key, value) })
      const amountInvalid = draft.amountMinCny !== '' && draft.amountMaxCny !== '' && Number(draft.amountMinCny) > Number(draft.amountMaxCny)
      const timeInvalid = draft.publishedFrom && draft.publishedTo && draft.publishedFrom > draft.publishedTo
      const exportActorInvalid = !String(draft.actor ?? '').trim() || (exportFormat === 'xlsx' && !exportOwner.trim())

      return h('div', { className: 'stack' },
        h('div', { className: 'card' },
          h('div', { className: 'spread' }, h('h2', null, '项目库'), h('span', { className: 'badge' }, data ? `共 ${data.total ?? items.length} 个项目` : '读取中')),
          h('p', { className: 'muted small' }, '一行一个项目，展开查看标包阶段、公告时间线、原文证据、竞对报价与疑似同项目。阶段以各标包公告记录为准，再汇总到项目；历史 Excel 数据不在此列表中。'),
          h('form', { onSubmit: applyFilters },
            h('fieldset', null, h('legend', null, '组合筛选'),
              h('div', { className: 'filter-grid' },
                h('label', { className: 'wide' }, '关键词', h('input', { type: 'text', value: draft.keyword, onChange: event => update('keyword', event.target.value), placeholder: '项目、公告、采购方或供应商' })),
                h('label', null, '公告开始日期', h('input', { type: 'date', value: draft.publishedFrom, onChange: event => update('publishedFrom', event.target.value) })),
                h('label', null, '公告结束日期', h('input', { type: 'date', value: draft.publishedTo, onChange: event => update('publishedTo', event.target.value) })),
                filterSelect('地区', 'region', facets.regions), filterSelect('来源', 'sourceId', facets.sources), filterSelect('项目阶段', 'stage', facets.stages),
                filterSelect('采购方式', 'method', facets.methods),
                filterSelect('采购方', 'buyer', facets.buyers),
                filterSelect('中标人/竞对', 'supplier', facets.suppliers),
                h('label', null, '最低金额（元）', h('input', { type: 'number', min: 0, value: draft.amountMinCny, onChange: event => update('amountMinCny', event.target.value) })),
                h('label', null, '最高金额（元）', h('input', { type: 'number', min: 0, value: draft.amountMaxCny, onChange: event => update('amountMaxCny', event.target.value) })),
                h('label', { className: 'check', style: { alignSelf: 'end' } }, h('input', { type: 'checkbox', checked: draft.includeUnknownAmount, onChange: event => update('includeUnknownAmount', event.target.checked) }), h('span', null, '金额筛选中包含未知金额')),
                filterSelect('命中画像', 'profileId', facets.profiles), filterSelect('匹配状态', 'disposition', facets.dispositions),
                filterSelect('跟踪状态', 'trackingStatus', facets.trackingStatuses), filterSelect('是否已回溯原文', 'originStatus', facets.origins ?? facets.originStatuses ?? [...new Set(items.map(project => project.originStatus).filter(Boolean))]),
                h('label', null, '排序字段', h('select', { value: draft.sortBy, onChange: event => update('sortBy', event.target.value) }, h('option', { value: 'latestNoticeAt' }, '最近公告'), h('option', { value: 'latestUpdatedAt' }, '最近更新'), h('option', { value: 'amountMaxCny' }, '项目金额'), h('option', { value: 'projectName' }, '项目名称'))),
                h('label', null, '排序方向', h('select', { value: draft.sortOrder, onChange: event => update('sortOrder', event.target.value) }, h('option', { value: 'desc' }, '降序'), h('option', { value: 'asc' }, '升序'))),
                h('label', null, '每页条数', h('select', { value: draft.pageSize, onChange: event => update('pageSize', Number(event.target.value)) }, [20, 50, 100].map(size => h('option', { key: size, value: size }, size)))),
                h('label', null, '操作人（导出必填）', h('input', { type: 'text', value: draft.actor ?? '', onChange: event => update('actor', event.target.value), placeholder: '填写你的名字' })),
              ),
              amountInvalid || timeInvalid ? h('p', { className: 'error', role: 'alert' }, amountInvalid ? '最低金额不能高于最高金额。' : '开始日期不能晚于结束日期。') : null,
              h('div', { className: 'row', style: { marginTop: '14px' } }, h('button', { type: 'submit', className: 'primary', disabled: loading || amountInvalid || timeInvalid }, '应用筛选'), h('button', { type: 'button', className: 'ghost', onClick: reset, disabled: loading }, '清空筛选')),
            ),
          ),
          error ? h('div', { className: 'error', role: 'alert' }, error) : null,
          message ? h('div', { className: 'notice', role: 'status' }, message) : null,
          data?.appliedFilters ? h('p', { className: 'small muted' }, `当前筛选已应用，共 ${data.total ?? 0} 条；第 ${data.page ?? filters.page} / ${totalPages} 页。`) : null,
        ),
        selectedId ? h(ProjectDetail, { key: selectedId, projectId: selectedId, onChanged: load, onInvestigate }) : null,
        h('section', { className: 'card', 'aria-busy': loading },
          h('div', { className: 'spread' }, h('h2', null, '项目列表'), h('span', { className: 'small muted' }, loading ? '正在加载…' : `${items.length} 条 / 共 ${data?.total ?? 0} 条`)),
          loading && !data ? h('p', { className: 'empty', role: 'status' }, '正在读取项目…') : null,
          !loading && error && !data ? h('div', null, h('p', { className: 'empty' }, '项目读取失败。'), h('button', { type: 'button', onClick: load }, '重试')) : null,
          !loading && !error && data && !items.length ? h('p', { className: 'empty' }, '没有符合当前筛选条件的项目。可清空筛选后重试；这不代表市场上没有相关项目。') : null,
          items.map(project => h('article', { className: 'project-row', key: project.id, 'data-project-id': project.id },
            h('div', { className: 'project-meta' },
              h('button', { type: 'button', className: 'project-title', onClick: () => { setSelectedId(project.id); setMessage('') } }, project.projectName ?? projectNameFallback(project.id)),
              h('span', null, project.projectNumber ?? '编号未知'),
              h('span', null, project.buyerName ?? '采购方未知'),
              h('span', null, [project.regionRaw ?? '地区未知', `最近公告 ${projectDate(project.latestNoticeAt)}`].join(' · ')),
            ),
            h('div', { className: 'project-meta' },
              h('strong', null, projectStageSummary(project)),
              h('span', null, `采购方式：${projectText(project.procurementMethodLabels) || '未知'}`),
              h('span', null, `金额：${projectAmount(project.amountMinCny, project.amountMaxCny)}`),
              h('span', null, `中标人：${projectText(project.winners ?? project.suppliers) || '未知'}`),
            ),
            h('div', { className: 'project-meta' },
              h('div', { className: 'project-tags' },
                h('span', { className: 'badge' }, `画像：${projectText(project.profileIds) || '未命中'}`),
                h('span', { className: 'badge' }, `匹配：${(Array.isArray(project.dispositions) ? project.dispositions : [project.dispositions]).map(value => PROJECT_STATUS_LABELS[value] ?? projectText(value)).filter(Boolean).join('、') || '未知'}`),
                h('span', { className: 'badge' }, PROJECT_STATUS_LABELS[project.originStatus] ?? projectText(project.originStatus) ?? '来源状态未知'),
                h('span', { className: 'badge' }, PROJECT_STATUS_LABELS[project.trackingStatus] ?? projectText(project.trackingStatus) ?? '跟踪状态未知'),
              ),
              h('span', null, `来源：${projectText(project.sourceIds) || '未知'} · ${project.lotCount ?? 0} 个标包 · ${project.noticeCount ?? 0} 条公告`),
              h('button', { type: 'button', className: 'ghost small', onClick: () => { setSelectedId(project.id); setMessage('') } }, '查看详情'),
            ),
          )),
          data && data.total > filters.pageSize ? h('nav', { className: 'pager', 'aria-label': '项目列表分页', style: { marginTop: '16px' } },
            h('button', { type: 'button', disabled: loading || filters.page <= 1, onClick: () => goToPage(filters.page - 1) }, '上一页'),
            h('span', { className: 'small muted' }, `第 ${filters.page} / ${totalPages} 页`),
            h('button', { type: 'button', disabled: loading || filters.page >= totalPages, onClick: () => goToPage(filters.page + 1) }, '下一页'),
          ) : null,
        ),
        h('div', { className: 'card' },
          h('h2', null, '导出当前筛选结果'),
          h('p', { className: 'small muted' }, '导出全量筛选结果（不限当前页）。JSONL 与 CSV 可直接下载；Excel 需填写仅用于本次导出的负责人，该负责人不会保存到项目或筛选配置。'),
          h('div', { className: 'row', style: { alignItems: 'flex-end' } },
            h('label', null, '导出格式', h('select', { value: exportFormat, onChange: event => setExportFormat(event.target.value) }, h('option', { value: 'jsonl' }, 'JSONL'), h('option', { value: 'csv' }, 'CSV'), h('option', { value: 'xlsx' }, 'Excel (.xlsx)'))),
            exportFormat === 'xlsx' ? h('label', null, 'Excel 临时负责人（不保存）', h('input', { type: 'text', value: exportOwner, onChange: event => setExportOwner(event.target.value), placeholder: '仅用于本次导出' })) : null,
            h('button', { type: 'button', className: 'primary', disabled: busy || exportActorInvalid, onClick: exportProjects }, busy ? '正在导出…' : '导出筛选结果'),
          ),
          exportActorInvalid ? h('p', { className: 'small muted' }, '请填写操作人；选择 Excel 时还需填写临时负责人。') : null,
        ),
      )
    }

    function DeliverablesPanel() {
      const [coverage, setCoverage] = React.useState(null)
      const [deliverables, setDeliverables] = React.useState([])
      const [projects, setProjects] = React.useState([])
      const [detail, setDetail] = React.useState(null)
      const [title, setTitle] = React.useState('')
      const [kind, setKind] = React.useState('brief')
      const [contentMd, setContentMd] = React.useState('')
      const [selectedProjects, setSelectedProjects] = React.useState([])
      const [actor, setActor] = React.useState('')
      const [requireVerifiedHuman, setRequireVerifiedHuman] = React.useState(false)
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')
      const [message, setMessage] = React.useState('')
      const load = async () => {
        setError('')
        try {
          const [list, report, projectData] = await Promise.all([
            api('deliverables'),
            api('coverage'),
            api(`projects?filters=${encodeURIComponent(JSON.stringify({ pageSize: 50 }))}`),
          ])
          setDeliverables(list.items ?? [])
          setCoverage(report)
          setProjects(projectData.items ?? [])
        } catch (reason) { setError(reason.message) }
      }
      React.useEffect(() => { void load() }, [])
      const toggleProject = id => setSelectedProjects(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id])
      const save = async () => {
        setBusy(true); setError(''); setMessage('')
        try {
          const value = await api('deliverables/save', {
            title, kind, contentMd,
            refs: selectedProjects.map(id => `project:${id}`),
            createdBy: actor.trim(),
            requireVerifiedHuman,
          })
          setMessage(`已保存 v${value.version}${value.clientReady ? '，预检通过' : '，仍有阻塞项'}。`)
          setTitle(''); setContentMd(''); setSelectedProjects([])
          await load()
        } catch (reason) { setError(reason.message) } finally { setBusy(false) }
      }
      const open = async item => {
        setError('')
        try { setDetail(await api(`deliverables/detail?id=${encodeURIComponent(item.deliverableId)}`)) } catch (reason) { setError(reason.message) }
      }
      const metric = (label, value) => h('div', { className: 'metric', key: label }, h('span', { className: 'muted small' }, label), h('b', null, String(value)))
      const cov = coverage?.coverage
      return h('div', { className: 'stack' },
        error ? h('div', { className: 'error', role: 'alert' }, error) : null,
        message ? h('div', { className: 'notice', role: 'status' }, message) : null,
        h('section', { className: 'card' },
          h('h2', null, '覆盖与缺口'),
          h('p', { className: 'muted small' }, '这里只报告运行覆盖和证据状态，不是业务准确率。没有独立人工评估集时，准确率保持 not_evaluated；没有账单依据时成本保持 unknown/null。'),
          cov ? h('div', { className: 'metrics' },
            metric('启用来源', `${cov.sources.enabled} / ${cov.sources.configured}`),
            metric('项目', cov.business.projects),
            metric('公告', cov.business.notices),
            metric('已核验证据', `${cov.evidence.verified} / ${cov.evidence.total}`),
            metric('待处理复核', cov.review.open),
            metric('本地真人确认', cov.review.verifiedHuman),
            metric('Agent 检索', cov.agentSearch.runs),
            metric('失败/中断运行', (cov.runs.byStatus.failed ?? 0) + (cov.runs.byStatus.interrupted ?? 0) + (cov.runs.byStatus.completed_with_errors ?? 0)),
          ) : h('p', { className: 'muted' }, '正在读取覆盖…'),
          coverage?.gaps?.length
            ? h('div', { className: 'stack' }, coverage.gaps.map(gap => h('div', { className: 'notice', key: gap.code }, gap.message)))
            : h('p', { className: 'muted small' }, '当前没有已识别的覆盖缺口。'),
        ),
        h('section', { className: 'card' },
          h('h2', null, '新建交付物'),
          h('p', { className: 'muted small' }, '交付物按版本保存正文、引用项目和预检结果；预检会检查引用是否存在、是否有可核验原文、是否有未处理复核。Agent 只能保存草稿，不能发布。'),
          h('label', null, '标题', h('input', { type: 'text', value: title, onChange: event => setTitle(event.target.value), placeholder: '例如：某客户 2026 年 12 月招投标简报' })),
          h('label', null, '类型', h('select', { value: kind, onChange: event => setKind(event.target.value) },
            h('option', { value: 'brief' }, '客户简报'),
            h('option', { value: 'report' }, '分析报告'),
            h('option', { value: 'list' }, '机会清单'),
            h('option', { value: 'memo' }, '内部备忘'),
          )),
          h('label', null, '正文（Markdown）', h('textarea', { value: contentMd, onChange: event => setContentMd(event.target.value), placeholder: '写入正文；引用项目会作为可审计引用单独保存。' })),
          h('fieldset', null, h('legend', null, '引用项目'),
            projects.length
              ? h('div', { className: 'check-list' }, projects.map(project => h('label', { className: 'check', key: project.id },
                h('input', { type: 'checkbox', checked: selectedProjects.includes(project.id), onChange: () => toggleProject(project.id) }),
                project.projectName,
              )))
              : h('p', { className: 'muted small' }, '当前没有可引用的项目。'),
          ),
          h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: requireVerifiedHuman, onChange: event => setRequireVerifiedHuman(event.target.checked) }), '要求本地 TTY verified_human 人工确认'),
          h('label', null, '操作人', h('input', { type: 'text', value: actor, onChange: event => setActor(event.target.value), placeholder: '填写你的名字' })),
          h('button', { type: 'button', className: 'primary', disabled: busy || !title.trim() || !contentMd.trim() || !actor.trim() || selectedProjects.length === 0, onClick: save }, busy ? '正在保存…' : '保存交付物版本'),
        ),
        detail ? h('section', { className: 'card' },
          h('div', { className: 'spread' }, h('h2', null, `${detail.title} · v${detail.selectedVersion}`), h('span', { className: `badge ${detail.clientReady ? 'good' : 'warn'}` }, detail.clientReady ? '预检通过' : '有阻塞项')),
          h('p', { className: 'small muted' }, `引用 ${detail.refs.length} 个对象 · 内容哈希 ${detail.contentHash.slice(0, 12)}…`),
          detail.blockers?.length ? h('div', { className: 'stack' }, detail.blockers.map(item => h('div', { className: 'error', key: `${item.code}:${item.entityId}` }, item.message))) : null,
          detail.warnings?.length ? h('div', { className: 'stack' }, detail.warnings.map(item => h('div', { className: 'notice', key: `${item.code}:${item.entityId}` }, item.message))) : null,
          h('pre', null, detail.contentMd),
        ) : null,
        h('section', { className: 'card' },
          h('h2', null, '已保存交付物'),
          deliverables.length
            ? h('div', { className: 'stack' }, deliverables.map(item => h('button', { key: item.deliverableId, type: 'button', className: 'agent-run', onClick: () => open(item) },
              h('div', { className: 'spread' }, h('strong', null, item.title), h('span', { className: `badge ${item.clientReady ? 'good' : 'warn'}` }, item.clientReady ? '预检通过' : '有阻塞项')),
              h('div', { className: 'agent-run-meta' }, h('span', { className: 'small muted' }, `v${item.latestVersion} · ${item.kind} · ${item.refCount} 个引用 · ${item.createdBy}`)),
            )))
            : h('p', { className: 'muted' }, '还没有保存的交付物。'),
        ),
      )
    }

    function CompanionPage(props) {
      if (props.view === 'summary') return h('span', null, '维护采集来源与版本、业务画像，在项目库组合筛选并跟进，或通过四步向导完成首次试跑')
      const [bootstrap, setBootstrap] = React.useState(null)
      const [loading, setLoading] = React.useState(true)
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')
      const [step, setStep] = React.useState(1)
      const [mode, setMode] = React.useState('example')
      const [description, setDescription] = React.useState('')
      const [keywords, setKeywords] = React.useState('')
      const [excludeTerms, setExcludeTerms] = React.useState('')
      const [actor, setActor] = React.useState('')
      const [sourceIds, setSourceIds] = React.useState([])
      const [proposal, setProposal] = React.useState(null)
      const [result, setResult] = React.useState(null)
      const [tab, setTab] = React.useState('wizard')
      const [agentProjectId, setAgentProjectId] = React.useState('')

      const loadBootstrap = async () => {
        setLoading(true)
        setError('')
        try {
          setBootstrap(await api('bootstrap'))
        } catch (reason) {
          setError(reason.message)
        } finally {
          setLoading(false)
        }
      }

      React.useEffect(() => { void loadBootstrap() }, [])

      const preview = async () => {
        setBusy(true)
        setError('')
        try {
          const value = await api('proposals', { description, keywords: splitTerms(keywords), excludeTerms: splitTerms(excludeTerms), actor })
          setProposal(value)
          setStep(3)
        } catch (reason) {
          setError(reason.message)
        } finally {
          setBusy(false)
        }
      }

      const approve = async () => {
        setBusy(true)
        setError('')
        try {
          await api('proposals/approve', { proposalId: proposal.proposalId, approvedBy: actor, expectedCurrentVersionId: proposal.baseVersionId })
          await loadBootstrap()
          setStep(4)
        } catch (reason) {
          setError(reason.message)
        } finally {
          setBusy(false)
        }
      }

      const run = async () => {
        setBusy(true)
        setError('')
        try {
          const onlineTask = bootstrap.tasks.find(task => task.type === 'online_discovery' && task.enabled)
          const value = await api('run', {
            taskId: mode === 'example' ? bootstrap.exampleTaskId : onlineTask.id,
            online: mode === 'online',
            sourceIds: mode === 'online' ? sourceIds : [],
          })
          setResult(value)
          await loadBootstrap()
        } catch (reason) {
          setError(reason.message)
        } finally {
          setBusy(false)
        }
      }

      const decide = async (reviewItemId, decision, decidedBy, rationale) => {
        setBusy(true)
        setError('')
        try {
          await api('decisions', { reviewItemId, decision, decidedBy, rationale })
          await loadBootstrap()
        } catch (reason) {
          setError(reason.message)
        } finally {
          setBusy(false)
        }
      }

      const switchTab = next => {
        setTab(next)
        if (next === 'wizard') void loadBootstrap()
      }

      const investigateProject = projectId => {
        setAgentProjectId(projectId)
        switchTab('agent-search')
      }

      const workbenchTabs = () => h('nav', { className: 'tabs', 'aria-label': '工作台功能' },
        h('button', { type: 'button', className: tab === 'wizard' ? 'active' : '', onClick: () => switchTab('wizard') }, '首次使用向导'),
        h('button', { type: 'button', className: tab === 'sources' ? 'active' : '', onClick: () => switchTab('sources') }, '来源管理'),
        h('button', { type: 'button', className: tab === 'profiles' ? 'active' : '', onClick: () => switchTab('profiles') }, '业务画像'),
        h('button', { type: 'button', className: tab === 'projects' ? 'active' : '', onClick: () => switchTab('projects') }, '项目库'),
        h('button', { type: 'button', className: tab === 'agent-search' ? 'active' : '', onClick: () => switchTab('agent-search') }, 'Agent检索'),
        h('button', { type: 'button', className: tab === 'deliverables' ? 'active' : '', onClick: () => switchTab('deliverables') }, '交付物与覆盖'),
      )

      if (['sources', 'profiles', 'projects', 'agent-search', 'deliverables'].includes(tab)) return h('section', { className: 'ti-companion' },
        h('header', null, h('h1', null, '招投标情报工作台'), h('p', { className: 'muted' }, tab === 'agent-search' ? '手动创建有界检索任务，查看 DSH Session 异步执行状态、预算消耗与每轮查询 trace。' : tab === 'projects' ? '按阶段、来源与画像组合筛选项目，核对原文证据并进行非破坏性的合并、拆分与跟踪。' : tab === 'profiles' ? '维护多幅业务画像、检索字典与配置版本，并按当前画像手动重新匹配。' : tab === 'deliverables' ? '查看运行覆盖与缺口，把项目引用和正文保存为可版本化、可回链的交付物。' : '管理采集来源、查看配置版本，并把 Agent 发现的网站转为待审核来源。')),
        workbenchTabs(),
        tab === 'agent-search' ? h(AgentSearchPanel, { key: agentProjectId || 'agent-search', initialProjectId: agentProjectId, onClearProject: () => setAgentProjectId('') })
          : tab === 'projects' ? h(ProjectLibrary, { onInvestigate: investigateProject })
            : tab === 'profiles' ? h(ProfileManager)
              : tab === 'deliverables' ? h(DeliverablesPanel) : h(SourceManager),
      )

      if (loading && !bootstrap) return h('section', { className: 'ti-companion', 'aria-live': 'polite' }, h('div', { className: 'card' }, h('h2', null, '正在准备招投标助手…'), h('p', { className: 'muted' }, '正在读取当前配置和最近运行。')))
      if (!bootstrap) return h('section', { className: 'ti-companion' }, h('div', { className: 'error', role: 'alert' }, error || '无法加载伴生页。'), h('button', { type: 'button', onClick: loadBootstrap }, '重试'))

      const onlineTask = bootstrap.tasks.find(task => task.type === 'online_discovery' && task.enabled)
      const enabledSources = bootstrap.sources.filter(source => source.enabled)
      const toggleSource = id => setSourceIds(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id])

      return h(
        'section',
        { className: 'ti-companion' },
        h('header', null,
          h('h1', null, '找到值得你跟进的招标线索'),
          h('p', { className: 'muted' }, '从你选择的公开来源中，按你的业务范围筛选项目，并保留公告原文依据。AI 只做初步判断；是否相关、是否值得跟进，由你确认。'),
        ),
        workbenchTabs(),
        h(Steps, { step }),
        error ? h('div', { className: 'error', role: 'alert' }, error) : null,
        step === 1 ? h('div', { className: 'card' },
          h('h2', null, '第一次建议先用示例试跑'),
          h('p', null, '示例使用已保存的公开公告，不联网，也不会修改历史资料。'),
          h('div', { className: 'choices' },
            h('button', { type: 'button', className: 'choice', onClick: () => { setMode('example'); setStep(2) } }, h('strong', null, '用示例试跑'), h('span', { className: 'muted' }, '无需配置模型，马上完成第一次闭环')),
            h('button', { type: 'button', className: 'choice', disabled: !onlineTask, onClick: () => { setMode('online'); setStep(2) } }, h('strong', null, '小范围在线试跑'), h('span', { className: 'muted' }, onlineTask ? '读取已启用的公开来源，次数和时长受限' : '当前没有已启用的在线任务')),
          ),
        ) : null,
        step === 2 ? h('div', { className: 'card' },
          h('h2', null, '告诉我们你关注什么'),
          h('p', { className: 'muted' }, '只需要一句业务介绍和几个关键词。未填写的限制保持“不限”。'),
          h('div', { className: 'stack' },
            h('label', null, '你们主要做什么业务', h('textarea', { value: description, onChange: event => setDescription(event.target.value), placeholder: '例如：我们主要做管理咨询、组织发展和人力资源数字化' })),
            h('label', null, '关心的采购话题或关键词', h('input', { type: 'text', value: keywords, onChange: event => setKeywords(event.target.value), placeholder: '用逗号分隔，例如：薪酬体系, 绩效体系, 组织发展' })),
            h('label', null, '哪些暂时不考虑（可留空）', h('input', { type: 'text', value: excludeTerms, onChange: event => setExcludeTerms(event.target.value), placeholder: '例如：办公家具, 服务器采购' })),
            mode === 'online' ? h('fieldset', null, h('legend', null, '本次允许读取的来源'), enabledSources.length ? enabledSources.map(source => h('label', { key: source.id, className: 'check' }, h('input', { type: 'checkbox', checked: sourceIds.includes(source.id), onChange: () => toggleSource(source.id) }), h('span', null, source.name))) : h('p', { className: 'muted' }, '当前没有已启用来源。')) : null,
            h('label', null, '配置批准人', h('input', { type: 'text', value: actor, onChange: event => setActor(event.target.value), placeholder: '填写负责批准这次配置的人' })),
          ),
          h('div', { className: 'row', style: { marginTop: '16px' } },
            h('button', { type: 'button', className: 'ghost', onClick: () => setStep(1) }, '返回'),
            h('button', { type: 'button', className: 'primary', disabled: busy || !description.trim() || !splitTerms(keywords).length || !actor.trim() || (mode === 'online' && !sourceIds.length), onClick: preview }, busy ? '正在生成方案…' : '预览方案'),
          ),
        ) : null,
        step === 3 && proposal ? h('div', { className: 'card' },
          h('h2', null, '确认本次方案'),
          h('div', { className: 'notice' }, proposal.summary),
          h('dl', { className: 'grid' },
            h('div', null, h('dt', { className: 'muted small' }, '去哪里找'), h('dd', null, mode === 'example' ? '已保存的 CCGP / 南方电网公开公告示例' : sourceIds.map(id => bootstrap.sources.find(source => source.id === id)?.name).filter(Boolean).join('、'))),
            h('div', null, h('dt', { className: 'muted small' }, '是否联网'), h('dd', null, mode === 'example' ? '否' : '是，仅读取勾选来源')),
            h('div', null, h('dt', { className: 'muted small' }, '配置版本'), h('dd', null, `基于 ${proposal.baseVersionId}`)),
            h('div', null, h('dt', { className: 'muted small' }, '不会做什么'), h('dd', null, '不登录、不绕过验证码、不创建定时任务、不发送外部通知')),
          ),
          h('div', { className: 'row' },
            h('button', { type: 'button', className: 'ghost', onClick: () => setStep(2) }, '返回修改'),
            h('button', { type: 'button', className: 'primary', disabled: busy, onClick: approve }, busy ? '正在应用…' : '批准并生效'),
          ),
        ) : null,
        step === 4 ? h('div', { className: 'stack' },
          h('div', { className: 'card' },
            h('h2', null, '运行结果'),
            result ? h(React.Fragment, null,
              h('div', { className: 'spread' }, h('span', { className: `badge ${result.status === 'completed' ? 'good' : result.status === 'completed_with_errors' ? 'warn' : 'bad'}` }, result.headline), h('span', { className: 'small muted' }, `运行：${result.runId}`)),
              h('div', { className: 'metrics' },
                h(Metric, { label: '成功读取原文', value: result.documentsSucceeded }),
                h(Metric, { label: '读取失败', value: result.documentsFailed }),
                h(Metric, { label: '新增业务记录', value: result.newBusinessRecords }),
                h(Metric, { label: '待处理事项', value: result.reviewCount }),
              ),
              h('p', { className: 'small muted' }, `本次耗时 ${result.metrics?.durationMs ?? '未知'} ms；模型费用未知。失败、无新增和未命中关注范围是不同结果。`),
            ) : h('p', { className: 'muted' }, '配置已生效。点击下面按钮执行一次试跑。'),
            h('div', { className: 'row' },
              h('button', { type: 'button', className: 'primary', disabled: busy || (mode === 'online' && !sourceIds.length), onClick: run }, busy ? '正在运行…' : result ? '再跑一次' : '按这个方案试跑'),
              h('button', { type: 'button', className: 'ghost', onClick: () => { setStep(2); setProposal(null); setResult(null) } }, '调整关注范围'),
            ),
          ),
          h('div', { className: 'card' },
            h('h2', null, '待你判断'),
            bootstrap.reviews.length ? bootstrap.reviews.map(review => h(ReviewCard, { key: review.id, review, onDecide: decide, busy })) : h('p', { className: 'muted' }, '当前没有待处理事项。未命中关注范围不等于市场上没有相关项目。'),
          ),
        ) : null,
      )
    }

    function apply(ctx) {
      const style = document.createElement('style')
      style.textContent = css
      document.head.appendChild(style)
      ctx.effect(() => () => style.remove(), 'tender-companion:styles')
      ctx.effect(() => ctx.slots.inject('plugins.item', () => ctx.slots.register({
        name: 'plugins.item',
        id: 'tender-intelligence-companion',
        order: 45,
        label: () => '招投标助手',
      }, CompanionPage)), 'tender-companion:page')
    }

    return { inject, apply }
  },
})
