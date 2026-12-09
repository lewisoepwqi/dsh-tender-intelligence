# 设计稿：多子 Agent 编排（搜索 / 抽取 / 复核）

- 状态：draft，待拍板
- 日期：2026-12-09
- 目标版本：`0.2.0`（不并入 `0.1.x`）
- 依据：ADR-0002（确定性优先、不可信数据边界）、ADR-0006 第 7/12 条（检索边界）、`docs/architecture/domain-model.md` 第 9 节

## 1. 结论

1. 编排由**确定性代码**完成，模型不接触原生的 `subagent` 工具，也不能选择 preset。角色、数量、并发、预算和结构化输出全部由插件代码决定。
2. 主 Agent（lead）只保留开放性判断：选查询、写改写原因、处理“聚合站→原始发布页”的回溯、决定停止。
3. 三个子角色各自使用独立 preset，每次派发是一次性子会话；**抓取页的不可信文本只进入抽取子会话，不再进入主会话**。
4. 子会话的模型上报用量回收到 `agent_search_runs`，新增独立预算项；估算 token 与上报 token 分开记录，不混用。
5. `ctx.subagents` 不可用时，工具返回明确错误，skill 回退到现有单 Agent 路径；不得伪装成已由子 Agent 处理。

## 2. 已核实的事实（DSH `0.2.2-rc.5`）

| 事实 | 出处 |
|---|---|
| `minimal` 预设没有 `delegation` 组，当前会话无法派发子 Agent | web profile 默认配置 dump |
| 子 Agent 注册表与 `spawn`/`fork` 后端位于 Host 层；仅模型可见的委派工具挂在预设内 | `dsh-web-app/cordis.patch.yml` 注释、默认配置 |
| 插件可注入 `subagents` 并调用 `ctx.subagents.startActivation`；必须传入**当前在线的父 Agent**（工具的 `exec.agent`） | `dsh-subagent/src/index.ts` |
| `delivery: 'caller'` 时调用方直接等待 `activation.result`，不向父会话注入通知 | `docs/subsystems/subagent.zh.md` |
| 进程内 `spawn` 提供方声明支持 `agentPreset`、`outputSchema`、`agentOptions`、`depthLimit` | `dsh-subagent-spawn-in-process/src/index.ts` |
| 结构化结果经 `structured_output` 工具返回，落在 `SubagentResult.structured`；`stopReason` 非 `completed` 时可能缺失 | `dsh-subagent/src/structured.ts` |
| `subagent/end` 事件**不携带用量**；用量在子会话日志的 `assistant/message` 事件的 `usage` 字段 | `dsh-subagent/src/types.ts`、`docs/subsystems/session.zh.md` |
| `TokenUsage` 字段：`inputTokens`、`outputTokens`、`totalTokens`、`cacheReadTokens`、`cacheWriteTokens`、`reasoningTokens` | `docs/subsystems/llm-streaming.zh.md` |
| 工作流引擎（`dsh-workflow-ptc`）脚本无法为每步指定 preset，也没有跨子 Agent 的 token 预算，且在 web profile 的 Host 层被禁用 | `dsh-workflow-ptc/src/runtime.ts`、`dsh-workflow/README.zh.md` |

因此**不采用**工作流引擎，直接使用 `startActivation`。

## 3. 角色与职责

| 角色 | 运行位置 | 输入 | 输出 | 不允许做 |
|---|---|---|---|---|
| lead | `tender-lead` 预设会话 | 计划、各步骤的紧凑结果 | 查询与原因、停止决定 | 读取页面正文；直接派发子 Agent |
| searcher（分诊） | 子会话 | 候选列表（标题、URL、摘要）、画像关键词 | 建议抓取的候选及理由 | 发起网络请求；改写配置 |
| extractor（抽取） | 子会话 | 单页正文 | 逐字段带 quote 的结构化抽取 | 提交入库；访问其他页面 |
| reviewer（复核） | 子会话 | 单页正文 + 抽取结果 + 画像定义 | 逐标包相关性判断与不确定性 | 写入人工决策；修改抽取结果 |

