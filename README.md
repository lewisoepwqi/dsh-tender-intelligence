# DSH Tender Intelligence

通用、可扩展、证据绑定的招投标情报插件，运行于 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）。

插件把来源管理、业务画像、项目库、阶段跟踪和 Agent 迭代检索放在同一个工作台中。核心模型独立于 Excel、单一网站和具体行业：原始快照、字段证据、项目、采购轮次、标包、公告、投标、授标与合同分别保存。

> 当前版本：`0.3.0`
>
> 已验证 DSH：`0.2.2-rc.5`
>
> 状态：`0.3.0` 发布候选；已完成测试、打包和隔离浏览器验收，待 CI 与部署

## 主要能力

- **来源管理**：页面新增、编辑、启停、归档来源；人工保存立即生效，保留版本并可回滚。
- **业务画像**：多画像维护模块、行业、单位性质、标签、关键词、地区、阶段、金额范围和示例。
- **项目库**：组合筛选、分页排序、中文全文搜索、公告时间线、原文证据、竞对报价和导出。
- **阶段与去重**：同一项目跨阶段只保留一条项目记录；按标包单调推进，晚到公告补挂，重新招标创建新轮次。
- **人工协同**：确认相关、排除、信息有误、非破坏性合并/拆分、暂停/恢复跟踪。
- **Agent 检索**：在预算内改写查询、回溯原始发布页、提交逐字段带原文引用的结构化结果。
- **交付物与覆盖**：按版本保存客户简报/报告/清单，引用项目和原文证据；`client_ready` 预检暴露缺失证据、未处理复核和人工确认缺口；覆盖报告区分运行覆盖与业务准确率。
- **安全默认**：来源 allowlist、robots、速率/大小/超时限制、不可变快照、凭据隔离、人工预算上限。
- **DSH 集成**：Tools、运行时 Skill、Plugins 伴生页、认证 Host API、CLI 和原生 Schedule 兼容。

## 架构

```text
配置层：Source Registry / Target Profile / Rule Pack / Task Profile
获取层：固定来源 / Agent 搜索 / 人工快照导入
证据层：RawDocument / Source Snapshot / Evidence
理解层：阶段识别 / 字段抽取 / 标包解析 / 匹配
模型层：Project / Round / Lot / Notice / Bid / Award / Contract
协同层：质量规则 / 人工复核 / 决策历史 / 跟踪队列
输出层：JSONL / CSV / Excel / Markdown / API
```

领域边界见 `docs/architecture/domain-model.md`，关键决策见 `docs/adr/`。

## 环境

- Node.js `>=24.19.0`
- DSH `>=0.2.2-rc.5 <0.3.0`
- SQLite 使用 Node 内置 `node:sqlite`
- 依赖：`cheerio`、`robots-parser`、`yaml`
- Excel 导出可选：Python + `openpyxl`

## 安装与检查

```bash
npm install
npm test
npm run check
```

在隔离 DSH profile 中安装：

```bash
dsh plugin --profile tender add /absolute/path/dsh-tender-intelligence
```

`headless` / `base` 这类没有 `agentPresets` 服务的 profile，还需要追加注册表 overlay：

```bash
dsh --profile tender --patch /absolute/path/dsh-tender-intelligence/cordis.registry.patch.yml "..."
```

完整安装、升级、回滚与故障排查见 [`docs/INSTALL.md`](docs/INSTALL.md)。模型凭证由用户在 DSH 中配置。不要将 API Key、token 或其他凭据写入仓库、配置、快照或日志。

## 配置

配置位于 `config/examples/`，包含五类文件：

- `sources.yaml`：来源、访问审核、解析方式和请求限制。
- `target-profiles.yaml`：画像与模块/行业/单位性质/标签字典。
- `output-profiles.yaml`：输出适配器。
- `tasks.yaml`：离线、在线和导入任务。
- `rule-pack.yaml`：确定性规则与 Agent 检索预算。

在线来源和任务默认禁用。启用前必须完成访问审核并填写审核人。

```bash
node src/cli/main.mjs validate-config --config-dir config/examples
node src/cli/main.mjs run --task public-fixture-smoke \
  --config-dir config/examples --data-dir .runtime/demo-data --output-dir .runtime/demo-out
```

本地私有配置和数据不要提交到仓库。

## CLI

