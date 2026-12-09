# ADR-0004：评估隔离与人工决策记录

- 状态：proposed（P1，待审查）
- 日期：2026-12-09

## 决定

1. 评估数据只放在 `eval/datasets/`，用 manifest 管理版本，规格见 `docs/plan/p1-eval-spec.md`。开发集和独立评估集不得重叠，由代码校验。
2. 只有 `human_confirmed` 标签可以作为真值。Agent 推断、历史 Excel、关键词命中都不能作为真值。
3. 没有标签或没有实测依据的指标输出 `status: not_evaluated`、`value: null`，不得估算。
4. 自主发现评估不得使用评估样本的标题、编号或采购人作为搜索提示；已知标题追溯单独统计。
5. 每次评估都在临时数据库中运行，不读写正式库。
6. 人工确认使用追加式 `review_decisions(id, review_item_id, decision, decided_by, rationale, decided_at, supersedes_id, origin)`，其中 `origin` 固定为 `human`。撤销也通过新增一条记录完成，不修改历史记录。插件的 Agent 工具不提供写入人工决策的入口；人工决策只能通过 CLI 写入，并要求显式传入 `--decided-by`。
7. 本阶段不替用户做任何业务决策，现有 open 复核项保持原状。