- searcher 只做“哪些候选值得抓”的排序，抓取仍由确定性代码按预算执行。
- extractor 看不到 `searchId`，因此无法调用任何写入库的 tender 工具。
- reviewer 不接收 extractor 的推理过程，只接收抽取结果，以降低自我确认。
- 所有子会话 `maxDepth: 1`，不能再派发。`maxDepth` 是绝对深度：根会话为 0，直接子级为 1，`0` 会拒绝子级本身。

## 4. 主流程

```text
tender_search_start
  └─ tender_search_source（确定性 HTTP，不变）
       └─ tender_run_query            ← 新增：一次查询的确定性流水线
            ├─ searcher 子会话：候选分诊
            ├─ 按预算抓取前 N 个原始发布页（确定性）
            ├─ extractor 子会话 × N（并发受上限约束）
            ├─ 确定性 quote 校验 + 入库（现有 submitAgentExtraction）
            └─ reviewer 子会话 × N（仅对已入库公告）
  └─ tender_search_finish
```

`tender_run_query` 对每个页面返回一行紧凑结果：`rawDocumentId`、`noticeId`、阶段、抽取状态、复核结论、是否需人工复核。页面正文不返回给 lead。

## 5. P0 probe 结果（隔离 profile，锁定版本）

### 5.1 已验证

| 项 | 结果 |
|---|---|
| 补丁新增预设行 | `insert` 形式被接受；四个预设全部出现在运行时名册；出货预设未改动 |
| `tender-lead` 工具目录 | 无 `bash`、无文件读写；只含宿主全局工具和 `read_image` |
| 子预设工具目录 | 只含宿主全局工具，无 shell、无文件工具 |
| 宿主全局工具可见性 | 宿主层注册的工具对全部预设可见，包括新建预设 |
| 服务可用性 | web profile 的宿主层可直接使用 `subagents`、`agents`、`sessionPersistence`、`agentPresets` |
| 服务访问约束 | 插件未在 `inject` 声明 `subagents` 时访问会抛错；声明后可正常使用 |
| 在线父 Agent | 通过 `sessionController.create` 创建的空闲会话可作为父 Agent 派发；伪造父 Agent 被拒（`UNAUTHORIZED`，要求精确在线实例） |
| `maxDepth` 语义 | 绝对深度：根为 0，直接子级为 1；`0` 会拒绝子级本身，子会话须用 `1` |
| 子会话元数据 | 子会话头部记录 `parentSession`、`agentPreset`、`origin: subagent`、`delegationDepth: 1` |
| 子会话事件 | 无模型时仍产生完整步骤事件，模型失败在 `assistant/attempt` 处结束，`stopReason: error` |
| 认证 | 探针路由复用 Connection 校验；未认证请求返回 401 |

### 5.2 已验证（真实模型）

| 项 | 结果 |
|---|---|
| 结构化输出 | 子会话经 `structured_output` 返回 `{summary, wordCount}`；`stopReason: completed` 时 `structured` 可用 |
| 用量回收 | 子会话每条 `assistant/message` 携带 `usage`（`inputTokens`/`outputTokens`/`totalTokens`，部分含 `cacheReadTokens`）；按子会话 id 汇总可行 |
| 输出上限 | `agentOptions.maxTokens: 16` 时 `outputTokens` 恰为 16，`stopReason: max-tokens`，无结构化结果 |
| 工具派发 | lead 会话可调用工具并在工具内派发子会话，工具返回后 lead 继续下一轮 |
| 取消语义 | `signal` 中止不可靠：30ms 时中止，子会话仍 `completed`；`activation.dispose()` 可确定中止，结果为 `aborted`、无消息、无用量 |
| 用量量级 | 单页抽取子会话约 0.9k–1.1k total tokens（输入约 600，输出约 350–470） |

结论：截止时间和预算硬停必须调用 `activation.dispose()`；`exec.signal` 只作协作式取消，不能作为唯一手段。7.1 的默认值维持不变，`maxChildSpawns` 是主要约束。

