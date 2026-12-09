# ADR-0010：Agent 检索请求使用 requestKey 幂等与回执

- 状态：accepted
- 日期：2026-12-09
- 相关：ADR-0003（迁移与租约）、ADR-0006（检索边界）、ADR-0007（子 Agent 编排）

## 背景

页面“创建检索任务”或 Agent 工具在超时重试时会再次调用 `startAgentSearch`。原实现每次都创建新的 `collection_runs` 和 `agent_search_runs`，可能重复消耗搜索/详情/Token 预算，并把同一次业务请求拆成多条运行记录。仅靠任务租约只能阻止并发，不能识别“同一请求的重放”。

## 决定

1. `agent_search_runs` 增加：
   - `request_key`：客户端生成的稳定重试键，8–200 字符，可为空；
   - `request_json`：首次计划快照（模式、来源、画像、预算、查询、下一步）；
   - `receipt_json`：完成/失败回执；
   - `session_id`：页面创建的 DSH 会话 id。
2. `request_key` 非空时建唯一索引；相同 key 的 `startAgentSearch` 直接返回已有运行，标记 `idempotent: true`，不新建 run、不重复扣预算。
3. 页面在提交时根据“操作人 + 模式 + 画像 + 来源 + 项目”的表单签名生成 key；同一表单重试复用，表单变化或成功提交后重置。
4. `finishAgentSearch` 在更新状态和释放租约的同一事务中写回执，包含状态、原因、用量、searchId/runId/requestKey 和完成时间。
5. `tender_search_status` 返回 requestKey、sessionId 和回执；页面运行列表显示同样字段。
6. 并发同 key：任务租约先阻止第二个 run；若已有行则返回已有运行。没有 requestKey 的旧调用保持“每次新建”，兼容脚本。

## 后果

- 页面重试、网络超时重放和 Agent 工具重试不会重复写运行记录。
- 业务仍可主动发起新的相同检索；只要不传旧 key 或成功后重置 key 即可。
- 回执是运行完成的事实快照，但不替代 `collection_runs` 的 metrics；两者都保留。
- `requestKey` 不是安全凭据，不用于授权；只用于幂等去重。
