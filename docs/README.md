# 文档入口

> 发布 tarball 只包含本文件、`INSTALL.md`、`maintenance.md`、`architecture/domain-model.md` 和 `spec/`；ADR、VALIDATION、history、research 等完整开发文档只随源码仓库提供。

按这个顺序读，能最快建立上下文：

1. [README.md](../README.md)：项目定位、能力、工具列表和最短安装路径。
2. [STATUS.md](STATUS.md)：当前版本、Schema、验证状态、限制和发布状态。
3. [architecture/domain-model.md](architecture/domain-model.md)：Project / Round / Lot / Notice / Bid / Award / Evidence 的边界与不变量。
4. [adr/](adr/)：架构决策记录。先读 0002（安全与治理）、0003（迁移与租约）、0006（工作台治理）、0007（子 Agent 编排）、0008（人工决策通道）、0009（角色隔离）、0010（检索幂等）、0011（交付物与覆盖）。
5. [maintenance.md](maintenance.md)：运行、迁移、恢复、Host API 和故障处置。
6. [VALIDATION.md](VALIDATION.md)：自动测试、真实 DSH 验证和评估口径。
7. [INSTALL.md](INSTALL.md)：DSH 插件安装、升级、回滚和故障排查。
8. [../spec/v1/README.md](../spec/v1/README.md)：轻量可执行规格、工具面与迁移索引。
9. [research/](research/)：DSH 兼容性、来源访问、阶段分类与采购方式调研。
10. [../eval/README.md](../eval/README.md)：离线评估框架和数据集约定。
11. [history/](history/)：历史状态快照，只作追溯，不作为当前事实。

## 文档分工

- `STATUS.md` 只放当前状态；历史流水进 `history/`。
- `adr/` 记录“为什么这样决定”，不重复实现细节。
- `architecture/` 记录领域模型和跨模块契约。
- `maintenance.md` 记录操作步骤和故障处置。
- `VALIDATION.md` 记录验证证据与口径；工程测试数量不等于业务准确率。
- `INSTALL.md` 只写可执行的安装/升级步骤，不写内部开发流程。

## 证据口径

文档中的结论按以下等级标注：

- **真实运行**：本次在本机或隔离 DSH 环境执行过命令/页面，并留有可复现步骤或报告。
- **源码核实**：读取锁定版本的源码或类型声明确认，未做运行时验证。
- **未验证**：设计假设或待办，不得在验收中当作已通过。

没有标注的陈述按“源码/文档现状”理解，不冒充真实运行结果。
