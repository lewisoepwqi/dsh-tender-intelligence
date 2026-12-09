# 运行与维护

## 配置和版本

- 当前插件版本：`0.2.1`；`package.json` 与 `package-lock.json` 版本必须一致，`npm run check` 会校验。
- 五类配置均需可读取；`loadConfig` 计算确定性 `configHash`，运行记录保存该哈希。
- 配置校验覆盖必填、类型、枚举、数值边界、重复 ID 和跨文件引用；未知字段只告警，仍计入配置哈希。
- `config/examples/` 是可移植示例；私有配置应放在 Git 忽略目录，不要提交。
- 正式来源、画像和规则由人修改。Agent 只能创建候选或建议；对话中新增画像走 `tender_propose_profile`，生成待批准提案，批准前不生效。

## 可执行规格与检查

- `npm run check` 依次执行单元/集成测试、安全探针、`verify:spec`、入口语法检查和真实打包校验。
- `spec/v1/domain.schema.json` 是核心实体的机器可读索引；`spec/v1/tools.json` 必须与 `src/plugin/index.mjs` 注册的工具名和 required 参数一致。
- `verify:spec` 同时检查迁移版本连续、配置示例可加载、公开 fixture/eval 文件哈希未被篡改。
- 规格与代码冲突时以代码、SQLite 约束和测试为准，并在同一次改动中修正规格；不能让 `verify:spec` 长期失败。

## 数据布局

默认 `TI_DATA_HOME=~/.local/share/dsh-tender-intelligence`：

- `intelligence.sqlite`：权威规范化记录、证据、运行、复核和输出状态；WAL + 外键。
- `snapshots/<sha256>.html|json`：不可变原文，相同内容只保存一次。
- `exports/<runId>/`：JSONL、CSV、Excel 与 Markdown 输出。
- `config-store/`：配置版本、提案和审计。
- `imports/`：可选 canonical JSON；`imports/uploads/` 保存上传的工作簿，`imports/previews/` 保存 canonical 预览。

不要将唯一副本放在插件目录。备份应同时包含 SQLite（使用 SQLite 在线备份或停止写入后复制，含 WAL 一致性处理）、快照和配置。

## Schema 迁移与恢复

- 当前 `SCHEMA_VERSION=9`。空库直接建到最新版本；旧库按 v1→v2→v3→v4→v5→v6→v7→v8→v9 逐步迁移。
- 每次迁移和 `PRAGMA user_version` 推进在同一个事务内；失败回滚，版本号不变。
- 升级前对非空旧库执行 `VACUUM INTO <db>.bak-v<from>-<timestamp>` 备份，备份失败则停止迁移。备份不自动删除。
- 数据库版本高于代码时拒绝打开，避免旧代码写坏新库。
- 任务通过 `task_leases` 防并发；心跳自动续约。被占用时返回 `TASK_LOCKED`，不排队。
- 打开数据库时，没有有效租约但仍为 `running` 的运行会被标为 `interrupted`。租约过期被新任务接管时，旧 Agent 搜索也会同步为 `interrupted`。
- v4 增加项目阶段、标包阶段、跟踪队列、非破坏性合并关系和 FTS5 trigram 全文索引。
- v5 增加 Agent 检索运行、预算、消耗与 trace；估算 Token 不是供应商账单。
- v6 增加子 Agent 派发记录；只保存提示词与结果的哈希，不保存提示词和正文。运行中的派发在检索中断或租约被接管时标为 `interrupted`。
- v7 为人工决策增加 `channel`、`identity_assurance`、`auth_method`、`session_principal`；旧行保持 `unknown`/`unverified`，不回填。
- v8 为 Agent 检索增加 `request_key`、`request_json`、`receipt_json`、`session_id`；`request_key` 非空时唯一，相同 key 的启动请求返回已有运行。
- v9 增加交付物、交付物版本和引用三表；版本保存正文、内容哈希、`client_ready` 与预检阻塞项。
- 快照复用前会重新计算 SHA-256；损坏时返回 `SNAPSHOT_CORRUPT`，保留原文件供复核，不自动覆盖。

## 重放与恢复