### 5.3 运行时补充（P2）

- 宿主层工具对全部预设可见，子会话原本能看到全部 tender 工具；单次子会话输入约 2.0k–2.4k tokens，比仅有 persona 时高约 3–4 倍。这只证明“preset + persona”不足，不能作为可接受状态。
- 2026-12-09 起，三个子预设额外挂载 `dsh-tender-intelligence` 的 `mode` 守卫：`ctx.tools.restrict({ deny })` + `ctx.tools.guard(allowlist)`，只允许 `structured_output`；见 ADR-0009。插件入口的 `inject` 收窄为 `tools`，`skills` 改为可选注入，避免守卫因缺少 `skills` 而不挂载。
- 插件包配置中的 `insert` 行可正常携带预设；`tender-lead` 的 `skill` 工具仅在加入 `tool-skill` 后出现。


探针脚本与证据保存在仓库外的临时目录和 Git 忽略的 `.runtime/evidence/`，不进入公开文档。

## 6. 预设

通过插件包的 `cordis.patch.yml` 新增四条 `@deepseek-ai/dsh-agent-preset` 行，随包分发，不依赖各部署的私有 patch：

| 预设 id | 组成 | 说明 |
|---|---|---|
| `tender-lead` | `dsh-persona`（招投标情报操作员）+ 只读图片的 `dsh-tool-fs` + compaction | 无 shell、无委派工具；页面创建会话改用此预设 |
| `tender-searcher` | `dsh-persona`（候选分诊）+ `dsh-tender-intelligence`（`mode: searcher`） | 仅返回排序结果；守卫只允许 `structured_output` |
| `tender-extractor` | `dsh-persona`（逐字段抽取）+ `dsh-tender-intelligence`（`mode: extractor`） | 仅返回带 quote 的抽取；守卫只允许 `structured_output` |
| `tender-reviewer` | `dsh-persona`（独立复核）+ `dsh-tender-intelligence`（`mode: reviewer`） | 仅返回复核判断；守卫只允许 `structured_output` |

- `mode` 守卫挂载只安装隔离，不打开数据库、不注册业务工具；这是对“宿主工具会进入子会话”的纵深防御。
- `ctx.tools.restrict` 是尽力而为的宿主层限制；`ctx.tools.guard` 的 allowlist 是 fail-closed 的最终执行层。两者都应保留。
- 不修改出货的 `minimal`、`standard` 等预设；不把会话切到 `standard`，避免引入网页抓取、文件写入和调度工具绕过来源白名单。
- 预设属于宿主配置，按治理规则在合入前由人工确认；公开仓库的示例配置只保留通用占位。

## 7. 预算与记账

### 7.1 新增预算项（`rule-pack.yaml` 的 `agentSearch`）

| 键 | 建议默认值 | 硬上限 | 含义 |
|---|---|---|---|
| `maxChildSpawns` | 12 | 40 | 单次检索可派发的子会话总数 |
| `maxConcurrentChildren` | 3 | 6 | 同时运行的子会话数 |
| `maxChildTokens` | 120000 | 600000 | 全部子会话上报 `totalTokens` 之和 |

默认值是起始值，须以 probe 实测用量校准。现有 `maxTokens` 继续只表示按文本长度估算的量，两种口径不合并计算。

### 7.2 记账规则

1. **先预留再派发**：派发前在事务内消耗 `childSpawns`，不足则返回 `AGENT_SEARCH_BUDGET_EXCEEDED`，不启动子会话。
2. **用量后结算**：子会话结束后把上报用量累加到 `childTokensReported`；超出 `maxChildTokens` 后拒绝后续派发，但不把已完成的子会话判为失败。
3. **上报缺失按未知处理**：拿不到用量时记 `null` 并在结果中标注，不得按 0 计，也不得估算。
4. **共用截止时间**：子会话受同一次检索的 `maxDurationSeconds` 约束，派发前检查；到点调用 `activation.dispose()` 硬停，`exec.signal` 仅作协作式取消。
5. **口径标注**：`tokenBasis` 增加 `provider_reported_child_usage_not_billing`；上报用量仍不是账单。

