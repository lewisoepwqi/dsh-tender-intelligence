# ADR-0003：Schema 迁移、备份恢复与运行租约

- 状态：accepted（P1）
- 日期：2026-12-09

## 背景

`0.1.0-poc.1` 每次打开数据库时都执行 `CREATE IF NOT EXISTS`，然后无条件写入 `user_version`，所以没有真正的迁移；运行被中断后状态会一直停在 `running`；同一任务也可以并发执行。

## 决定

1. **逐版本迁移**：`MIGRATIONS = [{ to: 1, up }, { to: 2, up }, ...]`。打开数据库时，从当前 `user_version` 开始逐步执行迁移。每一步迁移和设置 `user_version` 在同一个 `BEGIN IMMEDIATE` 事务里完成。空库直接迁移到最新版本。
2. **升级前备份**：`user_version` 低于最新版本且库内有数据时，先执行 `VACUUM INTO <db>.bak-v<from>-<timestamp>`，备份失败就不迁移。只新增备份，不自动删除。
3. **库版本比代码新时拒绝打开**（保持现状）。
4. **运行租约**：新增 `task_leases(task_id PK, run_id, owner, acquired_at, expires_at)`。获取租约是原子的“插入或接管已过期租约”；运行期间定时续约；结束时释放。被占用时返回 `TASK_LOCKED`。
5. **清理中断的运行**：打开数据库或开始运行时，没有有效租约且状态仍为 `running` 的运行会被标为 `interrupted`，并记录原因。业务写入本来就按文档在事务中完成并且幂等，所以恢复就是重新运行一次，不需要续传游标。
6. v2 迁移内容：`task_leases`、`collection_runs.heartbeat_at`、`review_decisions`（见 ADR-0004）。v3 迁移内容：`collection_runs.metrics_json` 和 `collection_run_sources` 的 ingested/duration/failure/metrics 字段。

## 后果

- 旧库可以安全打开；迁移失败时回滚，版本号保持不变。
- 备份会占用磁盘空间，清理需要人工处理，并在维护说明中写明。
- 租约只防同一台机器、同一数据库上的并发，不支持分布式。
