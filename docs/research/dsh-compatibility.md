# DSH 实际兼容性报告（P0）

日期：2026-12-09  
结论范围：本机安装版本，不推断其他 Harness，也不以 GitHub master 代替本地运行时。

## 1. 环境与证据等级

- `@deepseek-ai/dsh@0.2.2-rc.5`，npm 全局安装。
- Node `v24.19.0`，满足包声明的 `>=24.9.0`。
- 本机另有 `/home/lewis/Workspace/deepseek-harness`，但 checkout 为 `dsh-v0.1.0-rc.7`，**不是本项目接口依据**。
- 实际包：`/home/lewis/.nvm/versions/node/v24.19.0/lib/node_modules/@deepseek-ai/dsh`。
- “已实测”指本次命令或真实运行时探针已执行；“源码核实”指读取该安装包源码/文档；“未验证”不得算作通过。

## 2. 已实测结果

| 能力 | 结果 | 本次证据与边界 |
|---|---|---|
| Profile / Bundle | 通过 | 在隔离 `DSH_HOME=$PROJECT/.runtime/dsh-home` 创建 `ti-p0`、`ti-web`；通过 `dsh plugin --profile ... add <本地目录>` 安装探针。未修改日常 `web` profile。 |
| 插件清单 | 通过 | `package.json.dsh.bundle.patch` 指向 `cordis.patch.yml`；`exports` 导出 Host 模块；`engines.dsh` 锁定 `>=0.2.2-rc.5 <0.3.0`。 |
| Tool 注册与执行 | 通过 | `ctx.tools.register()` 注册 raw JSON Schema 工具；通过真实 `ctx.tools.execute()` 执行 `ti_p0_echo`，得到 canonical value `{echo:"runtime-ok"}`，`isError=false`。不是仅调用本地函数。 |
| 原生 Hook | 通过 | `ctx.on('tools/pre-execute', ...)` 在上述真实工具执行中触发，并调用 `next()`。 |
| Skill | 通过 | `ctx.skills.register()` + `ctx.skills.get()` 成功。实测运行时注册需要字符串 `source`；首轮缺失会拒绝加载，补齐后通过。 |
| SQLite | 通过 | Node 内置 `node:sqlite` 的 `DatabaseSync` 建表、插入、查询成功，无需原生第三方依赖。 |
| Headless 非交互入口 | 部分通过 | CLI 语法、隔离 profile 启动、插件激活和致命错误非零退出均验证；因未注入 `DEEPSEEK_API_KEY`，最终退出码 1，模型任务没有完成。 |
| Schedule 管理 API | 通过（管理面） | 在有界 `ti-web` 进程中，以 `sessionController` 注入为前提，`ctx.schedule.create/list/view/edit(delete)` 成功；`schedule.json` 最终 `tasks={}`。测试进程随后停止。 |
| Schedule 持久化 | 通过（任务记录） | 原生存储位于 `<DSH_HOME>/storages/schedule.json`，领域版本 2；探针删除后无遗留任务。 |

原始探针代码：`experiments/dsh-p0-probe/`。  
脱敏运行证据：`docs/evidence/dsh-p0-probe.json`、`docs/evidence/dsh-p0-schedule.json`。

## 3. 源码核实的接口边界

### 3.1 插件与工具

- Profile 由有序 bundle patch、profile patch、home patch、`--patch` 依次组合；home patch 不是完全隔离的一部分，因此本测试使用独立 `DSH_HOME`。
- `defineTool` 是第一方类型化辅助方式；raw JSON Schema 工具也可注册。工具应返回 canonical JSON，而不是让程序解析自然语言。
- `tools/pre-execute` 适合可扩展门禁；`ctx.tools.guard()` 是单调拒绝；`tools/result` 用于只读观察。
- 长任务可使用 `ctx.jobs`，但其生命周期与 Schedule 不同，不能互相冒充。

### 3.2 Skill、子 Agent 与模型

