# ADR-0009：子 Agent 角色隔离采用 preset + restrict + allowlist 三层

- 状态：accepted
- 日期：2026-12-09
- 相关：ADR-0003（迁移与租约）、ADR-0007（子 Agent 编排）、`docs/design/subagent-orchestration.md`

## 背景

本机 DSH `0.2.2-rc.5` 的 `dsh-tool-subagent` 已移除 `persona` / `toolFilter` 配置，子 Agent 只能通过 `agentPreset` 选择组合。仅给 preset 挂 persona 不能保证工具边界：宿主级工具（shell、文件、网络、subagent）可能随继承链进入子会话。分诊、抽取、复核三个角色处理的是不可信公告正文，不能拥有写入、联网或再次派发能力。

## 决定

1. 三个角色各有一个 preset：`tender-searcher`、`tender-extractor`、`tender-reviewer`。
2. 每个 preset 额外挂载 `dsh-tender-intelligence`，`config.mode` 分别为 `searcher` / `extractor` / `reviewer`。该挂载只安装隔离，不注册任何业务工具。
3. 隔离层：
   - `ctx.tools.restrict({ deny: DANGEROUS_TOOLS - allowed })`，宿主支持时生效；
   - `ctx.tools.guard(execution => allowlist)`，未列入 `ALLOWED_BY_MODE[mode]` 的调用一律 `UNAUTHORIZED`，未知/匿名调用也拒绝；
   - 允许列表只有 `structured_output`，由子 Agent provider 提供。
4. 角色 preset 不挂 `tool-fs`、`tool-web`、`tool-subagent`、`tool-job` 等可绕过通道；子 Agent 使用 `spawn`，`maxDepth: 1`，禁止继续嵌套。
5. 插件入口 `inject` 只依赖 `tools`；`skills` 改为可选注入，避免 `skills` 缺失时隔离层不挂载。
6. 该隔离是纵深防御，不替代核心服务的参数校验、证据校验和预算检查。

## 后果

- 角色看不到业务工具，抽取/复核只能返回结构化结果；主 Agent 负责调用 `tender_*` 工具。
- 新增角色必须同时增加 preset 行、`ALLOWED_BY_MODE` 条目和测试；缺一即视为缺陷。
- 宿主升级后需要用隔离环境重新枚举子 Agent 实际可见工具；不能只依赖源码假设。
