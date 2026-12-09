# 运行与维护说明

## 配置和版本

- 当前插件版本：`0.1.0-poc.2`；`package.json` 与 `package-lock.json` 版本必须一致，`npm run check` 会校验。
- 五类配置均需可读取；`loadConfig` 计算确定性 `configHash`，运行记录保存该哈希。
- 配置校验覆盖必填、类型、枚举、数值边界、重复 ID 和跨文件引用；未知字段只告警，仍计入配置哈希。
- 当前业务画像使用 `business-profile-20261120`。修改模块、关键词、行业、标签、来源或规则时提升版本，不覆盖历史匹配的含义。
- `config/business/` 是本地业务数据，默认不提交；`config/examples/` 只用于可移植演示。
- 正式来源、画像和规则由人修改。Agent 只能创建候选或建议。

## 数据布局

默认 `TI_DATA_HOME=~/.local/share/dsh-tender-intelligence`：

- `intelligence.sqlite`：权威规范化记录、证据、运行、复核和输出状态；WAL + 外键。
- `snapshots/<sha256>.html|json`：不可变原文，相同内容只保存一次。
- `exports/<runId>/`：JSONL 与 Markdown 输出。
- `imports/`：可选 canonical Excel JSON。

不要将唯一副本放在插件目录。备份应同时包含 SQLite（使用 SQLite 在线备份或停止写入后复制，含 WAL 一致性处理）、快照和配置。

## Schema 迁移与恢复

- 当前 `SCHEMA_VERSION=3`。空库直接建到最新版本；旧库按 v1→v2→v3 逐步迁移。
- 每次迁移和 `PRAGMA user_version` 推进在同一个事务内；失败回滚，版本号不变。
- 升级前对非空旧库执行 `VACUUM INTO <db>.bak-v<from>-<timestamp>`，备份失败则停止迁移。备份不自动删除。
- 数据库版本高于代码时拒绝打开，避免旧代码写坏新库。
- 任务通过 `task_leases` 防并发；心跳自动续约。被占用时返回 `TASK_LOCKED`，不排队。
- 打开数据库时，没有有效租约但仍为 `running` 的运行会被标为 `interrupted` 并记录原因。恢复方式是确认租约已释放后重新运行任务，依靠幂等写入对齐结果。
- 快照复用前会重新计算 SHA-256；损坏时返回 `SNAPSHOT_CORRUPT`，保留原文件供复核，不自动覆盖。

## 重放与恢复

- 原始快照和 `parser_version` 保留，可用新版本解析器重放到**新数据目录**对照，避免直接破坏正式库。
- `collection_runs` 区分 running/completed/completed_with_errors/failed/interrupted；失败不等于零商机。
- `collection_runs.metrics_json` 记录耗时、来源指标、失败分类、模型/搜索未知成本和输出状态；`collection_run_sources` 记录每来源 fetched/parsed/ingested 计数。
- 来源健康状态写入 `sources.health_status`、`last_success_at` 和 `quality_json`。
- `match_run_results` 保留每次运行匹配，后一次运行不会覆盖前一次的导出依据。
- `export_records` 按 output profile + entity + content hash 判重；不同应用输出互不影响。
- 手工导入先为未验证 `manual_records`，不会直接合并正式 Project。

## 复核与正式导入

重点处理：语义相关性、项目身份、跨源关联、金额冲突、历史 0、非数字金额、非数字标包、缺负责人、枚举失败、多个中标人和原始来源无法验证。

正式 legacy Excel 输出前必须确认：负责人分配、历史 0 的含义、更新键、标包映射和超过 3 个中标人的处理。当前输出画像默认禁用，不能用伪造字段绕过。

## 配置版本与业务向导

- `configure` 是无模型业务向导：询问业务描述、关注关键词和暂不考虑内容，生成配置提案，确认后应用为新版本。
- 配置store布局：`versions/<version-id>/` 保存五类配置和 `proposal.json`，`current` 符号链接指向生效版本，`proposals/` 和 `audit/` 保存索引与不可变审计。
- 提案状态：`pending_approval → applied`；应用必须提供 `expectedCurrentVersionId`，过期提案返回 `CONFIG_REVISION_CONFLICT`。
- 回滚会复制旧版本内容生成新版本，不删除历史。
- CLI：`config current`、`config versions`、`config approve`、`config rollback`。
- 当前 Phase 1 只提供 CLI 参考实现；GUI 阶段通过认证 Host 接口操作同一配置store。

## 人工确认

- `review_decisions` 是追加式记录，包含确认人、依据、时间、撤销关系和 `origin=human`。
- 只能通过 CLI `review-decide` 写入，必须显式提供 `--decided-by` 和 `--rationale`；DSH Agent 工具没有写入口。
- `resolve` / `dismiss` / `reopen` 是兼容的待办操作；`confirm_relevant` / `not_relevant` / `information_issue` 会额外更新 MatchResult 当前状态。
- `confirm_relevant` 写入 `confirmed_relevant`，`not_relevant` 写入 `human_excluded`，`information_issue` 保持 `needs_human_review`。
- `match_run_results` 是每次运行的历史快照，不因人工决策被改写。
- Agent 语义结果始终保持 `agent_inferred`，不得伪装成人工确认。

## 评估

- 评估数据位于 `eval/datasets/`，manifest 记录版本、来源、哈希、split 和标签状态。
- dev/holdout 不得重叠；历史 Excel 是未验证开发材料，不是真值。
- `replay` 使用临时数据库，不碰正式库；`discovery` 只检查搜索提示；`trace` 本阶段不联网。
- 没有人工确认标签的准确率、精确率、召回率输出 `not_evaluated`；成本没有实测依据输出 `unknown/null`。
- 首轮基线见 `docs/evidence/eval-baseline-p1/`，不得把工程成功率当业务准确率。

## 伴生页认证 API

- `GET /api/tender/companion/bootstrap`：配置、来源、任务、最近运行和待办。
- `POST /api/tender/companion/proposals`：创建业务范围提案。
- `POST /api/tender/companion/proposals/approve`：按 expected revision 批准。
- `POST /api/tender/companion/rollback`：回滚为新版本。
- `POST /api/tender/companion/run`：执行示例或显式确认的在线任务。
- `POST /api/tender/companion/decisions`：人工决策写回 MatchResult。
- 所有路由先调用 `ctx.connection.requestRejection`；POST 还要求 JSON 和 `x-dsh-tender-request: 1`。未认证 401、跨源 403。

## 成本与权限

- 先哈希去重，再解析/粗筛；模型只用于开放发现和复杂语义。
- 相同 quote、模型输入和画像版本应复用结果；预算、模型路由和搜索窗口需在模型实测后配置。
- 网络按主机 allowlist、robots、速率、超时和大小限制执行。
- CEB 禁止抓取；SGCC 挑战不绕过；凭据不进配置、快照、日志或导出。
- 永久调度、付费数据、外部通知和商业平台账号接入均需单独人工批准。
