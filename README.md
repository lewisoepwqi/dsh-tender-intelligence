# DSH Tender Intelligence

通用、可扩展、证据绑定的招投标情报 POC，按 DeepSeek Harness（DSH）插件交付。当前版本：`0.1.0-poc.2`。核心不是 Excel 填写器或单站爬虫：固定来源、人工历史数据、原始快照、项目/轮次/标包/公告/报价、语义复核、去重、运行记录和输出适配器相互分离。

## 当前真实状态

已实现并测试：

- DSH Bundle 安装、真实 Tool 执行和运行时 Skill；锁定 `@deepseek-ai/dsh@0.2.2-rc.5`。
- 五类外置配置、CCGP/CSG 获取解析、robots/主机/协议/大小/超时/速率策略。
- SQLite 事务与不可变快照，Project/Round/Lot/Notice/Bid/Award/Contract 最小模型及字段证据。
- 高召回粗筛、逐包匹配、证据校验后的 `agent_inferred` 语义复核接口。
- 重复执行幂等、每次运行匹配快照、独立输出状态、JSONL/Markdown 报告。
- 逐版本 SQLite 迁移、升级前自动备份、任务租约与自动续约、中断恢复、快照完整性校验。
- 声明式配置校验、来源健康、获取/解析/入库失败分类、耗时与输出状态；未知成本保持 `unknown/null`。
- 全部 DSH 工具使用 lossless JSON；人工确认通过追加式决策记录，Agent 不能代写。
- 版本化评估数据集、dev/holdout 隔离、离线回放评估、JSON/Markdown 报告和真实子进程中断注入。
- 用户两份原始 Excel 只读解析、可编辑业务画像、857 条历史行未验证导入。
- 原 Excel 21/10 列、字典及 9/22 组验证保留；真实一行项目 + 一行竞对往返一致。

明确限制：

- 模型凭证由用户在 DSH 中配置，本仓库不读取、不复制、不输出。真实对话与语义复核已验证，但模型准确率、子 Agent 稳定性和实际成本尚未系统评估。
- 负责人自动分配、历史数值 0 的含义及目标系统更新键未确认，正式 legacy Excel 输出默认禁用。
- 只验证 CCGP 与南方电网两个在线来源；历史归纳的 30 个域名默认是未启用候选，不是已验证 API。
- CEB robots 为 `Disallow: /`，不抓取；不绕过 SGCC 挑战、验证码、登录或付费墙。
- 尚无完整附件/OCR、合同履约全覆盖、完整 OCDS 输出、生产调度验收或商业平台替代率结论。

详见 `docs/STATUS.md`、`docs/research/`、`docs/evidence/`。

## 环境与安装

- Node `>=24.19.0`（实测 `v24.19.0`）。
- DSH `>=0.2.2-rc.5 <0.3.0`（只实测 rc.5）。
- SQLite 使用 Node 内置 `node:sqlite`；其他依赖为 `cheerio`、`robots-parser`、`yaml`。
- Excel 可选依赖：Python + `openpyxl 3.1.5`。

```bash
npm install
npm test
npm run check
```

在隔离 DSH profile 安装：

```bash
export DSH_HOME=/path/to/isolated/dsh-home
dsh --profile ti --from-default-profile headless --dump-default-config
dsh plugin --profile ti add /absolute/path/dsh-tender-intelligence
```

正常 Agent 对话需用户安全注入模型凭证；不要把 key 写入仓库或日志。

## 配置

- `config/examples/`：可移植示例；在线任务和来源默认禁用。
- `config/business/`：从用户原件生成的本地配置，默认 Git 忽略。含 113 个产品模块、199 个行业项、31 类单位性质、43 个标签、历史迁移和 30 个候选来源。

每套配置包含 `sources.yaml`、`target-profiles.yaml`、`output-profiles.yaml`、`tasks.yaml`、`rule-pack.yaml`。业务变化直接修改配置并提升版本，不改核心代码。

## CLI

