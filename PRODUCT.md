# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

招投标情报分析人员、业务负责人和需要维护采集配置的技术人员。主要入口是 DeepSeek Harness Web，同时保留 CLI 和 Agent 工具。

## Product Purpose

把分散的公开招投标信息转化为可追溯、可筛选、可持续跟踪的项目情报，并明确区分原始事实、标准化结果、Agent 推断和人工确认。

## Positioning

一个通用的招投标情报工作台，而不是单站爬虫或 Excel 填写器。来源、画像、规则和输出均可配置；项目、轮次、标包、公告、投标、授标和合同保持独立。

## Operating Context

- 用户在 DSH Web 中管理来源、画像、项目库和 Agent 检索任务。
- 在线来源默认禁用，启用前需人工完成访问审核。
- 配置变更版本化，支持审计、冲突检测和回滚。
- Agent 只能在批准来源和预算范围内执行，不能自行启用来源或修改正式配置。

## Capabilities and Constraints

- 来源管理、多画像维护、项目库、阶段跟踪、人工复核、导出和 Agent 迭代检索。
- 原始快照不可变，关键字段绑定原文证据。
- 同一项目跨阶段只记录一次，阶段按标包汇总。
- 聚合站只提供线索，必须回溯原始发布页。
- 不绕过登录、验证码、付费墙或 robots。
- 不自动安装永久调度、发送外部通知或购买数据服务。
- 没有人工标签时不宣称准确率；没有账单依据时不宣称成本。

## Brand Commitments

- 产品名：DSH Tender Intelligence / dsh-tender-intelligence。
- 文案直接、克制、可理解，先给结论和下一步。
- 状态必须同时使用文字表达，不能只依赖颜色。

## Evidence on Hand

- `README.md`
- `docs/architecture/domain-model.md`
- `docs/adr/`
- `docs/maintenance.md`
- `docs/VALIDATION.md`
- `config/examples/`
- `fixtures/public/` 与 manifest
- `eval/`

## Product Principles

1. 证据优先：结论必须能回到原文。
2. 安全默认：不在线、不启用、不通知，除非用户明确批准。
3. 人机边界：Agent 推断不得伪装成人工确认。
4. 可恢复：失败、零结果、零新增和未命中分别报告。
5. 可扩展：新来源、画像、规则和输出通过配置演进，不改核心模型。

## Accessibility & Inclusion

- 支持键盘操作、清晰焦点和足够对比度。
- 重要状态同时提供文字标签。
- 桌面与移动端均可使用。
