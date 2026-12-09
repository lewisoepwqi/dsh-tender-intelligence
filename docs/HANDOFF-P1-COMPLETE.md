# P1 完成交接：工程化收尾与评估框架

- 日期：2026-12-09
- 版本：`dsh-tender-intelligence@0.1.0-poc.2`
- 基线：P0 `0.1.0-poc.1` 为 30/30；P1 最终 `npm run check` 为 70/70，见 `docs/evidence/test-summary.json`。
- 本阶段没有继续判断具体候选是否属于目标业务，没有修改正式业务范围，没有启用正式 legacy Excel 导入，没有安装永久调度，没有发外部通知，没有购买数据服务。

## 已完成

### 工程化

- Schema v1→v2→v3 逐版本迁移；升级前自动 `VACUUM INTO` 备份；迁移失败回滚；拒绝打开更高版本数据库。
- 任务租约防并发，心跳自动续约；崩溃/过期租约的 running 运行恢复为 interrupted。
- 快照写前校验哈希、复用前复验；损坏快照保留并报错；原子写入增加文件与目录 fsync。
- 五类配置声明式校验，错误带文件与路径；未知字段只告警。
- 每来源 fetched/parsed/ingested 计数、失败分类、耗时、来源健康、输出状态；模型/搜索费用未知时保持 unknown/null。
- 6 个 DSH 工具全部 lossless JSON。
- 追加式 `review_decisions`；人工确认只能通过 CLI `review-decide`，Agent 不能代写。

### 评估

- `eval/datasets/tender-eval-v1/manifest.json`：5 个真实公开快照 + 1 个未验证历史工作簿引用。
- dev/holdout 按 SHA-256、URL、项目编号隔离；holdout 当前为空。
- replay 评估：离线回放、二次幂等、输出一致性、真实子进程 SIGKILL 中断恢复。
- discovery 只做搜索提示约束检查；trace 为独立预留模式，均不联网。
- JSON/Markdown 报告记录数据集、代码、配置、规则版本；无人工标签的指标为 not_evaluated。
- 首轮报告：`docs/evidence/eval-baseline-p1/`。

## 真实验证

- 真实 v1 数据库副本迁移到 v2，数据完整并生成备份。
- 真实 v2 数据库副本迁移到 v3，数据完整并生成备份。
- 真实在线 fixture 的来源计数、robots 失败分类和来源健康状态。
- 评估基线：5 个真实快照离线获取成功率 1.0、幂等率 1.0、输出一致性 1.0、中断恢复通过。
- `0.1.0-poc.2.tgz` 安装到全新隔离 DSH profile：包非软链，fixture 和 eval manifest 随包存在，6 个工具全部 lossless JSON，Skill 加载成功。证据：`docs/evidence/poc2-package-runtime.json`。
- 用户在 3081 重启后，只读工具验证通过；随后用同一 live 配置和数据目录执行真实在线复验 `run_4f197721-740e-48e6-a949-b94fc31e5441`：5 文档、0 失败、0 业务新增，指标完整。证据：`docs/evidence/poc2-live-metrics.json`。
- 上述数字是工程指标，不是业务准确率。

## 未验证

- 真实断电；只验证了 fsync 流程，未做硬件断电实验。
- 生产长期稳定性、分布式并发、租约跨主机故障。
- 子 Agent、模型结构化输出稳定性、模型 token 和实际账单。
- 业务字段/金额/标包/去重/匹配准确率：没有人工确认标签，全部未评估。
- 独立评估集为空；生命周期、联合体、多中标、重复转载、相似名称、网页不可访问、恶意外部指令等场景仍缺样本。

## 用户数据与进程

- 两份原始 Excel 未修改、未复制进仓库。
- `config/business/`、`.runtime/`、`node_modules/` 均被 Git 忽略。
- 未停止或修改用户正在运行的 DSH 进程；迁移复验使用数据库副本和隔离 profile。
- 现有 open 复核项和 Agent 推断保持原状，没有替用户做业务决定。

## 下一步建议

1. 先人工标注开发集，再建立真正独立的 holdout；不要用开发集改名冒充独立评估。
2. 补充缺失场景的真实公开样本；synthetic 必须明确标记。
3. 在用户批准下进行模型/子 Agent 结构化输出、token 和成本实测。
4. 长期运行前再评估生产调度、附件/OCR、跨源关联和完整生命周期/合同履约。
5. 正式 legacy Excel 导入前仍须确认负责人分配、历史 0、标包映射、超过 3 个中标人和目标系统更新键。