```bash
# 校验配置
node src/cli/main.mjs validate-config --config-dir config/examples

# 离线真实公告闭环
node src/cli/main.mjs run --task public-fixture-smoke \
  --config-dir config/examples --data-dir .runtime/demo-data --output-dir .runtime/demo-out

# 在线任务：仅在人工启用任务和来源后使用 --online
node src/cli/main.mjs run --task daily-public-discovery --online \
  --config-dir /path/to/config --data-dir /path/to/data

# 历史 Excel：先由只读 Python 适配器生成 canonical JSON，再导入
python3 tools/legacy_excel.py import /path/to/original.xlsx /tmp/legacy-canonical.json
node src/cli/main.mjs run --task legacy-history-import \
  --config-dir config/business --canonical /tmp/legacy-canonical.json --data-dir /path/to/data

# 业务配置向导：无模型，生成草案并确认后应用为新版本
node src/cli/main.mjs configure \
  --from config/examples --store .runtime/config-store --actor "business-user"

# 查看当前配置版本、历史版本、批准提案或回滚
node src/cli/main.mjs config current --store .runtime/config-store
node src/cli/main.mjs config versions --store .runtime/config-store
node src/cli/main.mjs config approve --store .runtime/config-store \
  --proposal proposal_xxx --approved-by "reviewer" --expected-version version_xxx
node src/cli/main.mjs config rollback --store .runtime/config-store \
  --version version_xxx --requested-by "reviewer" --rationale "Restore baseline"

# 人工复核决策：确认相关、暂不考虑、信息有误、重新打开
node src/cli/main.mjs review-decide --review-item review_xxx \
  --decision confirm_relevant --decided-by "reviewer-name" \
  --rationale "Checked original notice." --data-dir /path/to/data

# 状态、复核、再次导出
node src/cli/main.mjs status --data-dir /path/to/data
node src/cli/main.mjs reviews --data-dir /path/to/data --limit 20
node src/cli/main.mjs export --run-id run_xxx --data-dir /path/to/data --output-dir /path/to/exports

# 离线评估框架
node src/cli/main.mjs eval run --dataset eval/datasets/tender-eval-v1 \
  --split dev --mode replay --out .runtime/eval-baseline --config-dir config/examples
```

默认数据目录为 `~/.local/share/dsh-tender-intelligence`，可用 `TI_DATA_HOME` 覆盖；配置用 `TI_CONFIG_DIR` 覆盖。CLI 不安装调度。

## DSH 工具

插件注册 `tender_sources`、`tender_status`、`tender_run`、`tender_import_snapshot`、`tender_semantic_review`、`tender_review_list`，以及运行时 Skill `tender-intelligence`。

- 在线调用需任务/来源启用并显式 `online=true`。
- 快照只能来自实际获取的启用来源；搜索摘要不等于原始事实。
- 语义结果必须含模块、理由和原文证据，入库仍是推断，不是人工确认。
- 所有工具输出经过 lossless JSON 序列化；人工确认只能由 CLI `review-decide` 记录。
- Plugins 页提供“招投标助手”伴生页：四步首次使用向导、配置提案预览与批准、示例/在线试跑、结果与原文依据查看。所有写操作走认证 Host API，并要求显式处理人。

## 持久化与维护

数据位于 `intelligence.sqlite`、内容寻址 `snapshots/` 和 `exports/`。配置、原始数据和输出不依赖插件安装目录。新版本打开旧库前自动生成 `intelligence.sqlite.bak-v<from>-<timestamp>` 备份；迁移失败会回滚。备份、恢复、租约、中断恢复、人工决策和评估口径见 `docs/maintenance.md` 与 `eval/README.md`。

## 调度

`deploy/systemd/` 提供**未安装、未验证生产运行**的 oneshot/timer 示例。DSH 原生 Schedule 只做 Session prompt 投递，不能证明采集完成；本 POC 不自动创建永久任务。

## 证据与文档

- `docs/research/dsh-compatibility.md`：真实 DSH 能力与阻塞。
- `docs/research/business-materials.md`：两份 Excel 全量分析。
- `docs/evidence/`：DSH 工具、真实在线、Excel 往返和测试摘要。
- `docs/architecture/domain-model.md`、ADR：模型和关键决策。