- 原始快照和 `parser_version` 保留，可用新版本解析器重放到新数据目录对照。
- `collection_runs` 区分 running/completed/completed_with_errors/failed/interrupted；失败不等于零结果。
- `collection_runs.metrics_json` 记录耗时、来源指标、失败分类、模型/搜索未知成本和输出状态。
- 来源健康状态写入 `sources.health_status`、`last_success_at` 和 `quality_json`。
- `match_run_results` 保留每次运行匹配，后一次运行不会覆盖前一次的导出依据。
- `export_records` 按 output profile + entity + content hash 判重；不同应用输出互不影响。
- 手工导入先为未验证 `manual_records`，不会直接合并正式 Project。

## 配置版本与页面操作

- `configure` 是无模型向导：描述范围、关注关键词和排除项，生成配置提案，确认后应用为新版本。
- 配置store布局：`versions/<version-id>/` 保存五类配置和 `proposal.json`，`current` 指向生效版本，`proposals/` 和 `audit/` 保存索引和审计。
- 提案状态：`pending_approval → applied`；应用必须提供 `expectedCurrentVersionId`，过期提案返回 `CONFIG_REVISION_CONFLICT`。
- 回滚会复制旧版本内容生成新版本，不删除历史。
- CLI：`config current`、`config versions`、`config approve`、`config rollback`。
- 配置store写操作使用 `.write-lock` 跨进程互斥，锁内复核 expected revision；崩溃留下的锁通过 PID/超时恢复。
- 人工在来源或画像页保存即视为明确批准，生成新版本并原子切换；Agent 提案仍须批准。
- 来源启用门禁：角色明确、访问审核已批准、审核人已填写、robots 检查完成且不是禁止/失败；授权 API 本版不可启用。
- 来源字段采用严格允许列表，凭据和未知字段拒绝保存。

## 页面与 Host API

所有路由先调用 `ctx.connection.requestRejection`；POST 还要求 JSON 和 `x-dsh-tender-request: 1`。未认证 401，跨源 403。

- 首次使用：`GET bootstrap`、`POST proposals`、`proposals/approve`、`rollback`、`run`、`decisions`。
- 来源：`GET sources`；`POST sources/save|sources/archive|sources/convert-candidate|sources/rollback|sources/import-snapshot`。上传导入与 Agent 工具共用校验链，运行任务记为 `human_snapshot_import`。
- 批量导入：`POST config-import/preview|config-import/apply`（YAML 来源/画像，预览差异后生成新版本）；`POST imports/excel/preview|imports/excel/confirm`（标准工作簿，确认后写入未验证历史记录）。Excel 解析复用 `tools/legacy_excel.py`，需要 `TI_PYTHON` 指向带 openpyxl 的解释器。
- 画像：`GET profiles`；`POST profiles/save|profiles/dictionaries|profiles/rollback|profiles/rematch`。
- 项目库：`GET projects?filters=...`、`projects/detail?id=...`；`POST projects/merge|projects/split|projects/tracking|projects/export`。
- Agent 预算：`GET agent-search/config`；`POST agent-search/config/save`。
- Agent 检索：`POST agent-search/run` 创建 DSH Session 并排队；`GET agent-search/runs`、`agent-search/status?searchId=` 查看 trace。状态响应包含按角色汇总的子 Agent 派发、上报用量、缺失用量和 `reviewFailed`；页面据此提示未完成独立复核的运行。

页面 `queued` 只表示任务进入 Session 收件箱，不代表执行完成。

## 项目阶段与身份

- 阶段按标包单调推进，晚到早期公告只补挂；更正/澄清/暂停不推进。
- 流标/废标/终止为终态，重新招标创建新 ProcurementRound；结果撤销回到待定。
- 项目阶段取未终态标包中最早阶段。
- 项目身份优先“标准化采购方 + 完整项目编号”；模糊候选进入人工复核。
- 合并/拆分通过 `merge_into_id` 与 entity_link 实现，不移动或删除原公告、证据和匹配记录。
- 项目库只展示系统采集数据；FTS5 trigram 支持中文子串，少于 3 字回退包含匹配。

## 导出

- JSONL/CSV 直接下载；Excel 需配置模板和临时负责人，不保存负责人。
- 导出限制最多 100 个项目，需收窄筛选。
- 公式开头的外部文本做防注入处理。
- 未通过字段或字典校验的记录进入复核，不静默丢弃；不覆盖源模板。

## 人工确认

