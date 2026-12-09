# P2 易用性设计规格：四步首次使用伴生页

- 状态：draft for review
- 日期：2026-12-09
- 目标版本：`0.1.1`（完成 P2 后发布，具体版本可在实施前调整）
- 调研依据：`reports/招投标插件易用性与配置界面调研.md`
- 产品事实：`PRODUCT.md`

## 1. 目标与用户

第一版优先服务业务人员：他们在 DSH Web 中工作，不理解 YAML、CLI、SQLite、配置哈希、评估 split 等概念。首版只完成一次“首次使用闭环”：

1. 理解用途并选择试跑方式。
2. 选择来源并描述业务范围。
3. 审阅并批准本次方案。
4. 运行一次，读懂结果和待办。

成功标准不是页面数量，而是业务用户无需阅读五类 YAML 或历史 Excel，即可完成一次示例试跑，并能区分失败、无新增、未命中、待判断和人工确认。

## 2. 已确认决策

- 主入口：最小原生 DSH 伴生页，注册在 DSH Plugins 页；P2 是此前“不建 Web UI”边界的受控例外。
- 配置范围：用户确认后保存为新的版本化业务范围，不做一次性临时输入。
- 对话式向导：作为解释、预填和补充入口，不是唯一配置档案。
- CLI：确定性应用、恢复、自动化测试和无模型兜底的参考实现。
- 只读 HTML：运行结果与复核留档，不作为权威配置编辑器。
- 原生伴生页技术 spike 失败时，降级为“对话向导 + 只读界面”；配置应用暂由 CLI/人工完成。

## 3. 必须先通过的技术 spike

在写正式界面前，必须用锁定版本 `@deepseek-ai/dsh@0.2.2-rc.5` 验证两件事：

1. **外置浏览器半包可构建、可安装、可加载**
   - 包声明 `dsh.client`、`exports["./client"]` 和所需模块请求。
   - 产物符合 DSH lazy-CJS 工厂格式。
   - 在全新隔离 profile 中从 `.tgz` 安装后，Plugins 页能挂载最小测试页。
2. **配置写操作有认证边界**
   - 找到并验证可供伴生页调用的认证 Host RPC/HTTP/WebSocket 通道。
   - 未认证、跨源和 CSRF 请求必须被拒绝。
   - 不得为了赶进度暴露无认证的自定义变更路由。

任一 spike 失败即触发降级路径，不发布变更型 GUI。 spike 证据保存到 `docs/evidence/`。

### Spike 结果（2026-12-09）

- 客户端 bundle：rc.5 真实启动图已识别并注册 `@local/dsh-p2-ui-spike`；lazy-CJS factory 和 `plugins.item` 插槽注册通过 mock Cordis 验证。
- 完整 Plugins 页挂载：已由用户复验。用户重启 3081、刷新 Plugins 页并确认“招投标助手”测试卡可见；随后临时 spike 已从 `tender-web` 移除。
- 认证写通道：通过。自定义 exact route 复用 `ctx.connection.requestRejection`；未认证 401、跨源 403、缺少自定义头 400、认证 GET/POST 200。
- 临时 3083 进程已停止，用户 `tender-web` 进程未动。
- 证据：`docs/evidence/p2-ui-spike.json`。

结论：两个 P2 GUI spike 门禁均已满足，可以进入核心契约实施和最小伴生页开发。

## 4. 核心能力：配置提案、应用与回滚

### 4.1 数据模型

新增不可变配置版本目录：

```text
<config-root>/
  versions/
    <version-id>/
      sources.yaml
      target-profiles.yaml
      output-profiles.yaml
      tasks.yaml
      rule-pack.yaml
      proposal.json
  audit/
    <change-id>.json
```

`proposal.json` 至少包含：

- `proposalId`、`baseVersionId`、`targetVersionId`
- 操作者、审批者、创建时间、批准时间
- 业务语言摘要
- 结构化差异：当前值、建议值、原因、来源、AI 推断/人工确认标记
- 校验结果与告警
- 回滚来源

### 4.2 状态机

`draft → validated → pending_approval → approved → applied`

失败状态：`validation_failed`、`apply_failed`、`superseded`。

