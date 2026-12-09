# P0 → P1 最小可执行规格

## 1. POC 成功定义

在不依赖用户历史 Excel 的前提下，先证明一个通用闭环：

`Source Registry + Target Profile → 受控公开获取 → RawDocument/快照 → 解析与字段证据 → 项目/轮次/标包 → 确定性粗筛 → 精确去重/复核 → SQLite → JSONL/Markdown/运行报告`

DSH 插件通过真实 Tool/Skill 提供同一核心能力；CLI 用于无交互运行和外部调度。Agent 主动搜索与语义判断有独立接口，但模型凭证缺失时不得阻塞快照重放与确定性测试。

两份原 Excel 已完整解析并生成本地版本化配置；首个 Excel 适配器按真实契约实现，历史对照与目标系统导入验证分开推进，不能用想象规则替代。

## 2. P1 范围

### 必须完成

- 外置 YAML 配置：sources、target profiles、output profiles、tasks、rule packs；配置带版本和哈希。
- CCGP 搜索/详情与 CSG 静态列表/详情的离线 parser；在线 getter 有速率、大小、超时和启用开关。
- RawDocument 内容寻址快照；真实 fixture manifest；解析可重放。
- Project/Round/Lot/Notice/BidRecord/Evidence/MatchResult/CollectionRun/ReviewItem/ExportRecord 最小表及外键。
- 金额种类和未知值；CSG 多标的重复标包号；CCGP 二次采购与采购包。
- Stage 1 高召回确定性筛选，明确 `candidate/excluded/needs_review`，关键词命中不直接等于有效商机。
- 文档幂等、同源公告幂等、项目编号强匹配；标题相似只进入复核。
- 通用 JSONL 与 Markdown 报告；不同输出目标独立 export 状态。
- DSH `tender_*` 工具、运行时 Skill；模型和子任务状态如实标为未验证。

### 明确不做

- 不建 Web UI、微服务集群、消息队列。
- 不抓 CEB，不绕过 SGCC 挑战，不调用未授权商业接口。
- 不自动启动永久调度，不发外部通知，不自动改正式画像/来源。
- 不把全部公告字段抽取交给 LLM，不生成虚假客户、金额、标包或测试成功率。
- 不在原 Excel 缺失时声称模板兼容。

## 3. 测试分层

1. **纯单元**：配置、金额、身份键、筛选、金额单位、恶意指令作为文本、重复执行。
2. **真实公开快照**：当前 CCGP/CSG fixture，验证标题、项目编号、采购方、公告类型、金额和标包；快照时间不代表持续在线成功。
3. **存储集成**：外键、重放、内容更新、重复 URL 多标包、独立输出、失败恢复。
4. **DSH 运行时**：沿用 P0 probe，插件安装后增加实际 `tender_*` 工具执行。
5. **在线小样本**：显式 `run --online` 才允许，记录来源成功/失败；失败与零新增分开。

后续用独立评估集计算精确率/召回率；当前只报告断言通过数，不将其包装成业务覆盖率。

## 4. 默认配置决策

- ESM JavaScript（Node 24），避免 POC 构建步骤；`node:test` 做 TDD。
- `yaml` 解析外部配置，成熟 HTML DOM parser 解析公告；锁定依赖。
- 开发示例配置在 `config/examples/`；真实运行数据默认在 `TI_DATA_HOME` 或 `~/.local/share/dsh-tender-intelligence`，不写插件安装目录。
- 原始文件不修改；所有导出原子写入新文件。
- 所有网络源默认 `enabled:false`，只有人工确认的示例任务可显式启用 CCGP/CSG。

## 5. 当前阻塞与退出条件

- 原 Excel 契约和业务画像已提取：不再阻塞 P2 实现；但目标系统更新机制、历史 0 的含义、负责人分配及独立样本标注未确认，相关输出默认进入复核而不是猜测。
- 模型凭证缺失：不退出确定性 P1，但阻止“Agent 实测通过”声明。
- CEB/SGCC 授权与访问限制：不作为首批在线成功指标。
- 只有真实测试全部完成且报告注明范围后，才可进入持续调度验收。