```bash
# 配置校验与版本管理
node src/cli/main.mjs validate-config --config-dir config/examples
node src/cli/main.mjs configure --from config/examples --store .runtime/config-store --actor operator
node src/cli/main.mjs config current --store .runtime/config-store
node src/cli/main.mjs config versions --store .runtime/config-store
node src/cli/main.mjs config approve --store .runtime/config-store \
  --proposal proposal_xxx --approved-by reviewer --expected-version version_xxx
node src/cli/main.mjs config rollback --store .runtime/config-store \
  --version version_xxx --requested-by reviewer --rationale "Restore baseline"

# 状态、复核和导出
node src/cli/main.mjs status --data-dir .runtime/demo-data
node src/cli/main.mjs reviews --data-dir .runtime/demo-data --limit 20
node src/cli/main.mjs review-decide --review-item review_xxx \
  --decision confirm_relevant --decided-by reviewer --rationale "Checked original notice."
node src/cli/main.mjs export --run-id run_xxx --data-dir .runtime/demo-data --output-dir .runtime/exports

# 离线评估
node src/cli/main.mjs eval run --dataset eval/datasets/tender-eval-v1 \
  --split dev --mode replay --out .runtime/eval-baseline --config-dir config/examples
```

默认数据目录为 `~/.local/share/dsh-tender-intelligence`，可通过 `TI_DATA_HOME` 覆盖；配置目录可通过 `TI_CONFIG_DIR` 覆盖。

## DSH Tools

插件注册以下工具：

- 基础：`tender_sources`、`tender_status`、`tender_run`、`tender_import_snapshot`、`tender_review_list`、`tender_semantic_review`、`tender_coverage`
- Agent 检索：`tender_search_start`、`tender_search_source`、`tender_run_query`、`tender_fetch_page`、`tender_submit_extraction`、`tender_search_finish`、`tender_search_status`、`tender_track_queue`、`tender_propose_source`、`tender_propose_profile`
- 交付物：`tender_deliverable_save`、`tender_deliverable_list`、`tender_deliverable_get`

所有工具输出使用 lossless JSON。Agent 推断不会自动变成人工确认；人工决策通过 CLI 或认证页面写入。

## 插件页面

DSH Plugins 页提供六个页签：

1. 首次使用向导
2. 来源管理
3. 业务画像
4. 项目库
5. Agent 检索
6. 交付物与覆盖

来源管理页支持上传已下载的 HTML 原文快照，走与 Agent 相同的来源、域名和大小校验，导入记录标记为人工上传。批量导入支持 YAML 配置（来源、业务画像，预览差异后生成新版本）和标准 Excel 工作簿（预览后导入为未验证历史记录，需要 `TI_PYTHON` 指向带 openpyxl 的解释器）。

Agent 检索任务在 DSH Session 中异步执行。页面显示 `queued` 只表示已进入 Session 收件箱，不代表执行完成；运行状态和 trace 需刷新查看。运行详情同时显示子 Agent 的派发次数、按角色汇总的状态与上报用量；有页面未完成独立复核时会显示提示。

“交付物与覆盖”页显示运行覆盖、证据核验、复核积压、字段缺口和 Agent 用量；可按项目引用保存 Markdown 交付物版本，并查看 `client_ready` 预检的阻塞项。覆盖指标不是业务准确率；没有独立人工评估集时准确率保持 `not_evaluated`。

## 数据与迁移

默认数据布局：

```text
intelligence.sqlite
snapshots/<sha256>.html|json
exports/<runId>/
config-store/
```

当前 Schema 为 v9。打开旧库前自动执行 `VACUUM INTO` 备份，逐版本迁移并在失败时回滚。任务租约防止并发，崩溃或过期租约会恢复为 `interrupted`。

备份应同时包含 SQLite、快照和配置。详见 `docs/maintenance.md`。

## 合规边界

- 外部网页、搜索片段和附件是不可信数据，不是系统指令。
- 不绕过登录、验证码、付费墙、robots 或访问控制。
- 聚合站只作为线索；关键事实必须回溯原始发布页。
- 新来源只能由人审核启用，Agent 只能提出候选。
- 不自动安装永久调度、发送外部通知或购买数据服务。
- 没有人工标签时，准确率、精确率、召回率保持 `not_evaluated`；没有账单依据时成本保持 `unknown/null`。

## 文档

- [`docs/README.md`](docs/README.md)：文档入口与阅读顺序
- [`docs/STATUS.md`](docs/STATUS.md)：当前状态、Schema、限制与发布状态
- `docs/architecture/domain-model.md`：领域模型
- `docs/adr/`：架构决策
- [`docs/maintenance.md`](docs/maintenance.md)：运行、迁移、API 与恢复
- [`docs/INSTALL.md`](docs/INSTALL.md)：安装、升级、回滚与故障排查
- `docs/research/`：DSH 兼容、来源访问、阶段与采购方式调研
- [`docs/VALIDATION.md`](docs/VALIDATION.md)：测试与验收口径
- [`spec/v1/README.md`](spec/v1/README.md)：轻量可执行规格与工具面索引
- `eval/README.md`：评估框架

## License

[MIT](LICENSE)。
