# systemd 调度示例（未启用）

这些文件只证明外部确定性调度的配置方式，**未安装、未启动、未做生产验证**。

1. 先用手工 CLI 完成在线任务、幂等和失败恢复验收。
2. 审核 `/opt/dsh-tender-intelligence`、`/etc/dsh-tender-intelligence`、`/var/lib/dsh-tender-intelligence`、`tender` 用户、Python 路径与本地时区。
3. `daily-public-discovery` 及其每个来源必须在配置中显式启用；只放授权来源，不填写凭据。
4. 备份配置与数据库后，经人工批准才复制 service/timer 并执行 `systemctl enable --now ...timer`。
5. 重叠窗口由 task 配置控制；业务幂等由 SQLite 和 export records 保证，不能依赖 timer 恰好一次。
6. 查看运行记录使用 CLI `status`/`reviews`，systemd 的进程退出成功不等于发现商机，失败也不等于无商机。

DSH 原生 Schedule 也可投递 Agent 提醒，但回执只表示进入 Session 收件箱，不能替代上述确定性任务和运行记录。
