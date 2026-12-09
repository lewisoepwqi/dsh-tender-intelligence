# ADR-0008：人工决策通道分级与不可伪造的本地人工确认

- 状态：accepted
- 日期：2026-12-09
- 相关：ADR-0002（安全与治理）、ADR-0006（工作台治理）、`docs/architecture/domain-model.md` §6

## 背景

`review_decisions` 原先只保存 `decided_by`、`rationale` 和 `origin=human`。页面请求的 `decidedBy` 来自请求体，CLI 的 `--decided-by` 也是调用方自述；数据库无法区分这条决定来自认证页面、脚本、CLI，还是其他能访问 HTTP 的 Agent。对于“人工确认”这种治理事实，仅靠一个字符串不够。

## 决定

1. `review_decisions` 增加四个字段：
   - `channel`：`cli_command` / `web_ui` / `agent_tool` / `system` / `unknown`；
   - `identity_assurance`：`verified_human` / `agent_capable_channel` / `unverified`；
   - `auth_method`：例如 `local_operator`、`session_principal`、`non_interactive`；
   - `session_principal`：请求经 DSH Connection 认证后的 principal 类型或本地操作者标识。
2. **只有本地交互式 TTY + 随机确认码**可以写 `verified_human`，且必须同时满足：
   - `channel=cli_command`；
   - `auth_method=local_operator`；
   - `session_principal` 非空。
3. 认证页面写 `channel=web_ui`、`identity_assurance=agent_capable_channel`。页面身份取 `ctx.connection.admit()` 返回的 Peer principal，不从请求体自述；页面签字只证明“经过认证的宿主会话”，不冒充真人。
4. 任何 Agent 工具不得写人工决定；`channel=agent_tool` 直接拒绝，返回 `AGENT_HUMAN_DECISION_FORBIDDEN`。
5. 历史决定不回填；旧行保持 `channel=unknown`、`identity_assurance=unverified`。需要更强保证时由人重新确认。
6. 高价值导出/交付物预检应优先接受 `verified_human`；只有 `agent_capable_channel` 时必须显式标注“未取得本地人工证明”。

## 后果

- 页面审核仍可用，但审计记录不再把页面签字等同于本地真人证明。
- CLI 在非 TTY/CI 环境仍可记录决定，但只能标为 `agent_capable_channel` 或 `unverified`；需要 `verified_human` 的流程必须提供交互式终端。
- 伪造 `decidedBy` 不再能提升 `identity_assurance`；伪造 `verified_human` 会被核心拒绝。
- 现有 `origin=human` 字段保留用于兼容，但新的判断以 `identity_assurance` 为准。