- `review_decisions` 是追加式记录，包含确认人、依据、时间、撤销关系、`origin=human`，以及通道和身份保证。
- 通道取值：`web_ui`、`cli_command`、`agent_tool`、`system`、`unknown`；身份保证取值：`verified_human`、`agent_capable_channel`、`unverified`。
- 认证页面写 `web_ui` + `agent_capable_channel`，principal 来自 DSH Connection 的 `admit()`，不从请求体自述；页面签字不等于本地真人证明。
- 只有本地交互式 TTY 的 `review-decide` 在输入随机确认码后写 `cli_command` + `verified_human` + `local_operator`；非 TTY/CI 写 `agent_capable_channel`。
- Agent 工具没有写入口；核心拒绝 `channel=agent_tool` 的人工决定。
- `confirm_relevant` / `not_relevant` / `information_issue` 更新 MatchResult 当前状态和 ReviewItem 状态。
- `match_run_results` 是历史快照，不因人工决策被改写。
- Agent 语义结果始终保持 `agent_inferred`，不得伪装成人工确认。

## Agent 检索

- 检索计划来自启用画像、已批准来源和跟踪队列；跟踪查询优先于新项目发现。
- 页面和 Agent 工具可用 `requestKey` 重试：相同 key 返回已有 `searchId`，不新建 run、不重复扣预算；完成/失败时写回执。表单变化或成功后应重置 key，主动发起新的相同检索。
- 每次查询必须记录改写原因；两轮无增益或预算耗尽停止。
- 子 Agent 预算独立于文本估算：`maxChildSpawns`、`maxConcurrentChildren`、`maxChildTokens`；派发前预留，结算后累计上报用量，缺失记为未知而不是 0。
- 三个子角色由 `tender-searcher` / `tender-extractor` / `tender-reviewer` preset 承载；preset 内挂载 `dsh-tender-intelligence` 的 `mode` 守卫，使用 `ctx.tools.restrict` + `ctx.tools.guard` allowlist，只允许 `structured_output`。子会话不得拥有文件、shell、网络、再派发或 tender 业务工具。
- 截止线和硬停使用 `activation.dispose()`；`exec.signal` 只作协作式取消，不能作为唯一手段。
- 抓取页面先写不可变 RawDocument；只有当前搜索抓取的文档才能提交抽取。
- 每个非空字段必须带逐字 quote，并校验字段值与 quote 一致。
- 聚合站只作线索，不能成为已验证事实；新网站只能进入 SourceCandidate。
- 预算耗尽、访问失败、零结果和零新增分别报告，不得互相冒充。

## 交付物与覆盖

- `deliverables` 是交付物头，`deliverable_versions` 追加正文版本，`deliverable_refs` 保存版本引用的项目/公告/标包/来源/运行。
- 保存交付物执行 `client_ready` 预检：引用存在、引用范围有 `verified_quote`/`quote_verified` 证据、无 open 复核；`requireVerifiedHuman` 时还要求 `identity_assurance=verified_human`。
- 预检通过只代表覆盖和证据门禁通过，不代表业务结论正确；Agent 只能保存草稿，不能发布。
- `coverage`（CLI / `tender_coverage` / 页面）输出运行、来源、业务对象、证据、复核、Agent 派发、字段缺口和失败分类；准确率固定 `not_evaluated`，成本无账单依据时 `unknown/null`。
- 缺口是补证输入，不得用“无结果”掩盖失败或未覆盖。

## 评估

- 评估数据位于 `eval/datasets/`，manifest 记录版本、来源、哈希、split、标签版本和标注状态。
- dev/holdout 不得重叠。
- `replay` 使用临时数据库；`discovery` 只检查搜索提示；`trace` 不联网。
- 没有人工确认标签的准确率、精确率、召回率输出 `not_evaluated`；成本没有实测依据输出 `unknown/null`。
- 不得把工程成功率当业务准确率。

## 成本与权限

- 先哈希去重，再解析/粗筛；模型只用于开放发现和复杂语义。
- 相同 quote、模型输入和画像版本应复用结果。
- 网络按主机 allowlist、robots、速率、超时和大小限制执行。
- 凭据不进配置、快照、日志或导出。
- 永久调度、付费数据、外部通知和商业平台账号接入均需单独人工批准。