- 项目 Skill 根包括 `.dsh/skills`、`.agents/skills`，也可通过 `ctx.skills.register()` 贡献运行时 Skill。
- `ctx.subagents` 和 `ctx.llm` 在 headless profile 中存在；spawn provider 支持独立上下文、`agentPreset` 和 object-rooted `outputSchema`。
- 角色 preset 单独使用并不足以移除宿主工具；权限还需组合裁剪和 guard。
- `outputSchema` 不保证一定产生 `structured`，调用方必须有校验、修复和失败路径。

### 3.3 Schedule 的真实语义

- 原生 Schedule 支持 `after/at/every/daily/weekly/cron/rrule`，有持久任务与管理 API。
- Headless 默认组合中 `ctx.schedule=false`；Web 组合提供 Schedule 和自动化任务页面。
- Schedule 向 Session 投递 prompt；回执只证明收件箱持久化，**不证明模型或业务任务完成**。
- 宿主必须运行；停机即停止投递；恢复只追赶最近一次到期重复任务；跨存储提交可能重复投递。
- 新 Session 目标要求宿主具备 Session 创建能力。探针中必须等待/声明 `sessionController`，否则创建返回 `invalid_rule`。

## 4. 未验证或受阻项目

| 项目 | 状态 | 解除条件 |
|---|---|---|
| 真实模型调用 | 未执行；当前 shell 无 `DEEPSEEK_API_KEY` | 用户在目标隔离 profile 环境安全注入凭证后重跑，不把凭证写仓库或日志。 |
| 子 Agent 实际启动、结构化输出、权限与取消 | 未执行 | 同上；另需独立正负例。 |
| `ctx.web.search/fetch` 的 DSH 内实际调用 | 未执行 | 配置检索凭证与 quota 后实测；普通公开 HTTP 抓取不等同于该能力已验证。 |
| Schedule 到期投递及模型完成 | 未执行，且不需要为管理面结论伪造通过 | 有凭证、显式批准的有界实验中验证；业务成功仍以插件 `collection_runs` 为准。 |
| GUI 人工复核交互 | 未验证 | POC 先使用文件/CLI 复核队列，不把 Web UI 当前置条件。 |

## 5. 实现决策

1. 锁定 Node 24 + DSH `0.2.2-rc.5`；升级必须重跑探针。
2. 核心领域与采集逻辑保持独立 Node 模块，DSH 插件只作适配层；同时提供可测试的本地 CLI。
3. 权威业务数据使用插件自持 SQLite 和内容寻址快照，不依赖 Session 或 `ctx.storageDomain`。
4. 确定性采集由 CLI + 自有运行记录负责；外部 systemd/cron 只触发非交互进程。DSH Schedule 仅作可选的 Agent 分析提醒，不作权威执行器。
5. Agent 搜索、复杂语义筛选和复杂标包解析通过受约束 Skill/子 Agent 补充；模型不可用不得影响已下载快照的重放、精确去重和确定性导出。

## 6. 正式插件与发布包复验（2026-12-09 后续）

- 从源码目录安装正式 `dsh-tender-intelligence` 后，通过真实 `ctx.tools.execute` 调用 `tender_run`：2 文档、2 项目、2 公告、13 标包，`isError=false`，运行时 Skill 加载成功。
- 第二次真实 DSH 工具执行的项目/公告/标包新增均为 0，证明宿主路径同样幂等。
- 使用 `npm pack` 生成 `.tgz`，再安装到另一个隔离 `ti-packaged` profile；安装目录不是软链，`fixtures/public/manifest.json` 与 `tools/legacy_excel.py` 均存在，随后工具执行和 Skill 加载再次成功。
- `npm run check` 补丁版本最终 30/30 通过。并行 Excel 测试曾发现读取副本同名竞争，已改为进程唯一临时文件 + 校验后原子替换并复验。
- 真实用户对话发现 `tender_sources` 和 `tender_review_list` 的可选 `undefined` 字段违反 DSH lossless JSON 契约；已改为显式 `null` 和移除内部字段，并新增工具输出回归测试。
- 真实在线结果见 `docs/evidence/live-online-summary.json`；打包证据见 `docs/evidence/dsh-packaged-runtime.json`。