### 7.3 Schema v6

> 本节保留 0.2.0 的设计基线。后续 v7–v9 依次增加人工决策通道、检索 requestKey/回执和交付物三表；当前版本见 `docs/STATUS.md`。

新增表 `agent_search_delegations`：

```text
delegation_id      TEXT PRIMARY KEY
search_id          TEXT NOT NULL REFERENCES agent_search_runs(search_id)
role               TEXT NOT NULL              -- searcher | extractor | reviewer
child_session_id   TEXT
preset             TEXT NOT NULL
status             TEXT NOT NULL              -- running | completed | failed | aborted
stop_reason        TEXT
prompt_sha256      TEXT NOT NULL
result_sha256      TEXT
usage_json         TEXT                       -- 上报用量，缺失为 NULL
error_json         TEXT
started_at         TEXT NOT NULL
finished_at        TEXT
```

- 只记录哈希，不保存子会话提示词和正文；正文已在不可变快照中。
- `spent_json` 追加 `childSpawns`、`childTokensReported`；旧记录按 0 读取，迁移不改写历史运行。
- 迁移沿用现有约定：同一事务内推进 `user_version`，升级前备份，失败回滚。
- `tender_search_status` 返回按角色汇总的派发次数、用量和失败数。

## 8. 降级与失败语义

| 情况 | 行为 |
|---|---|
| 宿主没有 `ctx.subagents` | `tender_run_query` 返回 `SUBAGENTS_UNAVAILABLE` 并带 `fallback: single_agent`；skill 指示改用现有 `tender_fetch_page` + `tender_submit_extraction` |
| 子会话 `stopReason` 非 `completed` 或缺少结构化结果 | 该次派发记为 `failed`，对应页面记为抽取失败；lead 可在预算内重试 |
| reviewer 失败 | 抽取结果保持 `agent_inferred`，`reviewStatus` 为 `not_reviewed`，`requiresHumanReview` 为 true；不得视为已复核 |
| lead 中止或超时 | 进行中的派发经 `exec.signal` 取消并记为 `aborted`，检索以 `interrupted` 结束 |
| 进程重启 | 打开数据库时把没有有效租约的 `running` 派发标为 `interrupted`，与现有运行恢复约定一致 |

派发失败、预算耗尽、零结果、零新增仍分别报告，不互相冒充。

## 9. 失败测试清单（先写测试，后实现）

核心层（不依赖 Cordis，用假的派发端口注入）：

1. 新预算键按默认值解析并被硬上限截断；保存接口接受新键、拒绝未知键。
2. `childSpawns` 用尽时不调用派发端口，抛 `AGENT_SEARCH_BUDGET_EXCEEDED`。
3. 并发数不超过 `maxConcurrentChildren`。
4. 上报用量被累加；用量缺失记 `null` 而不是 0；超过 `maxChildTokens` 后拒绝新派发但保留已完成结果。
5. extractor 的提示词不含 `searchId` 和任何写操作参数；缺少结构化结果时不入库。
6. reviewer 失败时结果为 `not_reviewed` 且 `requiresHumanReview` 为 true。
7. 派发记录只保存哈希，不含提示词和正文。
8. 超过截止时间的检索拒绝派发。
9. v5→v6 迁移：升级前有备份、新表存在、旧运行的 `spent_json` 可读。

插件层：

10. 工具输出是 lossless JSON；`ctx` 无 `subagents` 时返回 `SUBAGENTS_UNAVAILABLE`。
11. 页面创建的会话使用 `tender-lead` 预设。
12. 插件的 `cordis.patch.yml` 含四条预设行，且不修改出货预设。

## 10. 隔离 probe（改 DSH 接口前执行）

在隔离 profile、锁定版本 `0.2.2-rc.5` 上逐项记录结果，更新 `docs/research/dsh-compatibility.md`：

