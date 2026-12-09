# 验证与验收

更新：2026-12-09

## 自动测试

```bash
npm test
npm run check
```

默认结果：212 通过、4 个可选 Excel 集成测试跳过（共 216 项）；显式设置 `TI_LEGACY_EXCEL_TEMPLATE`、`TI_LEGACY_MANUAL_WORKBOOK` 和 `TI_PYTHON` 后 Excel 集成测试也通过，包校验通过。

`npm run probes` 另有 6 项确定性安全负例：YAML alias bomb、超大 YAML/Excel 导入、Excel preview id 路径穿越、表格公式注入、快照导入的域外主机/超大响应、人工决策文本的 SQL 参数化。`npm run verify:spec` 检查 9 个迁移、12 个领域定义、20 个工具签名、配置示例和 5 个公开 fixture 哈希。`npm run check` 会同时执行单元测试、探针、规格检查和真实打包校验。

覆盖范围：

- 配置校验、版本、审计、冲突检测和回滚。
- 来源访问策略、robots、快照哈希和请求限制。
- 项目、轮次、标包、公告、投标、授标和合同模型。
- 阶段分类、单调推进、乱序补挂、重新招标和合并树汇总。
- 多画像、字典、确定性筛查和重新匹配。
- 项目筛选、中文全文搜索、详情和导出。
- Agent 预算、trace、原文归属、逐字段 quote 和聚合站拒绝。
- DSH 工具 lossless JSON、认证 API 和租约恢复。
- Schema v1→v9 迁移、备份、失败回滚和中断恢复。
- 子 Agent 预算预留、并发上限、用量回收、缺失用量、截止拒绝、失败分类和派发记录哈希。
- 画像提案待批准、快照上传的来源/域名/大小校验、YAML 差异预览与版本冲突、Excel canonical 预览与确认。
- 人工决策通道分级：页面写 `web_ui` + `agent_capable_channel`；只有本地 TTY + 确认码写 `verified_human`；Agent 通道被拒绝；旧决策保持 `unknown`/`unverified`。
- 角色隔离：三个子预设都挂载 `mode` 守卫；allowlist 只允许 `structured_output`；`bash`/文件/网络/再派发/tender 业务工具被拒绝；角色模式不注册业务工具；缺 `skills` 服务不影响守卫挂载。
- 检索幂等：相同 `requestKey` 返回同一 `searchId`/`runId`，不新建运行；完成写回执；非法 key 在创建运行前拒绝；页面重复提交只创建一次 DSH Session。
- 迁移：v5→v9 自动备份并保留旧搜索行；`review_decisions`、`agent_search_runs` 与交付物三表存在。
- 交付物：版本追加、内容哈希、引用保存、`client_ready` 预检；缺失引用、未处理复核、缺少 `verified_human` 会阻塞。
- 覆盖：来源/运行/业务对象/证据/复核/Agent 用量/字段缺口/失败分类；准确率固定 `not_evaluated`，成本无账单依据时 `unknown/null`。

## 真实 DSH Agent

在隔离 DSH `0.2.2-rc.5` 环境中，使用真实模型完成：

```text
tender_search_start
→ tender_search_source
→ tender_fetch_page
→ tender_submit_extraction
→ tender_search_finish
```

结果：

- 模型请求 5/8，1 次搜索、1 次详情。
- 生成 1 条 Notice，阶段来源为 `agent`。
- 生成 1 条 Evidence，类型为 `agent_inferred`，状态为 `quote_verified`。
- trace 为 `plan → search → fetch → ingest`。
- 搜索与运行状态为 `completed`，租约已释放。

该验证证明真实调用链路可行，不代表模型长期稳定性或业务准确率。

## 真实 DSH Agent：多子 Agent 编排

在隔离 DSH `0.2.2-rc.5` 环境中，由页面任务启动一次真实检索，主 Agent 调用 `tender_run_query`：

```text
tender_search_start
→ tender_run_query × 4（分诊 → 抓取 → 抽取 → 提交 → 复核）
→ tender_search_finish
```

结果：

- 子 Agent 派发 10 次：分诊 1、抽取 5、复核 4，全部 `completed`；无缺失用量。
- 入库 2 条公告、2 个项目、29 条证据，生成 5 条复核记录。
- 有一次页面因 `procurementMethod` 的 value 不是 quote 子串被确定性校验拒绝，运行以 `completed_with_errors` 结束；失败没有被静默丢弃。
- 历史运行中出现过抽取或复核达到输出上限、结构化输出非法 JSON；前者通过校准上限解决，后者重试一次后成功。
- 隔离浏览器验收覆盖 0.2.0 新页面段落：子 Agent 预算卡片、按角色派发与用量、未复核提示（有失败复核时显示，全部完成时不显示）、390px 移动端无横向溢出、深浅色截图，JS console error 为 0。
- 部署后的 3081 页面同样显示子 Agent 预算卡片；线上库无检索运行，派发明细以隔离实例的真实数据验收。
- 页面导入验收：真实 HTML 文件上传生成 1 条公告、1 个项目、1 个标包和 10 条证据；YAML 预览后生成新配置版本；Excel 工作簿预览后导入为未验证记录，console error 为 0。

该验证只证明编排链路和确定性校验有效，不构成业务准确率结论。

## 隔离 headless profile 组合验证

在临时 `DSH_HOME`、headless 基础 profile、DSH `0.2.2-rc.5` 中安装本地插件并执行一次无模型任务：

- 不加 `cordis.registry.patch.yml`：4 个 `preset-tender-*` 均为 `pending (waiting for service: agentPresets)`。
- 加 `--patch .../cordis.registry.patch.yml`：不再出现 pending 警告，启动只因临时 profile 未配置模型凭证停在 `MISSING_CREDENTIAL`。

该验证证明 headless 安装必须补注册表 overlay；不代表有凭证时模型调用已通过。

## 浏览器验收

隔离浏览器环境完成以下验证：

- 首次使用向导、来源管理、业务画像、项目库和 Agent 检索页面。
- 来源保存、启用门禁、版本回滚和候选转换。
- 画像字段、字典、重新匹配和筛选。
- 项目详情、合并/拆分、跟踪状态和导出。
- Agent 任务 queued 响应、Session/Search/Run ID、trace 和项目补充调查预填。
- 预算保存、非法值拒绝和版本冲突。
- 深浅色主题、390px 移动端、JS console error 0。
- 本轮新增“交付物与覆盖”页签：隔离临时 web profile 中加载覆盖面板（2 个项目、77/77 证据）、通过页面 API 保存并列出交付物；390px 下 `documentWidth=390` 无横向溢出，深色主题令牌生效，console error 0。证据截图保存在本地忽略目录，不进入发布包。

浏览器中的 `queued` 只验证任务已进入 Session，不冒充模型执行完成。

## 评估口径

- 自动测试数量是工程验证，不是业务准确率。
- 独立人工评估集为空，准确率、精确率、召回率保持 `not_evaluated`。
- Token 预算按文本长度估算，不是供应商账单。
- 公开 fixture 的哈希验证不代表本次在线访问成功。