- 草稿可自动保存，但不会激活。
- 只有明确批准后才能应用。
- 应用前必须校验 base revision，过期提案拒绝静默覆盖。
- 应用时先写完整新版本目录并校验，再通过 DSH 的 revisioned 配置变更把 `configDir` 指向新版本。
- Phase 1 的 CLI 参考实现使用 `<store>/current` 符号链接作为原子切换点；GUI 阶段通过认证 Host 接口切换同一指针。
- 失败时保留旧配置和旧版本；回滚生成新版本，不删除历史。

### 4.3 确定性核心 API

建议新增 `src/core/config-proposals.mjs`：

- `createConfigProposal(...)`
- `validateConfigProposal(...)`
- `applyConfigProposal(...)`
- `rollbackConfigProposal(...)`

约束：

- 不依赖模型即可工作。
- 所有写入原子化，保留旧版本。
- 正式 Source、Target Profile、Rule Pack 的批准必须来自人，不能来自 Agent。
- 未知字段保持未知，不用猜测值补齐。

## 5. 核心能力：人工决策写回线索状态

当前 `review-decide` 只更新 ReviewItem，不产生 `confirmed_relevant`。P2 必须补齐领域契约：

| 人工动作 | ReviewItem | MatchResult | 说明 |
|---|---|---|---|
| 确认与业务相关 | resolved | `confirmed_relevant` | 只确认相关性，不确认金额、可投标性或商业价值 |
| 暂不考虑 | resolved/dismissed | `human_excluded` | 保留原文和理由，可恢复 |
| 信息有误，需要核对 | open | `needs_human_review` | 不把信息问题当作不相关 |
| 重新打开 | open | 恢复为待判断状态 | 追加决策，不覆盖历史 |

要求：

- 处理人必须来自认证身份或显式人工输入，不能由 Agent 代填。
- 每次决策保存理由、时间、处理人和前序决策关系。
- 事务内更新 ReviewItem、MatchResult 和审计记录；`match_run_results` 保持不可变，不被人工决策改写。
- Agent 判断始终保持 `agent_inferred`，不得自动变成人工确认。
- 修改 `docs/architecture/domain-model.md` 和新增/更新 ADR 后再实现。

## 6. 四步界面流程

### 步骤 1：开始

- 标题：找到值得你跟进的招标线索。
- 说明：从选择的公开来源按业务范围筛选项目，保留原文依据；AI 只做初步判断，是否相关由人确认。
- 主按钮：用示例试跑。
- 次按钮：小范围在线试跑。
- 首屏不出现 taskId、YAML、config hash、holdout、replay、adapter、schema。

### 步骤 2：来源与范围

- 来源用网站名称、覆盖类型、访问状态卡片呈现。
- 只要求一句业务介绍；生成可编辑的“关注方向 / 关心话题 / 暂不考虑”。
- 地区、阶段、金额未回答时显示“不限”或“未知”，不编造。
- 在线试跑时逐项选择来源，明确读取上限，不默认全选。

### 步骤 3：确认本次方案

用业务语言展示：

- 去哪里找
- 关注什么
- 这次最多看多少
- 产出什么
- 是否联网
- 哪些内容不会做

按钮：按这个方案试跑。任何配置变化先形成提案，批准后保存为新配置版本。

### 步骤 4：运行与结果

分为两块：

**本次运行情况**

- 试跑完成 / 部分来源失败 / 试跑失败 / 已中断。
- 成功读取原文数、失败数、新增线索数、已有记录未重复加入数。
- 示例试跑明确标注“不是最新在线信息”。

**线索处理情况**

- 待你判断
- AI 认为相关，待你确认
- 规则初筛暂不考虑
- AI 建议暂不考虑
- 本次未命中关注范围
- 人工已确认相关（仅在补齐状态闭环后显示）

单条线索卡显示：项目/标包名称、当前状态、为什么展示、可展开原文依据、来源、发布时间、金额是否公开，以及“确认相关 / 暂不考虑 / 信息有误”三个动作。

## 7. 术语与文案规范

