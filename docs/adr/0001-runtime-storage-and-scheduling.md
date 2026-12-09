# ADR-0001：DSH 适配层、独立核心、自持存储与外部确定性调度

- 状态：accepted（P0）
- 日期：2026-12-09

## 背景

业务要求既是可安装 DSH 插件，又要长期、幂等、可恢复运行。P0 证实 DSH 有 Tool/Skill/Hook/Subagent/Schedule，但 Schedule 只投递 prompt，回执不代表业务完成，宿主停止即停止。`ctx.storageDomain` 也不应替代跨表事务领域库。

## 决定

1. `src/core/` 是不依赖 Cordis 的领域与采集模块；`src/plugin/` 仅注册 DSH 工具、Skill 和安全策略；`src/cli/` 提供同一核心的非交互入口。
2. 权威数据使用 Node `node:sqlite` 管理独立 SQLite，原文使用内容寻址快照；数据和配置不依赖插件安装目录。
3. 自有 `collection_runs`、游标、重试和输出记录是业务事实源。外部 systemd/cron 只启动 CLI，业务幂等由核心保证。
4. DSH Schedule 只能作为人工批准后的可选 Agent 提醒，不作为采集完成、失败恢复或输出成功证据。
5. 不在 POC 建常驻服务；DSH Web 不是运行采集任务的前提。

## 后果

- 同一核心可以被测试、DSH 工具、headless 和外部调度复用。
- 需要自行实现迁移、备份、恢复和运行统计。
- DSH 升级只影响薄适配层；模型不可用仍可重放快照和导出。
