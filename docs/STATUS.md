# 实施状态与未解决问题

更新：2026-12-09  
当前版本：`dsh-tender-intelligence@0.1.0-poc.2`

## 已实现的通用能力

- 五类配置与配置哈希；业务画像独立版本化。
- Source Registry、候选来源、RawDocument、不可变快照和字段证据。
- CCGP/CSG 适配器、在线访问策略、候选线索与原始公告分层。
- Project / Round / Lot / Notice / BidRecord / Award / Contract 最小模型；Organization、MatchResult、CollectionRun、ReviewItem、ExportRecord 等配套实体。
- 单项目、11 标的 12 标包、单包变体、二次采购、重复 URL 和多供应商的解析/存储基础。
- 高召回粗筛、逐包结果、语义复核接口及 quote 校验。
- SQLite + 文件快照、事务、幂等、每次运行匹配快照、独立导出记录。
- JSONL、运行报告、候选报告；失败、零新增和零相关分离。
- 插件与 CLI 共用核心；systemd 示例不依赖 DSH 常驻。

## P1 工程化收尾

- Schema v1→v2→v3 逐版本迁移；升级前 `VACUUM INTO` 备份，迁移失败回滚，拒绝打开更高版本数据库。
- 任务租约防并发，心跳自动续约；崩溃或过期租约对应的 running 运行恢复为 interrupted。
- 快照写前校验哈希，复用前复验；损坏快照报错且不覆盖。原子写入增加文件与目录 fsync。
- 五类配置声明式校验：类型、枚举、边界、重复 ID、跨文件引用；未知字段告警。
- 每来源获取/解析/入库计数、失败分类、耗时、来源健康；输出 written/unchanged/failed 状态。
- 模型与搜索费用没有实测依据时保持 unknown/null；在线搜索记录请求尝试数和配置预算。
- 6 个 DSH 工具全部 lossless JSON；人工确认使用追加式 review_decisions，仅 CLI 可写。

## P1 评估框架

- `eval/datasets/tender-eval-v1`：5 个真实公开快照 + 1 个未验证历史工作簿引用；holdout 为空。
- manifest 记录来源、获取时间、SHA-256、访问说明、split、标签版本和标注状态。
- dev/holdout 按哈希、URL、项目编号隔离；synthetic 样本强制命名和访问标记。
- replay 评估执行二次幂等、输出一致性和真实子进程 SIGKILL 中断恢复。
- discovery 只做搜索提示约束检查；trace 为独立预留模式，均不联网、不虚报召回率。
- 首轮报告：`docs/evidence/eval-baseline-p1/`。工程指标已实测，业务准确率类指标均为 not_evaluated。
- 3081 同库真实在线复验：`run_4f197721-740e-48e6-a949-b94fc31e5441`，5 文档、0 失败、0 业务新增；来源健康、耗时、搜索请求与输出状态均已记录。证据：`docs/evidence/poc2-live-metrics.json`。

## P2 首次使用易用化（Phase 1）

- 技术 spike 完成：原生客户端 bundle、Plugins 页挂载、认证写通道均通过；临时 spike 已移除。
- 文件式配置store：不可变版本、current 原子切换、提案审批、expected revision、审计和回滚。
- 无模型业务向导 `configure`：业务描述 → 关注关键词 → 暂不考虑 → 预览确认 → 新配置版本。
- CLI 配置管理：`config current|versions|approve|rollback`。
- 人工决策写回 MatchResult：`confirmed_relevant` / `human_excluded` / `needs_human_review`；运行历史快照保持不可变。
- 自动化测试 81/81；真实管道输入向导已验证。

## P2 首次使用伴生页（Phase 2）

- Plugins 页新增“招投标助手”四步向导：开始、来源与范围、确认方案、运行结果。
- 客户端 bundle 已进入 rc.5 真实启动图；认证 API 全流程通过：未认证 401、跨源 403、提案/批准/试跑 200。
- Host API：bootstrap、proposals、approve、rollback、run、decisions；全部复用 `ctx.connection.requestRejection`。
- 页面只消费 Phase 1 核心配置store和人工决策 API，不另写配置逻辑。
- 隔离 profile 真实验证证据：`docs/evidence/p2-companion-runtime.json`。
- 完整四步页面交互已在 3081 真实验证：配置提案生成/批准、示例试跑、结果查看、人工确认均成功。
- 示例首跑 `run_50abfdb5-e111-4700-9ddd-f92a0d5b48eb` 新增 18 条业务记录；复跑 `run_4b498a9c-6caa-478d-a6fe-714baf8032b8` 新增 0，幂等通过。
- 用户确认后已清理两条 companion-example 运行及 fixture 业务记录；原有在线数据和两条人工确认保留，测试配置store已归档。证据：`docs/evidence/p2-companion-cleanup.json`。
- 两条人工决策已记录，MatchResult 当前状态为 `confirmed_relevant`；证据：`docs/evidence/p2-companion-live.json`。

