# 招投标插件首次使用信息架构

调研日期：2026-12-09。范围限定为业务用户首次理解、选择来源、描述业务范围、审阅设置、试跑一次、理解结果与下一步；不改变业务范围，不把历史数据当事实，不要求先补充数据或先配置模型才能体验核心流程。

## 1. 当前技术工作流和术语，如何映射为业务用户旅程？

### Takeaway

当前实际链路是“五类人工配置 → 来源/状态检查 → 固定来源或示例试跑 → 原文解析与字段证据 → 关键词粗筛 → 待复核 → 可选 Agent 语义判断 → 导出 → 独立的人工复核记录”。业务首用不应展示这条工程链，而应压缩成“选来源、说清关注什么、确认这次怎么跑、看结果并处理待办”。其中规则、哈希、回放、实体与评估术语必须转为业务语言或收进技术详情。

### Cited Findings

- 当前配置固定由 `sources.yaml`、`target-profiles.yaml`、`output-profiles.yaml`、`tasks.yaml`、`rule-pack.yaml` 五类文件组成；示例中的在线任务和在线来源默认禁用，公开示例任务默认启用。[config.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/core/config.mjs)；[tasks.yaml](file:///home/lewis/coding/dsh-tender-intelligence/config/examples/tasks.yaml)；[sources.yaml](file:///home/lewis/coding/dsh-tender-intelligence/config/examples/sources.yaml)
- 运行时 Skill 明确要求先看来源与状态，来源、目标画像和规则版本由用户拥有，不能由对话改写；固定来源运行、开放搜索、原文快照导入、逐包语义复核、人工复核分别属于不同环节。[skill.md](file:///home/lewis/coding/dsh-tender-intelligence/src/plugin/skill.md)
- 插件向 Agent 暴露的是 `tender_sources`、`tender_status`、`tender_run`、`tender_import_snapshot`、`tender_semantic_review`、`tender_review_list`；在线运行必须显式 `online=true`，且不创建永久调度。[plugin/index.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/plugin/index.mjs)
- 当前 `tender_semantic_review` 校验模块、理由和可定位的原文引句，但结果仍是 `agent_inferred`，不是人工确认；证据状态明确为 `quote_verified_inference_unreviewed`。[agent-review.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/core/agent-review.mjs)
- 人工确认目前只能通过 CLI `review-decide` 记录处理人、依据和时间，Agent 工具没有写入口；该操作只更新 `review_items` 状态并追加决策，不更新匹配结果的业务处置状态。[review-decisions.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/core/review-decisions.mjs)；[main.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/cli/main.mjs)
- 领域模型刻意区分项目、采购轮次、标包、公告、报价、中标、合同，以及原文事实、规范化、Agent 推断、人工确认、导出派生；未知金额不等于 0，预算不等于限价。[domain-model.md](file:///home/lewis/coding/dsh-tender-intelligence/docs/architecture/domain-model.md)
- 当前运行报告直接展示运行 ID、任务 ID、配置哈希、JSON 计数与错误，虽然注明失败不能解释为“无商机”，但仍不是面向业务用户的结果表达。[exporters.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/core/exporters.mjs)
- NN/G 建议初次界面只展示少量重要选项，把专业选项放到按需展开的二级界面；同时警告，如果初始界面本身包含令人困惑的功能，仍会拖慢用户。[Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/)
- Google People + AI 建议分阶段引导，首次交互即说明能做什么、不能做什么、如何反馈；强调收益而非底层技术，并尽快提供低风险、可逆的尝试动作。[Mental Models](https://pair.withgoogle.com/chapter/mental-models)

### Inferences

**建议的业务旅程只有四步，而不是六个技术页面：**

1. **开始：看懂用途并选试用方式。** 一屏说明“从公开招标信息里找出与你业务相关的线索，保留原文依据，需要你判断后才会成为确认商机”。提供主按钮“用示例试跑”，次按钮“小范围在线试跑”。历史导入、新来源接入、导出格式、规则编辑、定时任务都不进入首用主路径。
2. **来源与范围：合并采集一次业务输入。** 来源用网站名称、覆盖类型和访问状态的卡片呈现；业务范围用“我们主要做什么、希望看到哪些采购内容、哪些暂时不考虑、地区/阶段是否限制”描述。允许用户只填一句业务介绍，系统生成可编辑的“关注方向 / 关心话题 / 暂不考虑”摘要；没有回答的约束保持“不限”，不能自动编造。
3. **确认本次方案：把五类配置翻译成一张运行预览。** 展示“去哪里找、关注什么、这次最多看多少、产出什么、是否会联网、哪些内容不会做”。按钮写“按这个方案试跑”，而不是“执行 fixture replay”。任何配置变更都先形成可审阅草案；正式应用仍须人批准。
4. **运行与结果：先给结论，再给待办。** 运行后首先说明这次是否成功、实际覆盖到哪里、新发现多少、有多少需要判断；然后提供“处理待办 / 查看原文依据 / 调整关注范围 / 再跑一次”四个下一步。

**术语翻译与隐藏清单：**

| 当前术语 | 业务界面首选说法 | 处理 |
|---|---|---|
| Source Registry / `tender_sources` | 信息来源 | 主路径显示“信息来源”，工具名隐藏 |
| Source / enabled | 网站 / 本次允许读取 | 用开关和卡片，不暴露 adapter |
| SourceCandidate | 待评估来源 | 后续功能；首用不要求添加 |
| accessReview / `approved_for_conservative_public_poc` | 已做公开访问检查 | 不翻译成“官方授权”或“法律已批准” |
| Target Profile | 业务范围 | 首选译名；技术详情可注“筛选画像” |
| modules | 关注方向 | 用业务名称，不用模块 ID |
| positive / broad / service terms | 关心的话题 / 辅助判断词 | 只展示编辑后的业务词，不要求用户理解三层词表 |
| excludeTerms | 暂不考虑 | 明确表示“少展示”，不是永久删除 |
| high_recall | 先多找一些，再请你复核 | 不展示“高召回”作为主标签 |
| Rule Pack | 判断与检查规范 | 默认隐藏；只展示影响结果的少量可理解规则 |
| task / `fixture_replay` | 本次试跑 / 用已保存的公开公告示例试跑 | 主路径使用后者全称 |
| fixture | 示例公告 | 必须同时标明“示例，不是最新采集” |
| RawDocument / snapshot | 原文存档 | 详情展示来源、采集时间和完整性校验 |
| Evidence / quote | 原文依据 | 结果卡直接可见，不用“证据链”作为理解门槛 |
| semantic review | 业务相关性复核 | 说明这是判断“是否与你的业务相关” |
| `agent_inferred` | AI 初步判断，未经人工确认 | 必须可见，不能缩成含糊的“智能分析” |
| `human_confirmed` | 人工已确认 | 只有具备处理人、依据和时间才能使用 |
| `source_fact` | 公告原文 | 与 AI 判断分栏或分徽标 |
| `normalized` | 规范整理 | 保留原值对照，不暗示原文如此 |
| `application_derived` | 导出时加工 | 首用通常隐藏 |
| `needs_semantic_review` | 待业务判断 | 不要求用户先理解“语义” |
| `needs_human_review` | 需要你确认 | 显示具体待确认问题 |
| `no_profile_match` | 本次未命中关注范围 | 不等于“不相关” |
| `excluded` / `agent_excluded` | 初筛暂不考虑 / AI 建议暂不考虑 | 两者必须区分，可恢复查看 |
| `confirmed_relevant` | 已确认相关 | 当前实现未产生该状态，不能直接上线此标签 |
| MatchResult / disposition | 筛选结果 / 当前处理状态 | 技术详情 |
| CollectionRun | 本次运行 | 主路径不用 Run ID |
| config hash | 本次设置指纹 | 主路径显示“设置版本：首次方案 v1”，哈希进详情 |
| holdout / dev | 独立测试样本 / 开发样本 | 首用隐藏；没有标签时不得展示准确率 |
| replay / eval | 示例回放 / 效果评估 | 与“在线新采集”严格分开 |
| Output Profile / adapter | 导出格式 | 首用只给“结果清单 + 运行说明” |
| Project / Round / Lot / Notice | 项目 / 采购轮次 / 标包 / 公告 | 可用“项目”“标包”“公告”，轮次按需展开 |
| BidRecord / Award / Contract | 报价记录 / 中标结果 / 合同 | 不用“实体”统称 |
| ReviewItem | 待处理事项 | 首用主入口 |

### Gaps

- 当前没有配置写入工具，Skill 还明确禁止对话改写用户配置；因此“对话生成配置”只能先做草案与预览，正式保存/启用需要新的人审接口或人工操作，不能假定现有工具已支持。[skill.md](file:///home/lewis/coding/dsh-tender-intelligence/src/plugin/skill.md)；[plugin/index.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/plugin/index.mjs)
- `confirmed_relevant` 出现在导出配置与候选报告过滤条件中，但当前代码检索未发现写入该状态的路径；人工 `resolve` 也只关闭复核事项。业务界面若展示“已确认商机”，需要先补齐“人工决策 → 匹配结果状态”的契约与测试。[exporters.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/core/exporters.mjs)；[review-decisions.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/core/review-decisions.mjs)
- 尚未做业务用户可用性测试，无法证明上述四步流程对真实用户最快；这里的步骤数是最小可行设计建议，不是实测结论。

## 2. 第一个屏幕或对话应该问什么，才能既友好又不扩大业务范围？

### Takeaway

首屏只承担三个任务：说明用途与边界、让用户选择“示例试跑 / 小范围在线试跑”、用一句业务介绍加少量可编辑选项描述范围。不要首屏要求模型密钥、Excel、规则包、来源注册、输出适配器或评估集。

### Cited Findings

- 当前默认示例任务使用 CCGP 与 CSG 的公开快照，不联网，已验证可跑出项目、公告和标包；这为“先成功使用一次”提供了现成低风险路径。[CONFIGURED-USAGE.md](file:///home/lewis/coding/dsh-tender-intelligence/docs/CONFIGURED-USAGE.md)；[runner.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/core/runner.mjs)
- 在线任务与来源默认关闭；CEB 因 robots 禁止抓取，SGCC 存在访问挑战，其他历史域名也未逐个验证。因此首用不能把“选择任意来源”包装成已具备能力。[README.md](file:///home/lewis/coding/dsh-tender-intelligence/README.md)；[sources.yaml](file:///home/lewis/coding/dsh-tender-intelligence/config/examples/sources.yaml)
- 当前示例画像明确是“待验证高召回画像”，不是从历史学习或经业务批准；地区、阶段和最低金额均未限制。[target-profiles.yaml](file:///home/lewis/coding/dsh-tender-intelligence/config/examples/target-profiles.yaml)
- Google 建议首次体验提供低承诺的沙箱式尝试、让用户可控并纠正不符合预期的输出；NN/G 也建议把高级选项延后，并避免让用户记忆大量信息。[Explainability + Trust](https://pair.withgoogle.com/guidebook-v2/chapter/explainability-trust)；[Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/)
- USWDS 的复杂表单模式建议一次只问一个微主题、显示进度，并从简单到复杂逐步披露，以降低认知负担。[Progress easily](https://designsystem.digital.gov/patterns/complete-a-complex-form/progress-easily)

### Inferences

**推荐首屏文案：**

> **找到值得你跟进的招标线索**
> 从你选择的公开来源中，按你的业务范围筛选项目，并保留公告原文依据。AI 只做初步判断；是否相关、是否值得跟进，由你确认。
>
> 第一次建议用已保存的公开公告试跑，不联网，也不会修改历史资料。
>
> **[用示例试跑]**　[小范围在线试跑]
>
> 想先看看我们关注什么？告诉我你们主要做什么即可。

**选择“用示例试跑”后，只问一个开放问题：**

> 你们主要做什么业务？请用一两句话描述，也可以直接选下面的方向。
> 我会整理成“关注方向、关心话题、暂不考虑”，给你确认后再运行。

提供可多选的业务方向芯片；当前示例只能作为可编辑候选，不能宣称已从该用户历史学习。随后最多显示三个可选问题：

1. **哪些采购内容与你有关？** 默认为空，用户可删改生成词。
2. **哪些明确暂时不考虑？** 可跳过；跳过就是不设置排除词。
3. **地区和采购阶段要限制吗？** 默认“不限”；最低金额不设默认值。

**选择“小范围在线试跑”时，追加一张来源确认卡：**

> 本次只读取：中国政府采购网、中国南方电网供应链统一服务平台。最多查看 1 个列表页和 30 个详情页；不会登录、不会绕过验证码、不会创建定时任务。
> [返回示例试跑] [确认在线试跑]

来源必须复选，不默认替用户勾选“全选”；不可用来源只显示原因，不提供“尝试绕过”。在线路径不得先要求用户上传历史 Excel 或补充 30 个候选域名。

**交互约束：**

- 首屏不出现 `taskId`、YAML、config hash、holdout、replay、Agent、adapter、schema 等词。
- 业务描述与历史数据解耦：用户可以只用一句话完成首跑；历史导入是之后的独立动作。
- 把“建议词”与“用户已确认范围”在视觉上分开；用户未确认前只能生成草案。
- 若模型不可用，仍用确定性模板和示例画像完成首跑；不能把模型凭证设为首跑前置条件。
- 首跑按钮只执行一次，不安装调度、不发通知、不导出到正式业务系统。

### Gaps

- 现有工具只返回来源列表和运行状态，没有“读取并生成配置草案”“校验业务画像”“人审后应用”的接口；需要新增薄产品能力，而不是让 Agent 直接改 YAML。[plugin/index.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/plugin/index.mjs)
- 没有证据表明两个初始画像覆盖当前用户的真实业务；首用必须允许用户修改，不能把示例画像当默认事实。[target-profiles.yaml](file:///home/lewis/coding/dsh-tender-intelligence/config/examples/target-profiles.yaml)
- “1 个列表页 / 30 个详情页”是当前示例任务设置，不是经用户研究确定的最佳默认值；正式默认值需要在线试验和成本约束。[tasks.yaml](file:///home/lewis/coding/dsh-tender-intelligence/config/examples/tasks.yaml)

## 3. 结果应如何区分“已采集 / 待复核 / 已确认 / 已排除”，而不冒充准确率？

### Takeaway

“已采集”是运行覆盖状态，不是结果质量，不能与后三者并列成一条准确率漏斗。主界面应把“本次运行情况”和“线索处理情况”分开；待复核、已确认、暂不考虑都只描述处理状态，不表示商业价值或投标可行性。当前版本还没有可靠的“已确认相关”状态写入能力，因此 MVP 应明确显示“暂无人工已确认”，而不是用 Agent 结果填充。

### Cited Findings

- 当前关键词粗筛只会产生 `needs_semantic_review`、`excluded`、`no_profile_match`；有正关键词即为候选，有排除词且无正匹配才排除，其余为未命中。该代码自己注明“关键词候选不等于业务相关”。[screening.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/core/screening.mjs)
- Agent 复核可产生 `needs_human_review`、`agent_relevant`、`agent_excluded`；即使 `needsHumanReview=false`，claim 仍是 `agent_inferred`，摘要仍为 `humanConfirmed: false`。[agent-review.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/core/agent-review.mjs)
- 当前人工决策只把复核事项置为 `resolved`、`dismissed` 或重新打开，并不产生 `confirmed_relevant` 匹配状态。[review-decisions.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/core/review-decisions.mjs)
- 运行状态明确区分失败、完成、部分失败、无新增；报告要求失败不能写成“无商机”，无新增公告、无相关项目和获取失败是不同情况。[exporters.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/core/exporters.mjs)；[runner.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/core/runner.mjs)
- 当前独立评估集为空，历史数据与真实快照仍缺人工确认标签，精确率、召回率等业务准确率指标均未评估。[STATUS.md](file:///home/lewis/coding/dsh-tender-intelligence/docs/STATUS.md)
- 领域模型要求业务相关性、投标可行性、商业价值分开保存，未知金额保持未知，项目预算不能复制为每个标包预算。[domain-model.md](file:///home/lewis/coding/dsh-tender-intelligence/docs/architecture/domain-model.md)
- Google 建议帮助用户校准信任，而非完全信任或不信任 AI；置信度展示可能误导、分散注意，需验证是否真的帮助决策。[Explainability + Trust](https://pair.withgoogle.com/guidebook-v2/chapter/explainability-trust)

### Inferences

**结果页推荐结构：**

**A. 本次运行情况（采集层）**

- 顶部状态：`试跑完成` / `部分来源失败` / `试跑失败` / `已中断`。
- 次级文案：`本次使用已保存的示例公告，不代表最新在线信息`；在线运行则显示实际来源、时间窗和读取上限。
- 四个计数：`成功读取原文 X 份`、`读取失败 Y 份`、`新增线索 Z 条`、`已有记录未重复加入 N 条`。
- 空结果时按原因给不同文案：
  - 失败：`这次没有完成采集，暂时不能判断有没有商机。`
  - 成功但未命中：`这次读取的公告里，没有命中你设置的关注范围；不代表市场上没有。`
  - 命中但无新增：`本次没有新的业务记录；已有结果仍可查看。`

**B. 线索处理情况（判断层）**

| 业务标签 | 当前可映射状态 | 必须同时说明 | 主操作 |
|---|---|---|---|
| 待你判断 | `needs_semantic_review`、`needs_human_review` | 关键词命中或 AI 判断仍不确定；尚未人工确认 | 看原文，判断相关 / 暂不考虑 |
| 已确认 | 仅限未来具备处理人、依据、时间的 `human_confirmed` | 确认的是“与业务相关”，不等于能中标、值得投标或金额真实 | 查看依据；允许更正 |
| 暂不考虑 | `excluded`、`agent_excluded` | 子标签区分“规则初筛”与“AI 建议”；不删除原文，可撤销 | 查看原因；恢复待判断 |
| 本次未命中 | `no_profile_match` | 仅表示当前设置下未命中，不能推断不相关 | 调整关注范围 |

`agent_relevant` 不应直接标成“已确认”；可标为“AI 认为相关，待你确认”，归入“待你判断”。`resolve` 一个复核事项也不自动等于确认商机，必须显示具体决策语义。

**C. 单条线索卡**

> **项目 / 标包名称**
> 状态：待你判断 · AI 初步认为可能相关
> 为什么展示：命中了“薪酬体系”“绩效体系”等你关注的方向。
> 原文依据：〉展开高亮公告原句〈
> 来源：中国政府采购网 · 公告类型 · 发布时间 · [打开原文]
> 金额：原文未公开（不能显示 0）
> [确认与业务相关] [暂不考虑] [信息有误，需要核对]

金额、地区、采购方、标包号等字段分别带“公告原文 / 规范整理 / 未公开 / 存在冲突”标识。商业价值与投标可行性没有评估时直接写“尚未评估”，不能由相关性推断。

**D. 禁止出现的表达**

- 不显示“准确率 95%”“已发现 N 个高质量商机”“全部公告已覆盖”。
- 不把四个标签相加后除以采集数，冒充精确率或转化率。
- 不把 `no_profile_match` 与明确排除合并为“不相关”。
- 不把无新增解释为无商机，不把失败解释为无结果。
- 不默认显示模型自报的置信百分比；如未来显示，只能是辅助信息，并解释其含义与限制。
- 不把“已确认相关”用作“已确认可投标”“已确认值得跟进”。

### Gaps

- 当前缺少人工确认与匹配结果状态之间的闭环，因此无法诚实地在首版结果页提供完整“已确认”分组；只能先显示“待处理事项已处理”及具体决策，或将该分组标为“暂无”。[review-decisions.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/core/review-decisions.mjs)
- 当前业务准确率无法计算，且没有用户研究证明四标签比工程状态更易理解；需要人工标注集和任务型测试后迭代。
- 尚未定义“确认相关”是否同时确认字段事实、采购阶段和金额；领域模型要求这些语义分开，界面不能默认一次点击全部确认。[domain-model.md](file:///home/lewis/coding/dsh-tender-intelligence/docs/architecture/domain-model.md)

## 4. 业务用户在信任输出前，应该看到哪些证据与可信信号？

### Takeaway

信任不应依赖“AI”徽章、绿色对勾或准确率口号，而应来自可核验的来源、原文、处理边界和人的决策记录。首屏承诺、运行覆盖、单条线索依据、未知/冲突、人工处理历史应形成一条可追溯但渐进披露的证据路径；技术哈希和评估术语放在详情，不占据主视觉。

### Cited Findings

- 快照记录来源 URL、最终 URL、采集时间、HTTP 状态、内容哈希和解析版本；相同字节幂等，内容变化形成新版本，原始值不会被标准值覆盖。[domain-model.md](file:///home/lewis/coding/dsh-tender-intelligence/docs/architecture/domain-model.md)
- 公开 fixture manifest 保存 URL、采集时间、结果、字节数、SHA-256 和快照路径，可用于说明示例的出处与完整性，但不能把示例说成实时商机。[manifest.json](file:///home/lewis/coding/dsh-tender-intelligence/fixtures/public/manifest.json)
- Agent 语义判断必须有理由、原文引句和可定位证据；引句校验通过仍只是未复核推断。[agent-review.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/core/agent-review.mjs)
- 人工复核决策保存处理人、依据、时间、来源和可替代关系，是系统内最可靠的确认凭证。[review-decisions.mjs](file:///home/lewis/coding/dsh-tender-intelligence/src/core/review-decisions.mjs)
- 来源配置区分官方发布者、采购人平台、访问检查状态及 robots 限制；只有普通公开访问验证，没有证明官方开放 API、授权批量采集或商业平台替代率。[README.md](file:///home/lewis/coding/dsh-tender-intelligence/README.md)；[sources.yaml](file:///home/lewis/coding/dsh-tender-intelligence/config/examples/sources.yaml)
- Google 建议解释数据来源、使用范围、缺失数据的影响，并把解释绑定到用户动作；高影响场景应提示核查。其指南还建议 onboarding 就说明能力、限制、隐私与控制。[Explainability + Trust](https://pair.withgoogle.com/guidebook-v2/chapter/explainability-trust)
- Google 错误与优雅失败指南要求说明具体限制、给用户前进路径、在失败时交还控制，而不是制造死胡同。[Errors + Graceful Failure](https://pair.withgoogle.com/chapter/errors-failing)
- NN/G 的错误预防原则建议优先防止高代价错误、使用有帮助的默认值、支持撤销；确认框应具体、说明后果，并避免对常规操作反复打断。[10 Usability Heuristics](https://www.nngroup.com/articles/ten-usability-heuristics)；[Confirmation Dialogs](https://www.nngroup.com/articles/confirmation-dialog/)

### Inferences

**默认可见的最小信任组：**

1. **这是什么**：示例试跑或在线运行；时间范围；来源网站名称；是否联网。
2. **实际看了多少**：成功/失败原文数、来源失败原因、读取上限、是否可能漏掉附件或登录后内容。
3. **为什么展示这条**：用户可理解的业务方向 + 命中的原文句子；不是只给一个匹配分数。
4. **谁说的**：`公告原文`、`规范整理`、`AI 初步判断`、`人工已确认` 四种徽标；原文与推断不混写。
5. **还缺什么**：金额未公开、附件未读取、项目身份待核对、未评估投标可行性等明确缺口。
6. **谁能改**：当前处理人、处理时间、依据；提供“纠正 / 恢复 / 重新判断”，不覆盖旧决策。

**按需展开的技术证据：**

- 原文 URL、最终 URL、快照采集时间、快照 SHA-256、解析器版本。
- 配置哈希与业务范围版本；主界面显示“本次设置版本”，技术详情显示哈希。
- 来源访问检查时间和限制；不能把“公开可访问”扩写为“已授权批量采集”。
- 运行 ID、失败分类、耗时、导出记录与输出状态。
- 如未来展示置信度，用“较可能 / 不确定”等类别并绑定动作，优先于无解释的百分比；先测试是否提升判断质量。

**错误与确认文案：**

- 在线来源失败：`南方电网这次没有读取成功，因此本次结果不包含该来源；你可以重试或只用已成功来源查看。`
- 无模型：`已按关注词完成初筛；AI 业务复核未执行，以下均为待你判断的候选。`
- 金额缺失：`公告未公开金额，暂按未知处理。`
- 高风险确认：`确认后会把这条线索记为“与业务相关”，并保存你的名字、时间和依据；不会自动认定可以投标。`
- 常规操作如展开证据、查看未命中，不弹确认框；启用在线读取、应用新配置、正式导出、开启自动化才需要具体后果确认。

**首跑成功的最小验收标准：**

- 新用户无需阅读五类 YAML 或历史 Excel，即可完成一次示例试跑。
- 运行前能复述“去哪里找、关注什么、是否联网、这次不代表什么”。
- 运行后能区分失败、无新增、未命中、待判断；不会把候选称为已确认商机。
- 每条待判断线索能打开原文依据，并看到 AI/人工身份边界。
- 用户能在不理解 config hash、holdout、fixture replay 的情况下修正范围并再跑一次。
- 任何人工确认都有处理人、依据和时间，并可撤销或追加更正。

### Gaps

- 当前来源访问状态是工程审查标记，不是法律授权证明；UI 需要避免“已认证来源”这类误导措辞。[sources.yaml](file:///home/lewis/coding/dsh-tender-intelligence/config/examples/sources.yaml)
- 附件/OCR、完整合同履约覆盖和跨源复杂关联仍未完成，首用必须让用户知道这些覆盖缺口。[README.md](file:///home/lewis/coding/dsh-tender-intelligence/README.md)
- 尚无真实业务用户对证据卡、四标签和确认文案的测试数据；上述验收标准需要任务型可用性测试验证，不能当作已验证效果。
- 当前没有系统化的模型准确率、稳定性或成本结论，因此不能把任何模型自报信心或单次试跑结果包装成产品可信度证明。[STATUS.md](file:///home/lewis/coding/dsh-tender-intelligence/docs/STATUS.md)
