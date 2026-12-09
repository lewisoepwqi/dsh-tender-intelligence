# Changelog

## Unreleased（建议 0.3.0）

### 新增

- 子 Agent 角色隔离：`tender-searcher` / `tender-extractor` / `tender-reviewer` 通过 `mode` 守卫和 `ctx.tools.guard` allowlist 只允许 `structured_output`；插件入口的 `skills` 改为可选注入。
- 人工决策通道：页面写 `web_ui` + `agent_capable_channel`；本地 TTY + 确认码写 `cli_command` + `verified_human`；Agent 通道被拒绝。
- Agent 检索 `requestKey` 幂等：相同 key 返回已有运行，完成/失败写回执；页面重试复用同一 key。
- 交付物与覆盖：`deliverables` / `deliverable_versions` / `deliverable_refs`，`client_ready` 预检，`tender_coverage` 工具、CLI、Host API 和页面页签。
- `cordis.registry.patch.yml`：修复 headless/base profile 缺少 `agentPresets` 的安装问题。
- 轻量可执行规格：`spec/v1/domain.schema.json`、`spec/v1/tools.json` 和 `verify:spec`。
- 安全探针：YAML alias bomb、超大导入、preview id 穿越、表格公式注入、快照域外主机/超大响应、人工决策 SQL 参数化。

### 变更

- Schema v6 → v9；新增人工决策通道、检索幂等和交付物三组迁移。
- `npm run check` 增加安全探针、规格检查和真实 `npm pack` 产物校验。
- 公开包剔除 `AGENTS.md`、`CLAUDE.md`、内部状态/审查/调研文档；增加 `docs/INSTALL.md` 与文档索引。

### 验证

- 自动测试 216 项：212 通过、4 个可选 Excel 集成测试跳过；安全探针 6/6；`verify:spec` 通过；打包 88 个文件。
- 隔离 headless profile：未加注册表 overlay 时 4 个 preset 等待 `agentPresets`；加 overlay 后不再 pending，仅因临时 profile 无模型凭证停止。

## 0.1.0

首个通用招投标情报工作台版本。

### 新增

- 来源管理：新增、编辑、启停、归档、访问审核、版本与回滚。
- 业务画像：多画像、模块/行业/单位性质/标签字典、手动重新匹配。
- 项目库：组合筛选、中文全文搜索、公告时间线、证据、竞对与导出。
- 阶段管理：标准阶段、跨阶段去重、乱序补挂、重新招标、合并拆分与跟踪队列。
- Agent 检索：有界迭代、查询改写 trace、原文回溯、逐字段 quote 校验和预算配置。
- DSH Plugins 工作台、认证 Host API、14 个 Tools 和运行时 Skill。
- Schema v5、自动备份迁移、任务租约和中断恢复。
- 通用评估框架与未评估指标口径。

### 安全与合规

- 来源 allowlist、robots、速率/大小/超时限制。
- 不可变快照与字段证据。
- Agent 推断与人工确认分离。
- 聚合站只作线索，新来源必须人工批准。
- 凭据不进入配置、快照、日志或导出。

### 验证

- 自动测试：默认 164 通过、3 个可选 Excel 集成测试跳过；配置可选环境后 167/167 通过。
- 真实 DSH Agent 全链路通过。
- 隔离浏览器验收通过。

### 已知限制

- 独立人工评估集为空，业务准确率未评估。
- 模型长期稳定性和实际成本尚未系统评估。
- 附件/OCR、完整合同履约、完整 OCDS 和生产调度验收仍待扩展。
