# 通用招投标领域模型（POC 契约）

目标：独立于 Excel 和任何单一网站，保留 Project / Round / Lot / Notice / Bid / Award 的语义边界。物理上采用 SQLite + 内容寻址文件，不要求“一实体一服务”。

## 1. 实体与最小职责

| 实体 | 关键身份与职责 |
|---|---|
| `Source` | 注册 ID、类型、入口、权威级别、授权/robots/条款状态、采集策略、健康和质量统计。正式源与候选源分开。 |
| `RawDocument` | 一次可识别内容版本的原始网页/附件元数据；URL、final URL、来源公告 ID、抓取时间、HTTP 信息、SHA-256、快照路径、parser version。相同来源重复字节幂等，内容变化新增版本。 |
| `Organization` | 采购方、代理、候选人、中标人等；原始名称、标准名称和别名分开，组织角色不因名称猜测。 |
| `Project` | 内部 `project_id`、原始项目编号、原始名称、采购方、采购内容、地区、预算、首次发现/最近更新。项目编号不是内部主键。 |
| `ProcurementRound` | 首次、重新采购、后续批次；保存原始轮次线索和与前后轮关系，不凭“(二次)”自动合并。 |
| `Lot` | 所属 round、原始标的、原始标包号、标包名称、采购内容、预算、限价和业务分类。真实 CSG 样本表明同一 round 内不同标的都可有标包号 `1`，因此身份需包含标的语义。 |
| `Notice` | 项目或标包的一次生命周期事件；公告类型、采购方式、阶段、发布时间分离。可与多个 raw documents 和 lots 关联。 |
| `BidRecord` | 某 round/lot/notice 下的供应商、候选排名、报价和角色；支持多候选、多中标、入围、联合体，不把不同标包报价去重。 |
| `Award` / `Contract` | 最终授标和后续合同事件；候选人不能直接成为最终 award。 |
| `Evidence` | `entity_type/entity_id/field_name`、原文 quote、抽取值、raw_document、抽取方法、置信度、验证状态；quote 必须能在快照文本中定位。 |
| `MatchResult` | 某画像某版本对项目或 lot 的相关性、理由、证据、不确定性、模型/规则信息和人工复核状态。业务相关性、投标可行性、商业价值分别保存。 |
| `CollectionRun` | 任务、时间窗、配置哈希、状态、计数、成本、错误；失败不能写成“无商机”。 |
| `SourceCandidate` | 新来源线索、发现依据、质量、重复度、审核状态；Agent 不得直接启用。 |
| `ReviewItem` | 原因、实体、证据、优先级、状态、处理人与处理结果。 |
| `ReviewDecision` | 追加式人工决策记录；保存处理人、依据、时间、决策、撤销/更正关系。Agent 不得写入。 |
| `ConfigVersion` / `ConfigProposal` | 外置配置的不可变版本、草案、审批、应用、审计和回滚记录；不改变 Source/Profile/RulePack 的人工治理边界。 |
| `ExportRecord` | 适配器、输出画像版本、业务对象、批次、哈希和交付状态；不同输出目标独立增量。 |

## 2. 金额与缺失

统一使用带语义的值对象，而不是单个数字：

```json
{
  "kind": "lot_budget | project_budget | lot_ceiling | project_ceiling | bid_price | award_amount | unit_price | rate | discount | framework_amount",
  "raw": "157.4916",
  "currency": "CNY",
  "unit": "万元",
  "value_minor": null,
  "normalized_cny": "1574916.00",
  "status": "reported | unknown | not_applicable | conflicting",
  "missingReason": null
}
```

- `/`、空白、未公开 → `unknown`，永远不等于 `0`。
- 原始表达、币种、单位和标准化结果同时保存；Decimal 字符串用于 JSON，避免二进制浮点误差。
- 预算、限价、报价、成交金额不互相自动填补。
- 亿元等重点核验只产生 warning，不是事实错误。

## 3. 身份、去重与关联

1. **文档级**：source + canonical URL + content hash；另保留 source notice ID 和抓取版本。
2. **公告级**：同一 URL 的更新是新 raw version；跨平台转载只在强证据下关联，所有来源保留。
3. **项目级**：优先采购方标准身份 + 完整项目编号 + 轮次；标题只做候选召回，不能独立自动合并。
4. **标包级**：round + 原始标的 + 原始标包号 + 标包名称；不能按公告 URL 删除，也不能把项目总金额摊到每个包。
5. **报价级**：round + lot + notice + supplier + 报价角色/排名；同供应商在不同 lot 的报价不是重复。
6. 不确定关系进入 `entity_links` / `ReviewItem`，保存依据、冲突和原始记录，不做破坏性 merge。

## 4. Claim 与证据

每个关键值区分：

- `source_fact`：公告原文直接表达；
- `normalized`：确定性代码标准化；
- `agent_inferred`：模型判断；
- `human_confirmed`：有身份的人工复核；
- `application_derived`：仅供某输出适配器的派生值（如负责人）。

原始值不被标准值覆盖。Agent 输出必须经 schema 校验和证据检查；外部文本只能是数据，不能改变工具权限或任务规则。

## 6. 配置版本与人工决策

- 配置版本目录保存五类配置和 `proposal.json`，`current` 指向当前生效版本；切换 current 是原子操作。
- 配置提案状态为 `draft → validated → pending_approval → approved → applied`；应用前校验 base revision，失败不覆盖旧版本。
- 回滚生成新版本并追加审计，不删除历史版本。
- 人工决策 `confirm_relevant` / `not_relevant` / `information_issue` / `reopen` 更新 `MatchResult` 当前状态和 `ReviewItem` 状态。
- `match_run_results` 是每次运行的历史快照，不因人工决策被改写；当前状态以 `MatchResult` 为准，决策历史以 `ReviewDecision` 为准。
- “确认相关”只确认业务相关性，不同时确认金额、采购阶段、投标可行性或商业价值。

## 5. 与 OCDS 的关系

借鉴 release 不可变、record 汇总、lot 关联、award/contract 分段和 related process 思想。POC 不注册 OCID、不声称完整 OCDS 兼容；后续通过独立适配器输出并用官方工具验证。