| 技术术语 | 业务界面 |
|---|---|
| Source Registry / Source | 信息来源 / 网站 |
| Target Profile | 业务范围 |
| modules | 关注方向 |
| Rule Pack | 判断与检查规范 |
| fixture replay | 用已保存的公开公告示例试跑 |
| snapshot | 原文存档 |
| evidence / quote | 原文依据 |
| semantic review | 业务相关性复核 |
| agent_inferred | AI 初步判断，未经人工确认 |
| human_confirmed | 人工已确认 |
| needs_semantic_review | 待你判断 |
| needs_human_review | 需要你确认 |
| no_profile_match | 本次未命中关注范围 |
| config hash | 设置版本 |
| run ID | 本次运行（ID 进详情） |
| holdout / dev | 首用界面隐藏 |

错误文案统一为“问题 + 影响 + 恢复动作”。状态不能只靠颜色表达。

## 8. 页面与交互范围

P2 伴生页只包含：

- Plugins 页入口卡片。
- 四步首次使用向导。
- 配置提案预览与批准。
- 运行结果与待办列表。
- 单条线索原文依据查看。

P2 不做：

- 完整配置 CRUD。
- 任意新来源接入。
- Rule Pack 可视化编辑器。
- 历史 Excel 导入。
- 正式导出流程。
- 定时任务、外部通知、多用户审批流。
- 商业价值评分、准确率评估。
- 富交互 tool card。
- 独立公开网站。

## 9. 降级方案

如果原生伴生页 spike 失败：

1. 保留四步业务旅程。
2. 用 DSH `ask_user_question` 实现对话式向导。
3. 配置提案由确定性核心服务生成，应用通过 CLI 或人工完成。
4. 运行结果生成只读 HTML，通过文件/预览入口查看。
5. 明确提示“当前为引导模式，配置应用需要人工完成”。

## 10. 验收标准

- 业务用户从 DSH Plugins 页进入，无需阅读五类 YAML 或历史 Excel 即可完成示例试跑。
- 四步可返回修改，可选问题可跳过。
- 模型不可用不阻塞示例试跑；明确提示 AI 复核未执行。
- 在线来源逐项选择、显式确认、遵守读取上限；不登录、不绕过验证码、不创建调度或通知。
- 配置提案校验后原子生成新版本；记录操作者、审批者、时间、差异和来源；失败不覆盖旧配置；可回滚。
- 未认证、跨源、CSRF 请求被拒绝；不存在未受保护的变更路由。
- “确认相关”写入 `confirmed_relevant` 并保存处理人、依据、时间；Agent 判断不会自动变成人工确认。
- 失败、无新增、未命中、待判断分别展示；未知金额不为 0；不显示准确率或“已确认可投标”。
- 每条待判断线索可展开原文依据，并区分公告原文、规范整理、AI 推断和人工确认。
- 键盘可完成向导；状态不只靠颜色；错误保留输入并给出恢复动作。
- 在锁定的 DSH `0.2.2-rc.5` 上完成真实构建、安装、加载和运行；`npm test` 与 `npm run check` 通过。

## 11. 开放决策

- 认证 Host 写通道的具体 API 由 spike 决定。
- 外置 lazy-CJS 构建链需要选定工具并验证。
- 配置版本保留期限、回滚粒度和审批人身份来源需在实施前确定。
- 在线默认读取上限需根据实测和用户测试调整，当前示例值不作为最佳实践结论。
- 四步文案和术语需做小规模业务用户任务测试后定稿。

## 12. Phase 1 实施状态（2026-12-09）

- 配置store、提案/审批/回滚、业务向导和 CLI 命令已实现。
- 人工决策到 MatchResult 的状态闭环已实现，`match_run_results` 保持不可变。
- 新增测试覆盖配置版本、审批冲突、回滚、管道输入、人工状态映射和旧决策兼容。
- `npm run check`：81/81。
- 下一步：Phase 2 最小原生伴生页，仅消费 Phase 1 核心 API，不另写配置逻辑。

## 13. Phase 2 实施状态（2026-12-09）

- 最小原生伴生页已实现：四步向导、配置提案预览/批准、示例与在线试跑、结果与原文依据、人工决策。
- 认证 Host API 和客户端启动图已在隔离 profile 真实验证；证据：`docs/evidence/p2-companion-runtime.json`。
- `npm run check`：89/89。
- 剩余门禁：用户已认证 Plugins 页的完整四步交互已复验；证据：`docs/evidence/p2-companion-live.json`。
- 下一步：发布 `0.1.1`。示例试跑写入 live 数据目录的记录已按用户要求清理，人工确认保留。
