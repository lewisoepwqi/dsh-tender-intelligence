# 业务用户配置与首次运行体验调研

## 1. 何时使用对话式配置向导，何时使用独立设置页？

### Takeaway
对非技术业务用户，推荐“混合式”而不是二选一：用短对话式向导完成首次目标澄清、业务画像采集和候选配置生成；把结果落到可反复访问、可比较、可版本管理的视觉设置页。对话是低门槛入口，设置页应是配置的长期事实来源。

### Cited Findings
- **证据/研究**：NN/G 将 wizard 定义为按预设顺序分步采集信息、后续步骤可依赖前序回答的流程；它适合把复杂任务拆成较少字段的页面，使用户较少被无关信息淹没，并减少遗漏和提交错误。— [NN/G, Wizards: Definition and Design Recommendations，2017-06-25，2024-01-24 更新](https://www.nngroup.com/articles/wizards)
- **证据/研究**：同一指南同时列出 wizard 的代价：可能打断用户、模态框会遮挡完成配置所需的背景信息、限制用户控制权；因此 wizard 更适合新手或不常执行的任务，而不是所有编辑场景。— [NN/G, Wizards](https://www.nngroup.com/articles/wizards)
- **厂商指南**：Shopify Polaris 建议复杂表单使用带标题的分区；大型表单不要放进受限大小的模态框，而应使用独立页面，给商家足够空间填写。— [Shopify, Forms and saving](https://shopify.dev/docs/apps/design/user-experience/forms)
- **厂商指南**：Microsoft 的 Copilot 应用指南采用“conversation-first”，但明确区分轻量内联交互与较丰富的 side-by-side 工作区；内联模式不是迷你应用，预览、确认和简单操作适合内联，更深的工作流应进入扩展工作区。— [Microsoft Learn, User experience guidelines for MCP apps in declarative agents for Microsoft 365 Copilot](https://learn.microsoft.com/en-us/plugins/plugin-mcp-apps-ui-guidelines)
- **厂商指南**：Apple 建议推迟非必要设置和定制，提供合理默认值，让用户先开始使用；同时应最小化设置数量，避免询问可以从其他方式获得的信息。— [Apple HIG, Onboarding，2024-06-10 更新](https://developer.apple.com/design/human-interface-guidelines/onboarding.md)；[Apple HIG, Settings，2024-06-10 更新](https://developer.apple.com/design/human-interface-guidelines/settings.md)
- **研究/厂商指南**：NN/G 的 2025 年表单认知负荷文章建议用分支逻辑只显示相关字段，并在开始前说明预计耗时、所需材料、是否保存进度等要求。— [NN/G, Few Guesses, More Success: 4 Principles to Reduce Cognitive Load in Forms，2025-07-17](https://www.nngroup.com/articles/4-principles-reduce-cognitive-load)

### Inferences
- **建议/判断**：首次配置向导应围绕业务目标提问，而不是直接展示字段名。例如先问“你希望系统帮你找哪类项目？”“现在最头疼的是漏标、找资料还是整理名单？”，再生成结构化业务画像和规则草案。这能把用户的自然语言意图转换为设置页中的明确字段。— 依据 [NN/G, Wizards](https://www.nngroup.com/articles/wizards) 与 [NN/G, Few Guesses, More Success](https://www.nngroup.com/articles/4-principles-reduce-cognitive-load)
- **建议/判断**：设置页应承担三类长期任务：查看当前生效配置、修改单个参数、比较和回滚版本。若用户只需完成一次首次配置，向导足够；若配置会随业务变化反复调整，必须提供独立设置页。— 依据 [NN/G, Wizards](https://www.nngroup.com/articles/wizards)、[Shopify, Forms and saving](https://shopify.dev/docs/apps/design/user-experience/forms) 与 [Atlassian, Whiteboard history](https://support.atlassian.com/confluence-cloud/docs/whiteboard-history)
- **建议/判断**：不要做“聊天记录即配置”的纯对话模式。对话适合澄清和解释，但不适合作为唯一的配置档案、审计记录或回滚界面。— 依据 [Microsoft Learn, MCP apps UX guidelines](https://learn.microsoft.com/en-us/plugins/plugin-mcp-apps-ui-guidelines) 与 [NN/G, Wizards](https://www.nngroup.com/articles/wizards)
- **建议/判断**：向导应可跳过、可保存草稿，并在结束后提供“查看配置”“继续编辑”入口；设置页也可随时启动“重新引导”，但不应强迫老用户每次重复首次设置。— 依据 [Apple HIG, Onboarding](https://developer.apple.com/design/human-interface-guidelines/onboarding.md) 与 [Atlassian Design, Form usage](https://atlassian.design/components/form/usage)

### Gaps
- 未找到可靠的对照实验，直接比较“纯对话式 AI 配置向导”和“传统设置页”对非技术业务用户的完成率、错误率或焦虑影响。NN/G 的 wizard 研究是通用表单/交互指南，不是 AI SaaS 配置专项实验。
- 未找到针对招投标业务用户的中文交互研究；中文术语、采购角色差异和机构审批流程仍需本地用户测试验证。

## 2. 哪些模式能降低配置焦虑并防止静默错误？

### Takeaway
最有效的组合是：先说明过程和要求，再用合理默认值与渐进披露减少决策负担；把“草稿已保存”“尚未生效”“需要确认”明确呈现；提交前提供结构化复核，提交后提供撤销或版本回滚。关键不是多一个确认弹窗，而是让状态、影响和恢复路径始终可见。

### Cited Findings
- **研究/厂商指南**：NN/G 认为渐进披露应把高频、重要选项放在初始界面，把高级或罕用选项放到次级区域；按钮标签必须清楚说明点击后会出现什么，否则用户难以判断进阶入口。— [NN/G, Progressive Disclosure，2006-12-03，2022-07-15 更新](https://www.nngroup.com/articles/progressive-disclosure)
- **研究/厂商指南**：NN/G 2025 年建议在长流程开始前说明预计时间、所需材料、截止时间、尝试次数限制以及是否自动保存；清晰进度指示能帮助用户建立心理模型并判断剩余工作量。— [NN/G, Few Guesses, More Success](https://www.nngroup.com/articles/4-principles-reduce-cognitive-load)
- **厂商指南**：Apple 建议提供合理默认值，让大多数用户无需额外配置即可开始；设置页应避免询问系统已能检测的信息。— [Apple HIG, Onboarding](https://developer.apple.com/design/human-interface-guidelines/onboarding.md)；[Apple HIG, Settings](https://developer.apple.com/design/human-interface-guidelines/settings.md)
- **厂商指南**：Shopify 建议表单使用明确的保存/丢弃状态，并指出在 Shopify admin 的标准保存体验中，持续数据校验或自动保存与既有习惯不一致；其 Save Bar 文档要求保存失败时保留值、错误和保存栏。— [Shopify, Forms and saving](https://shopify.dev/docs/apps/design/user-experience/forms)；[Shopify, Save bar](https://shopify.dev/docs/api/app-home/latest/app-bridge-web-components/save-bar)
- **厂商指南**：Atlassian 建议刷新后保留表单数据、就近进行行内校验、用清晰说明预防错误；不要仅因必填项未填而禁用提交按钮，而应解释需要完成什么。— [Atlassian Design, Form usage](https://atlassian.design/components/form/usage)
- **政府设计系统/研究**：GOV.UK 要求校验失败时同时显示页面顶部错误摘要和字段旁错误信息，移动键盘焦点到摘要，链接到每个错误字段，并保持摘要与字段错误文案一致。— [GOV.UK Design System, Error summary](https://design-system.service.gov.uk/components/error-summary)
- **政府设计系统/研究**：GOV.UK 的错误消息应使用 Plain English、积极措辞、具体说明发生了什么以及如何修复；其验证模式要求保留用户已填写内容，避免用户重填。— [GOV.UK Design System, Error message](https://design-system.service.gov.uk/components/error-message)；[GOV.UK Design System, Recover from validation errors](https://design-system.service.gov.uk/patterns/validation)
- **标准**：WCAG 2.2 SC 3.3.4 要求对法律承诺、金融交易、修改或删除用户可控数据等场景，至少提供可逆、可检查并纠正、或最终提交前复核确认三种机制之一。— [W3C WAI, Understanding SC 3.3.4: Error Prevention](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html)
- **研究/厂商指南**：NN/G 建议只对严重后果或不可撤销动作使用确认对话框，明确说明后果，避免默认选中“是”；并尽可能提供撤销，因为确认对话框无法消除所有错误。— [NN/G, Confirmation Dialogs Can Prevent User Errors — If Not Overused，2018-02-18，2026-08-07 复审](https://www.nngroup.com/articles/confirmation-dialog)
- **厂商指南**：Material Design 3 建议在需要让用户修正选择时显示明确的“Undo”操作，例如归档后的提示条。— [Material Design 3, Snackbar guidelines](https://m3.material.io/components/snackbar/guidelines)

### Inferences
- **建议/判断**：把配置状态拆成至少五种可见状态：`草稿`、`待复核`、`已生效`、`已停用`、`失败/需处理`。不要用同一种绿色成功提示覆盖所有状态，否则用户会误以为“生成完成”等于“已经生效”。— 依据 [W3C WAI, Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) 与 [Microsoft Learn, MCP apps UX guidelines](https://learn.microsoft.com/en-us/plugins/plugin-mcp-apps-ui-guidelines)
- **建议/判断**：默认值应安全、可见、可修改。对可能发布、外发、覆盖或删除数据的配置，默认关闭或要求显式启用；默认值旁边用一句话说明影响，而不是只写“推荐”。— 依据 [Apple HIG, Onboarding](https://developer.apple.com/design/human-interface-guidelines/onboarding.md) 与 [Microsoft Fluent 2, Responsible AI](https://fluent2.microsoft.design/responsible-AI)
- **建议/判断**：可以自动保存“草稿”，但不要静默激活配置。保存草稿与应用配置应是两个动作，并在按钮和状态文案中区分。— 依据 [Shopify, Save bar](https://shopify.dev/docs/api/app-home/latest/app-bridge-web-components/save-bar) 与 [NN/G, Confirmation Dialogs](https://www.nngroup.com/articles/confirmation-dialog)
- **建议/判断**：提交前复核页应显示：将改变什么、影响哪些数据源/规则/输出、哪些是 AI 推断、哪些缺少证据、是否需要权限或可能产生费用（如有）。用户应能逐项修改、拒绝或返回，而不是只看到一个笼统的“确认”。— 依据 [GOV.UK, Check answers](https://design-system.service.gov.uk/patterns/check-answers) 与 [Microsoft Fluent 2, Responsible AI](https://fluent2.microsoft.design/responsible-AI)
- **建议/判断**：错误恢复应保留所有输入，并给出“修改此项”“重试”“撤销上次应用”“查看历史版本”等具体下一步；避免只显示“出错了”或丢失整份配置。— 依据 [GOV.UK, Recover from validation errors](https://design-system.service.gov.uk/patterns/validation) 与 [Atlassian Design, Form usage](https://atlassian.design/components/form/usage)
- **建议/判断**：对低频但影响大的配置变更，使用“预览差异 → 人工确认 → 应用 → 可回滚”的流程；对低风险、易撤销的小修改，直接应用并提供短时撤销，减少确认疲劳。— 依据 [NN/G, Confirmation Dialogs](https://www.nngroup.com/articles/confirmation-dialog)、[W3C WAI, Error Prevention](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html) 与 [Material Design 3, Snackbar](https://m3.material.io/components/snackbar/guidelines)

### Gaps
- 没有找到统一、可靠的“最佳确认次数”“向导最多几步”或“默认值数量”标准。具体长度应通过任务测试确定，而不是套用固定数值。
- Shopify 关于持续校验/自动保存的意见是其 admin 场景的惯例，不应被解读为所有 SaaS 都不应自动保存；草稿自动保存与配置自动激活需要分开评估。
- 未找到针对配置版本保留时长、审计字段和回滚粒度的通用行业规范。

## 3. AI 生成的配置应如何由人复核和确认？

### Takeaway
AI 生成的配置应作为“可审查的提案”，而不是静默生效的结果。复核界面要让用户看懂改动、来源、假设和影响，并能编辑、拒绝、重新生成和回滚；高影响配置必须由有权限的人明确批准。

### Cited Findings
- **厂商指南**：Fluent 2 的 Responsible AI 指南要求明确告知 AI 已启用、说明能力和限制、让用户验证来源和准确性、区分 AI 与非 AI 内容，并在 AI 输出前设置促进审慎思考的摩擦点。— [Microsoft Fluent 2, Responsible AI](https://fluent2.microsoft.design/responsible-AI)
- **厂商指南**：Fluent 2 的理想控制状态包括用户能停止、修改、编辑、确认、删除和撤销 AI 输入，调整输出，并有意义地批准 AI 生成的动作；设置及其影响应容易理解。— [Microsoft Fluent 2, Responsible AI](https://fluent2.microsoft.design/responsible-AI)
- **厂商指南**：Fluent 2 的内容工程指南要求不要夸大 AI 可靠性，不要暗示输出完整、权威或不会出错；应使用描述可观察行为的动词，并明确何时缺少数据、需要澄清或升级给人处理。— [Microsoft Fluent 2, Content engineering](https://fluent2.microsoft.design/content-engineering)
- **政府设计系统/研究**：GOV.UK 的“Check answers”模式在提交前展示答案并允许修改，认为这能提高信心，并给用户第二次发现和纠正错误的机会。— [GOV.UK Design System, Check answers](https://design-system.service.gov.uk/patterns/check-answers)
- **标准**：WCAG 的最终提交前复核机制要求用户能够查看、确认并修正信息；对修改用户可控数据等场景，这是防止不可逆错误的相关机制之一。— [W3C WAI, Understanding SC 3.3.4](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html)
- **研究/厂商指南**：NN/G 建议确认对话框说明具体后果，不要使用默认“是”，也不要对常规操作反复确认；不可撤销操作需要更明确的防止误触设计。— [NN/G, Confirmation Dialogs](https://www.nngroup.com/articles/confirmation-dialog)
- **产品文档示例**：Confluence 的版本历史会保留由人员和 agent 所做的更改；当 agent 代表某人操作时同时标识 agent 和该人，恢复旧版本会创建新版本而不是删除当前版本。— [Atlassian Support, Undo, redo, and version history in whiteboards](https://support.atlassian.com/confluence-cloud/docs/whiteboard-history)
- **厂商指南**：Shopify 的 Save Bar 明确支持保存、丢弃、丢弃确认和保存失败后保留现场，这些是配置恢复机制的具体组件示例。— [Shopify, Save bar](https://shopify.dev/docs/api/app-home/latest/app-bridge-web-components/save-bar)

### Inferences
- **建议/判断**：复核页应采用“结构化差异 + 业务语言摘要”，而不是展示原始 JSON 或让用户阅读整段聊天记录。每个变更组应包含：当前值、建议值、原因、来源/证据、AI 推断或人工确认标记、影响范围。— 依据 [GOV.UK, Check answers](https://design-system.service.gov.uk/patterns/check-answers) 与 [Microsoft Fluent 2, Responsible AI](https://fluent2.microsoft.design/responsible-AI)
- **建议/判断**：把“事实”“AI 推断”“人工确认”在视觉上分开。例如公告原文中的金额是来源事实；根据关键词推测的项目类别是 AI 推断；由业务负责人确认的类别是人工确认。三者不能混为一个“已完成”状态。— 依据 [Microsoft Fluent 2, Responsible AI](https://fluent2.microsoft.design/responsible-AI) 的 AI/非 AI 内容区分原则
- **建议/判断**：允许逐项接受、编辑和拒绝，并提供“全部接受”只作为便捷选项；高影响项不要被批量操作掩盖。最终按钮应写“应用这 6 项更改”或“批准并生效”，而不是含糊的“确定”。— 依据 [Microsoft Fluent 2, Responsible AI](https://fluent2.microsoft.design/responsible-AI) 与 [NN/G, Confirmation Dialogs](https://www.nngroup.com/articles/confirmation-dialog)
- **建议/判断**：每次应用记录版本号、时间、操作者、审批者、AI 提案标识、变更摘要和来源引用；提供“查看上一版本”“恢复为此版本”。恢复本身也应生成新版本，避免覆盖审计记录。— 依据 [Atlassian, Whiteboard history](https://support.atlassian.com/confluence-cloud/docs/whiteboard-history) 与 [W3C WAI, Error Prevention](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html)
- **建议/判断**：对 Source、Profile、RulePack 等会改变系统长期行为的对象，采用“提出提案 → 有权限的人批准 → 生效”的双角色流程；首次默认配置可以由 AI 生成，但应明确标为待确认。— 依据 [Microsoft Fluent 2, Responsible AI](https://fluent2.microsoft.design/responsible-AI) 的“有意义地批准 AI 动作”原则
- **建议/判断**：如果 AI 无法确认某个值，应显示“未知/待补充”，不要用空白、0 或猜测值代替。未知金额、缺失来源和未验证规则应阻止相关配置自动生效，或至少以醒目警告呈现。— 依据 [Microsoft Fluent 2, Content engineering](https://fluent2.microsoft.design/content-engineering) 的缺失数据与澄清原则

### Gaps
- Fluent 2 和 Microsoft Learn 提供了 AI 控制原则，但没有规定招投标配置所需的审批层级、版本保留期限或回滚粒度。
- Atlassian 的版本历史是具体产品实现示例，不是跨行业的配置审计规范；不能据此推断所有产品都应保留相同时长或采用相同恢复方式。
- 未找到可靠的实证研究，说明“逐项接受”与“整份确认”哪种更能减少 AI 配置中的静默错误；需要通过本产品的可用性测试比较。

## 4. 运行、状态和复核输出应采用哪些 Plain-English 与反馈模式？

### Takeaway
反馈应回答四个问题：发生了什么、现在是什么状态、对用户有什么影响、下一步能做什么。运行状态、复核结果和成功确认应使用不同模板；错误信息必须具体、可操作，并且不能只依赖颜色、图标或模型生成的文字来传达关键状态。

### Cited Findings
- **标准**：WCAG 2.2 SC 4.1.3 将成功/结果、等待、进度和错误等信息视为状态消息，要求这些状态能被辅助技术识别，而不必强行移动焦点；示例包括“Searching…”“18 results returned”“No results returned”。— [W3C WAI, Understanding SC 4.1.3: Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)
- **标准**：WCAG 要求输入错误用文字指出具体错误项目；如果知道修正建议，应提供建议，除非会损害安全性或目的。— [W3C WAI, Understanding SC 3.3.1: Error Identification](https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html)；[W3C WAI, Understanding SC 3.3.3: Error Suggestion](https://www.w3.org/WAI/WCAG22/Understanding/error-suggestion.html)
- **政府设计系统/研究**：GOV.UK 的错误摘要应把焦点移到摘要、链接到每个错误字段，并使用与字段旁一致的文案；错误消息应清楚说明发生了什么以及如何修复。— [GOV.UK Design System, Error summary](https://design-system.service.gov.uk/components/error-summary)；[GOV.UK Design System, Error message](https://design-system.service.gov.uk/components/error-message)
- **政府设计系统**：GOV.UK 的确认页用于让用户知道交易已完成，并说明接下来会发生什么、何时发生、联系方式、参考号和保存记录的方法。— [GOV.UK Design System, Confirmation pages](https://design-system.service.gov.uk/patterns/confirmation-pages)
- **厂商指南**：Microsoft Copilot 应用指南要求内联交互明确显示加载、禁用、成功确认和带恢复选项的错误状态，不能只依赖模型文字传达系统状态。— [Microsoft Learn, MCP apps UX guidelines](https://learn.microsoft.com/en-us/plugins/plugin-mcp-apps-ui-guidelines)
- **厂商指南**：Fluent 2 的 Wait UX 建议根据等待时长选择反馈：极短等待不显示闪烁指示器，较短等待可用 spinner，较长等待用进度条或说明文字；在 AI 聊天中应立即显示响应指示器以维持对话感。这些是 Fluent 的厂商建议，不是通用基准。— [Microsoft Fluent 2, Wait UX](https://fluent2.microsoft.design/wait-ux)
- **厂商指南**：Fluent 2 建议用准确、非拟人化的等待文案说明系统正在做什么，并让等待指示器可被辅助技术识别。— [Microsoft Fluent 2, Wait UX](https://fluent2.microsoft.design/wait-ux)
- **厂商指南**：Fluent 2 的内容工程指南建议避免“我理解你的感受”等拟人化表达，使用“分析报告并找出三个高风险发现”这类可观察行为描述；不要声称 AI 输出完整或不会出错。— [Microsoft Fluent 2, Content engineering](https://fluent2.microsoft.design/content-engineering)
- **政府内容指南**：GOV.UK 建议 UI 文案简短直接，把重要词语放在前面；验证错误通常无需“sorry”“please”，避免在用户压力大时使用幽默错误消息。— [GOV.UK Service Manual, Writing for user interfaces](https://www.gov.uk/service-manual/design/writing-for-user-interfaces)

### Inferences
- **建议/判断**：为三类输出建立固定模板，比让模型每次自由发挥更可靠。— 依据 [W3C WAI, Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)、[GOV.UK, Confirmation pages](https://design-system.service.gov.uk/patterns/confirmation-pages) 与 [Microsoft Learn, MCP apps UX guidelines](https://learn.microsoft.com/en-us/plugins/plugin-mcp-apps-ui-guidelines)
  - **运行状态**：`正在检查 3 个来源` → `已完成 2 个，1 个待重试` → `发现 12 条候选公告，其中 3 条需要复核`。只显示系统确实知道的数量；未知时写“正在统计”。
  - **复核输出**：按业务问题分组，如“可能漏掉的招标信息”“需要补充的客户资料”“建议调整的筛选条件”；每组显示来源证据、AI 推断、缺失信息和明确操作。
  - **应用确认**：`配置版本 v7 已生效`，接着列出更改摘要、影响范围、生效时间、查看方式、撤销/回滚入口和下一步建议。
- **建议/判断**：错误文案采用“问题 + 影响 + 恢复动作”结构。例如：“无法读取来源 A 的最新列表。现有配置未改变。你可以重试、选择其他来源，或查看上次成功记录。”不要只说“来源连接失败”。— 依据 [GOV.UK, Error message](https://design-system.service.gov.uk/components/error-message) 与 [Microsoft Learn, MCP apps UX guidelines](https://learn.microsoft.com/en-us/plugins/plugin-mcp-apps-ui-guidelines)
- **建议/判断**：状态不能只用颜色表达。配合文字、图标和可访问状态区域；关键错误使用可聚焦摘要，普通进度更新使用不打断当前操作的状态消息。— 依据 [W3C WAI, Error Identification](https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html) 与 [W3C WAI, Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)
- **建议/判断**：按钮使用具体动作和对象，如“预览变更”“应用 4 项更改”“恢复版本 v6”“重新检查失败来源”，避免“确定”“继续”“处理一下”等模糊标签。— 依据 [NN/G, Confirmation Dialogs](https://www.nngroup.com/articles/confirmation-dialog) 与 [GOV.UK, Confirmation pages](https://design-system.service.gov.uk/patterns/confirmation-pages)
- **建议/判断**：AI 文案应保持克制和专业，不用情感认同、庆祝或过度保证。可以友好，但应优先让用户准确理解系统状态和风险。— 依据 [Microsoft Fluent 2, Content engineering](https://fluent2.microsoft.design/content-engineering) 与 [GOV.UK Service Manual, Writing for user interfaces](https://www.gov.uk/service-manual/design/writing-for-user-interfaces)
- **建议/判断**：在复核界面中提供“为什么这样建议”的简短解释和来源链接，但不要用长篇思维过程替代可检查的证据。— 依据 [Microsoft Fluent 2, Responsible AI](https://fluent2.microsoft.design/responsible-AI)

### Gaps
- 未找到针对“AI 配置运行状态”输出的统一文案标准；上述模板是基于状态消息、错误恢复和确认页原则综合出的建议，需要真实用户测试。
- Fluent 的等待时长阈值属于厂商设计建议，不能当作普适性能基准；本产品应依据实际等待分布和用户测试调整。
- 未找到中英文混用的招投标术语表或 Plain English 中文等价规范，需要结合业务角色建立受控文案和术语库。
