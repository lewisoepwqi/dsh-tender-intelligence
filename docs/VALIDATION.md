# 验证与验收

更新：2026-12-09

## 自动测试

```bash
npm test
npm run check
```

默认结果：164 通过、3 个可选 Excel 集成测试跳过；显式设置 `TI_LEGACY_EXCEL_TEMPLATE`、`TI_LEGACY_MANUAL_WORKBOOK` 和 `TI_PYTHON` 后 167/167 通过，包校验通过。

覆盖范围：

- 配置校验、版本、审计、冲突检测和回滚。
- 来源访问策略、robots、快照哈希和请求限制。
- 项目、轮次、标包、公告、投标、授标和合同模型。
- 阶段分类、单调推进、乱序补挂、重新招标和合并树汇总。
- 多画像、字典、确定性筛查和重新匹配。
- 项目筛选、中文全文搜索、详情和导出。
- Agent 预算、trace、原文归属、逐字段 quote 和聚合站拒绝。
- DSH 工具 lossless JSON、认证 API 和租约恢复。
- Schema v1→v5 迁移、备份、失败回滚和中断恢复。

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

## 浏览器验收

隔离浏览器环境完成以下验证：

- 首次使用向导、来源管理、业务画像、项目库和 Agent 检索页面。
- 来源保存、启用门禁、版本回滚和候选转换。
- 画像字段、字典、重新匹配和筛选。
- 项目详情、合并/拆分、跟踪状态和导出。
- Agent 任务 queued 响应、Session/Search/Run ID、trace 和项目补充调查预填。
- 预算保存、非法值拒绝和版本冲突。
- 深浅色主题、390px 移动端、JS console error 0。

浏览器中的 `queued` 只验证任务已进入 Session，不冒充模型执行完成。

## 评估口径

- 自动测试数量是工程验证，不是业务准确率。
- 独立人工评估集为空，准确率、精确率、召回率保持 `not_evaluated`。
- Token 预算按文本长度估算，不是供应商账单。
- 公开 fixture 的哈希验证不代表本次在线访问成功。
