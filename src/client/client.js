window.__ModuleLoader__.load({
  id: 'dsh-tender-intelligence',
  factory: require => {
    const React = require('react')
    const h = React.createElement
    const inject = ['slots']

    const css = `
      .ti-companion{--ti-bg:var(--dsw-alias-bg-base,#f6f8fb);--ti-card:var(--dsw-alias-bg-layer-1,#fff);--ti-elevated:var(--dsw-alias-bg-layer-2,#fff);--ti-input:var(--dsw-alias-bg-layer-1,#fff);--ti-ink:var(--dsw-alias-label-primary,#172033);--ti-muted:var(--dsw-alias-label-secondary,#667085);--ti-faint:var(--dsw-alias-label-tertiary,#98a2b3);--ti-line:var(--dsw-alias-border-l2,#d9e0ea);--ti-line-strong:var(--dsw-alias-border-l3,#cbd5e1);--ti-accent:var(--dsw-alias-state-business-primary,#2457d6);--ti-accent-soft:var(--dsw-alias-state-business-tertiary,#eaf0ff);--ti-on-accent:var(--dsw-alias-label-on-color,#fff);--ti-good:var(--dsw-alias-state-success-primary,#176b45);--ti-good-soft:var(--dsw-alias-state-success-tertiary,#e8f5ee);--ti-warn:var(--dsw-alias-state-warn-label,#8a4b0f);--ti-warn-soft:var(--dsw-alias-state-warn-tertiary,#fff3df);--ti-bad:var(--dsw-alias-state-error-primary,#a12b2b);--ti-bad-soft:color-mix(in srgb,var(--dsw-alias-state-error-primary,#a12b2b) 14%,var(--ti-card,#fff));--ti-hover:var(--dsw-alias-interactive-bg-hover,#f1f5f9);--ti-active:var(--dsw-alias-interactive-bg-active,#e8eefc);--ti-selection:var(--dsw-alias-bg-document-selection,#dbe8ff);--ti-blockquote:var(--dsw-alias-bg-layer-2,#fafbfc);font-family:var(--dsw-font-family,inherit);color:var(--ti-ink);background:var(--ti-bg);max-width:980px;margin:0 auto;padding:24px;line-height:1.55;color-scheme:normal;accent-color:var(--ti-accent)}
      .ti-companion *{box-sizing:border-box}.ti-companion ::selection{background:var(--ti-selection)}.ti-companion h1{font-size:26px;line-height:1.25;margin:0 0 8px;letter-spacing:-.02em}.ti-companion h2{font-size:20px;margin:0 0 12px;letter-spacing:-.01em}.ti-companion h3{font-size:16px;margin:0 0 8px}.ti-companion p{margin:0 0 12px}.ti-companion .muted{color:var(--ti-muted)}.ti-companion .small{font-size:13px}.ti-companion .card{background:var(--ti-card);border:1px solid var(--ti-line);border-radius:14px;padding:20px;margin:0 0 16px;box-shadow:var(--dsw-elevation-soft,0 1px 2px rgba(16,24,40,.04))}.ti-companion .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.ti-companion .stack{display:grid;gap:12px}.ti-companion .row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.ti-companion .spread{display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap}.ti-companion label{display:grid;gap:6px;font-weight:600;font-size:14px}.ti-companion input[type=text],.ti-companion textarea{width:100%;border:1px solid var(--ti-line);border-radius:9px;padding:10px 12px;font:inherit;background:var(--ti-input);color:var(--ti-ink)}.ti-companion textarea{min-height:88px;resize:vertical}.ti-companion input::placeholder,.ti-companion textarea::placeholder{color:var(--ti-faint);opacity:1}.ti-companion input:focus,.ti-companion textarea:focus,.ti-companion button:focus-visible{outline:2px solid color-mix(in srgb,var(--ti-accent) 55%,transparent);outline-offset:2px}.ti-companion button{border:1px solid var(--ti-line);border-radius:9px;padding:9px 14px;font:inherit;font-weight:600;background:var(--ti-card);color:var(--ti-ink);cursor:pointer;transition:background-color .15s ease,border-color .15s ease}.ti-companion button.primary{background:var(--ti-accent);border-color:var(--ti-accent);color:var(--ti-on-accent)}.ti-companion button.ghost{background:transparent}.ti-companion button:disabled{opacity:.55;cursor:not-allowed}.ti-companion .choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.ti-companion .choice{text-align:left;padding:18px;border:1px solid var(--ti-line);border-radius:12px;background:var(--ti-card);cursor:pointer;color:var(--ti-ink)}.ti-companion .choice strong{display:block;font-size:17px;margin-bottom:6px}.ti-companion .steps{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0}.ti-companion .step{padding:6px 10px;border-radius:999px;background:var(--ti-elevated);color:var(--ti-muted);font-size:13px;font-weight:600}.ti-companion .step.active{background:var(--ti-accent-soft);color:var(--ti-accent)}.ti-companion .step.done{background:var(--ti-good-soft);color:var(--ti-good)}.ti-companion .badge{display:inline-flex;align-items:center;border-radius:999px;padding:3px 9px;font-size:12px;font-weight:700;background:var(--ti-elevated);color:var(--ti-muted)}.ti-companion .badge.good{background:var(--ti-good-soft);color:var(--ti-good)}.ti-companion .badge.warn{background:var(--ti-warn-soft);color:var(--ti-warn)}.ti-companion .badge.bad{background:var(--ti-bad-soft);color:var(--ti-bad)}.ti-companion .notice{padding:12px 14px;border-radius:10px;background:var(--ti-accent-soft);color:var(--ti-ink);margin:0 0 14px}.ti-companion .error{padding:12px 14px;border-radius:10px;background:var(--ti-bad-soft);color:var(--ti-bad);margin:0 0 14px}.ti-companion .metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:14px 0}.ti-companion .metric{border:1px solid var(--ti-line);border-radius:10px;padding:12px;background:var(--ti-card)}.ti-companion .metric b{display:block;font-size:22px}.ti-companion .review{border-top:1px solid var(--ti-line);padding-top:14px;margin-top:14px}.ti-companion details{margin:8px 0}.ti-companion summary{cursor:pointer;font-weight:600}.ti-companion blockquote{margin:8px 0;padding:10px 12px;border:1px solid var(--ti-line);border-radius:8px;background:var(--ti-blockquote);white-space:pre-wrap}.ti-companion fieldset{border:1px solid var(--ti-line);border-radius:10px;padding:12px;margin:0}.ti-companion legend{font-weight:600;padding:0 6px}.ti-companion .check{display:flex;gap:8px;align-items:flex-start;font-weight:500}.ti-companion .check input{margin-top:5px}.ti-companion .divider{height:1px;background:var(--ti-line);margin:16px 0}
      @media(hover:hover){.ti-companion button:hover:not(:disabled){background:var(--ti-hover);border-color:var(--ti-line-strong)}.ti-companion button.primary:hover:not(:disabled){background:color-mix(in srgb,var(--ti-accent) 90%,var(--ti-ink));border-color:color-mix(in srgb,var(--ti-accent) 90%,var(--ti-ink))}.ti-companion .choice:hover{border-color:var(--ti-accent);background:var(--ti-accent-soft)}}
      @media(max-width:720px){.ti-companion{padding:16px}.ti-companion .grid,.ti-companion .choices,.ti-companion .metrics{grid-template-columns:1fr}.ti-companion .metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}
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

    function CompanionPage(props) {
      if (props.view === 'summary') return h('span', null, '四步完成首次试跑，查看原文依据并处理待办')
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
