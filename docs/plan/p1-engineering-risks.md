# P1 工程风险清单

- 版本目标：`0.1.0-poc.2`
- 基线：`0.1.0-poc.1`，`npm run check` 30/30 通过（2026-12-09 重跑）
- 范围：只做工程化收尾和评估框架；不做业务裁决，不启用正式 legacy 导入，不安装永久调度。
- 环境约束：迁移与复验只在副本或隔离 DSH profile 中进行，不修改 `tender-web` 正式库。

| # | 风险 | 代码依据 | 后果 | 处置 | 验收测试 |
|---|---|---|---|---|---|
| R1 | 无真实迁移 | `store.mjs` 每次执行 `CREATE IF NOT EXISTS` 后无条件写 `user_version` | 改表后旧库被标为新版本但缺列；升级前无备份 | 迁移按版本逐步执行，每步在一个事务内；`user_version` 只由迁移步骤推进；升级前 `VACUUM INTO` 备份；新于代码的库拒绝打开（已有） | 用 v1 库 fixture 打开后数据保留、版本推进；迁移中途失败则回滚且版本不变；备份文件存在且可打开 |
| R2 | 中断后运行永远 `running` | `startRun`/`finishRun` 之间无兜底 | 状态误导，评估与查询失真 | 增加 `heartbeat_at`/`owner_pid`；启动时将超时或属主已不存在的运行标为 `interrupted`；`try/finally` 收尾 | 子进程中途 `SIGKILL` 后再运行：旧运行为 `interrupted`，新运行完成，业务记录不重复 |
| R3 | 同任务可并发 | 无锁 | 重复写入、竞争 | 每任务一个 DB 租约行（带过期时间）；占用时返回 `TASK_LOCKED`，不排队 | 两个并发运行，只有一个获得租约；租约过期后可被接管 |
| R4 | 快照先写后验、复用不复验 | `writeSnapshot` | 损坏快照被永久复用 | 写前校验哈希；复用已存在文件前重算哈希，不一致则报 `SNAPSHOT_CORRUPT` 并进入复核，不覆盖原文件 | 篡改快照文件后重跑报错且原文件保留 |
| R5 | 原子写无 fsync | `atomicWriteSync` | 断电后空/截断文件 | 临时文件 fsync → rename → 目录 fsync；临时名加随机后缀 | 单测覆盖写入与失败清理（断电无法真实模拟，标注为未实测） |
| R6 | 配置校验零散 | `config.mjs` 手写 assert | 错配置到运行时才暴露 | 声明式校验（不新增依赖，内置小型校验器）：必填、类型、枚举、跨文件引用、重复 ID、未知字段告警；错误带文件与路径 | 每类错误一个反例 fixture（标记 synthetic） |
| R7 | 可观测性不足 | `runner` 只有汇总；`collection_run_sources` 仅在线路径写入 | 无法区分获取/解析/业务失败，无耗时/成本 | 统一 `RunMetrics`：每来源 fetch/parse/ingest 计数、失败分类、耗时；模型/搜索预算与实际用量仅在可得时记录，否则 `unknown`；fixture 回放也写来源行 | 各失败类型分别计数；成本字段在无数据时为 `null` 且 `basis:"unavailable"` |
| R8 | lossless JSON 只修了两个工具 | `plugin/index.mjs` 6 个工具 | 其他工具可能输出 `undefined`/丢字段 | 全部工具统一通过一个序列化函数输出；BigInt/Date/undefined 有明确规则 | 对 6 个工具逐一断言 `JSON.parse(output)` 深等于核心返回值 |
| R9 | 人工确认无记录要素 | `review_items` 仅 status | 人工与 Agent 判断混淆 | 新增 `review_decisions` 追加式表：决策人、决策、依据、时间、撤销关系；`review_items.status` 由最新有效决策派生；Agent 不能写入此表 | 记录、撤销、再决策可追溯；Agent 路径写入被拒 |
| R10 | 包与文档一致性 | `files` 含 `docs/`、`fixtures/public/` | 带入不应发布内容或版本不一致 | `verify-package` 检查版本号一致、禁止路径（`.runtime/`、`business-input/`、凭据模式）、必需文件存在 | 打包后检查通过；从 `.tgz` 安装到隔离 profile 复验 6 个工具与 Skill |

## 实施状态（2026-12-09）

- R1–R10：已实现并通过自动化测试；真实 v1/v2 数据库副本迁移已验证；`0.1.0-poc.2` 已从 `.tgz` 安装到全新隔离 DSH profile，6 个工具与 Skill 复验通过。
- 未验证：真实断电、生产长期稳定性、模型 token 与实际账单。

## 明确不做

- 不评估现有候选的业务相关性，不修改正式画像/规则/来源启用状态。
- 不停止用户的 DSH 进程，不迁移 `tender-web` 正式库（用户升级时由新版本迁移自动备份）。
- 不估算成本；不得把测试数量当准确率。