1. 四个自定义预设可加载，`tender-lead` 会话的工具目录只含 tender 工具和预期的基础工具。
2. 从 tender 工具的 `exec.agent` 调用 `startActivation` 成功；传入非在线父 Agent 时被拒绝。
3. 子会话工具目录符合第 5 节预期；`maxDepth: 1` 生效，孙级派发被拒。
4. 用量订阅能拿到子会话每条 `assistant/message` 的 `usage`；拿不到时能识别为缺失。
5. 单个子会话的输出 token 上限是否可配置。
6. 中途取消后子会话释放，无残留进程；重启后 `running` 派发被正确标记。
7. 记录一次真实模型运行的各角色用量，用于校准 7.1 的默认值。

probe 不读取、不输出模型凭据；结果不外推为长期稳定性结论。

## 11. 待拍板

| 编号 | 问题 | 选项与代价 |
|---|---|---|
| D1 | 编排粒度 | **A. 每次查询一个流水线工具（建议）**：编排最确定、lead 步骤最少；代价是中间过程对 lead 不可见。B. 每个角色一个工具，由 lead 逐步调用：更灵活；代价是模型步骤更多、更依赖提示词约束 |
| D2 | lead 预设是否去掉 shell | **A. 去掉（建议）**：从结构上消除用 bash 绕过工具契约的可能；代价是 lead 不能做任何命令行操作。B. 保留：与现状一致，仍靠 skill 约束 |
| D3 | 子会话是否持久化 | **A. 持久化（建议）**：可事后审计子会话行为；代价是占用会话存储。B. 临时会话：不占存储；代价是无法追溯 |
| D4 | 新预算默认值 | 采用 7.1 的起始值并在 probe 后校准；或由你指定初始值 |
| D5 | 预设分发路径 | **A. 写入插件包 patch（建议）**：随版本演进、各部署一致；代价是预设变更随插件发版。B. 各部署私有 patch：更灵活；代价是环境间容易漂移 |
| D6 | 版本与 ADR | 目标版本 `0.2.0`，新增 ADR-0007 记录本决策并更新领域模型第 9 节；或并入 `0.1.x` |

## 12. 分段交付

| 阶段 | 内容 | 门控 |
|---|---|---|
| P0 | 第 10 节 probe，记录结果 | probe 全部通过；不通过项回到本设计修订 |
| P1 | Schema v6、预算、核心编排器及测试 1–9 | 测试先失败后通过 |
| P2 | `tender_run_query` 工具、四个预设、skill 更新及测试 10–12 | `npm run check` 通过 |
| P3 | 检索页展示按角色的派发与用量；更新领域模型、ADR、维护和验证文档 | 文档与实现一致 |
| P4 | 真实模型全链路验证与用量校准 | 结果如实记录，不作为业务准确率结论 |

每阶段结束先汇报再进入下一阶段。

## 13. 实施进度

| 阶段 | 状态 | 结果 |
|---|---|---|
| P0 probe | 完成 | 隔离 profile 验证预设、派发、结构化输出、用量回收、输出上限与取消语义；证据保存于 Git 忽略目录 |
| P1 核心编排器 | 完成 | Schema v6、三项子预算、派发记录与恢复；`tests/orchestration.test.mjs` 11 项通过，全量 175 通过 |
| P2 工具与预设 | 完成 | `tender_run_query`、四个预设随插件包分发、页面会话改用 `tender-lead`；隔离运行时确认工具目录与预设；插件层 4 项测试通过，全量 184 通过 |
| P3 页面与文档 | 完成 | 状态接口按角色汇总派发、用量与 `reviewFailed`；页面显示子 Agent 预算、派发明细和未复核提示；README、维护和领域模型已同步 |
| P4 真实模型全链路 | 完成 | 页面任务经 `tender_run_query` 完成一次真实检索：10 次派发（分诊 1 / 抽取 5 / 复核 4）全部完成，2 条公告、29 条证据、5 条复核；一次页面因值不在 quote 中被确定性拒绝。版本升至 `0.2.0`，新增 ADR-0007 |
