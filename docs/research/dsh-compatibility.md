# DSH 兼容性

验证版本：`@deepseek-ai/dsh@0.2.2-rc.5`，Node `v24.19.0`。

## 已使用能力

- Bundle 安装、Tools、运行时 Skill、Headless 和 Web。
- Plugins 页 `plugins.item` 伴生页。
- 认证 Host API：`ctx.connection.requestRejection`。
- Session 创建与 prompt：`sessionController.create/prompt`。
- Schedule 管理 API。

## 关键约束

- Headless 默认组合不包含 Web 和 Schedule；调度只在 Web 进程运行时可用。
- 自定义路由不会自动获得认证或 Origin 策略，必须显式复用 Connection 校验。
- 工具输出必须是可序列化 JSON；可选字段使用 `null`，不能出现 `undefined`。
- 客户端 bundle 使用 DSH lazy-CJS 工厂格式，并需在锁定版本上验证。
- Schedule 投递成功只表示消息进入 Session，不代表业务执行完成。
- 当前 Qwen 模型在 PTC 预设下不兼容；页面创建的 Session 使用 `minimal` 原生工具预设。
- 插件补丁新增配置行必须使用 `insert`；裸行只用于覆盖已存在的条目。
- 插件访问服务前必须在 `inject` 中声明；未声明访问会抛错。`subagents`、`agents`、`sessionPersistence` 在 web profile 的宿主层可用。
- `startActivation` 要求精确在线的父 Agent；空闲会话可以作父级，伪造实例返回 `UNAUTHORIZED`。
- `maxDepth` 是绝对深度：根为 0，直接子级为 1；给子级设 `0` 会拒绝子级本身。
- 子会话头部记录 `parentSession`、`agentPreset`、`origin` 和 `delegationDepth`；会话日志为 zstd 压缩 JSONL。
- `subagent/end` 不携带用量；子会话用量只出现在其 `assistant/message` 事件的 `usage` 字段。
- 宿主层注册的工具对所有预设可见；预设内可注册同名工具遮蔽全局工具。工具越多，子会话输入越大（实测由此前的约 600 增至约 2.0k–2.4k tokens）。
- `structured_output` 要求合法 JSON；非法参数以 `stopReason: error` 结束且 `diagnostic` 可能为空，需要有限重试。
- `agentOptions.maxTokens` 精确限制单次子会话输出；抽取 3000、复核 1200、分诊 1200 为实测起点。

## 验证建议

修改 DSH 接口后，在隔离 profile 中重新验证：

1. 包安装与客户端加载。
2. 工具注册、执行和 lossless JSON。
3. 认证、跨源和 CSRF 拒绝。
4. Session 创建与 prompt。
5. Schedule 投递与工具执行。
6. 临时进程和任务清理。

不要读取、复制或输出模型凭证。