## 已实现的特定业务能力

- 两份原件完整盘点，保留实际表头、工作表、字典、验证和检查说明。
- 画像外置：113 模块、199 行业项、31 单位性质、43 标签和历史迁移。
- 30 个历史来源域名全部默认候选/未启用。
- 580 项目行 + 277 竞对行全量导入为未验证人工来源；第二次新增为 0。
- 历史异常进入复核：不完整行、`9,7` 非数字金额、数值 0、标包缺号、类型/排名/金额缺失。
- 原 Excel 新文件导出与字典/必填/容量校验；真实一行项目和一行竞对往返一致。

## 实际复用

- DSH Bundle、Tools、Skills、Hooks、Headless、Schedule 管理 API。
- Node 24 `node:sqlite`、fetch、crypto、test runner。
- `cheerio`、`robots-parser`、`yaml`、`openpyxl`。
- OCDS 的不可变 release/record、lot、award/contract、related process 思想；未宣称完整兼容。

## 已验证来源与结果

### 离线真实 fixture

- CCGP 搜索结果、单包二次采购结果公告。
- CSG 11 标的 12 标包公告、单包 `【1-1】` 变体。

### 真实在线一次性运行

最终修正版：

- 首次 `run_2e63b954-2f17-46b4-ab62-434e302c94e7`：2 来源成功，5 文档、11 候选、2 项目、2 公告、2 标包、1 报价/供应商记录。
- 第二次 `run_2c228955-f675-47fc-b8e8-d15378d49b4e`：原文及业务新增均为 0；已有输出不变，仅新运行报告写入。
- 输出中只有一个 `needs_semantic_review` 候选，不是确认有效商机。
- 用户随后在 DSH 对话中完成第三次在线运行 `run_11112726-c748-4288-981f-0cb617e8cb36`：5 文档、0 失败、0 业务新增，复核清单 1 项。
- 该对话暴露 `tender_sources` / `tender_review_list` 的 `undefined` 输出问题，已在 `0.1.0-poc.1` 修复并加入 lossless JSON 回归测试。
- 早期运行发现项目编号和单包表头变体，已加入真实 fixture 修复后重跑；早期结果不作为最终指标。

### DSH

- 真实 `ctx.tools.execute` 调用 `tender_run` 成功，运行时 Skill 加载成功。
- 从实际 `.tgz` 非软链安装到另一隔离 profile 后再次通过，公开 fixture 与 Excel 适配器均随包存在。
- 第二次 DSH 工具执行的项目/公告/标包新增均为 0。
- `0.1.0-poc.2` 从实际 `.tgz` 安装到全新隔离 profile；包非软链，6 个工具全部 lossless JSON，Skill 加载成功。证据：`docs/evidence/poc2-package-runtime.json`。
- 隔离 profile 未配置模型凭证，headless 最终退出 1 的原因单独记录；工具探针在模型启动前已全部通过。
- 模型和子 Agent 因无凭证未执行；headless 最后退出 1 的原因单独记录。

## 尚未解决的关键问题

1. 真实模型对话与语义复核已验证；子 Agent、结构化输出稳定性、权限与成本尚未系统评估。
2. 历史数值 0 的导入语义、负责人分配、非数字标包映射、超过 3 个中标人的目标系统处理未确认。
3. 现有业务系统更新键与更新机制未验证，禁止把更新当新增。
4. 评估框架已建立，但历史数据和真实快照仍缺人工确认标签；独立评估集为空，未计算复现率、精确率、召回率或商业平台替代率。
5. CEB 仅可授权 API；SGCC 访问路径未解决；其他历史域名未逐个验证。
6. 附件/OCR、复杂跨源关联、完整生命周期/合同履约、中文全文检索、完整 OCDS 和生产调度仍待扩展。
7. systemd 文件仅为示例，未安装、未启动，也未做长期成本与稳定性验收。
