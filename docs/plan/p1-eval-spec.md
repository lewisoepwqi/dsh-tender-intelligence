# P1 评估体系规格

本阶段只搭建框架并跑首轮基线。没有人工标签的指标一律输出“未评估”，不给百分比。

## 1. 数据集 manifest

路径：`eval/datasets/<datasetId>/manifest.json`。

```json
{
  "datasetId": "tender-eval",
  "datasetVersion": "2026-12-09.1",
  "labelSchemaVersion": "labels-v1",
  "samples": [{
    "sampleId": "ccgp-award-example",
    "origin": "real_public | synthetic | legacy_unverified",
    "split": "dev | holdout",
    "url": "https://...",
    "retrievedAt": "ISO-8601 | null",
    "sha256": "<snapshot sha256>",
    "snapshotPath": "fixtures/public/...",
    "access": "public_no_login | robots_allowed | user_provided | synthetic",
    "scenarios": ["multi_lot"],
    "labelStatus": "unlabeled | agent_inferred | human_confirmed",
    "labelsPath": "labels/<sampleId>.json | null"
  }]
}
```

规则（由代码校验）：

- 清单计算 `manifestHash`（稳定 JSON 的 SHA-256），写进报告。
- 文件哈希必须与 `sha256` 一致，否则这个样本记为 `invalid`，不参与评估。
- `synthetic` 样本的 ID 必须以 `synthetic-` 开头，`access` 必须为 `synthetic`。
- `legacy_unverified` 只能放在 `dev`，不得作为真值。
- 开发集和独立评估集之间，`sha256`、规范化 URL、项目编号都不能重复。

## 2. 标签

- 标签文件中每个字段都带 `status`，取值为 `human_confirmed` 或 `agent_inferred`；只有 `human_confirmed` 参与计分。
- 标注内容覆盖：字段值、金额语义（预算/限价/中标/未知）、标包划分、去重分组、画像匹配。
- 本阶段不新增人工标签，所以准确率类指标都会是未评估。

## 3. 两种评估模式

| 模式 | 输入 | 约束 |
|---|---|---|
| `discovery` | 只用任务配置中的搜索词或列表页 | runner 检查搜索提示，不能包含评估样本的标题、项目编号或采购人全称；一旦命中，整次运行判为无效 |
| `trace` | 已知标题 / 编号 | 单独统计“原始来源验证率”，不计入发现召回率 |

## 4. 指标

每个指标的输出格式：

```json
{ "value": 0.0, "status": "measured | not_evaluated | not_applicable", "n": 0, "basis": "说明来源", "reason": "未评估原因" }
```

| 组 | 指标 | 依据 |
|---|---|---|
| 获取 | 获取成功率、来源失败率（按失败类别）、原始来源验证率 | 运行记录（实测） |
| 抽取 | 字段准确率、金额语义准确率、标包拆分准确率 | 人工标签 |
| 去重 | 项目/标包去重准确率、误合并数量、重复输出数量 | 人工标签；重复输出数量可由运行记录实测 |
| 匹配 | 画像精确率/召回率、标包匹配准确率 | 人工标签 |
| 输出 | Excel 契约通过率、字典/规则通过率、人工复核比例 | 校验器实测 |
| 可靠性 | 幂等（二次运行新增为 0）、中断恢复、任务成功率、输出一致性（两次导出哈希一致） | runner 实测 |
| 成本 | 耗时（实测）；模型 token 和搜索次数在 DSH 提供时实测，否则输出 `unknown` | 运行记录 |

不设阈值，阈值等首轮基线出来后再由用户决定。

## 5. Runner

- CLI：`dsh-tender-intelligence eval run --dataset <dir> --split dev|holdout --mode replay|discovery|trace --out <dir>`。
- 每次评估使用临时数据库和临时快照目录，不碰正式库。
- `--split dev` 时不加载 holdout 的标签；holdout 只能显式指定，并在报告中记录。
- 本阶段只实现离线回放模式：重放快照，跑两次检查幂等，再在注入中断后恢复。`discovery` 模式需要联网，本阶段只实现约束检查，并记为 `not_evaluated`。
- 输出 `report.json` 和 `report.md`。报告头包含：包版本、代码哈希（`src/` 树哈希）、配置哈希、规则包版本、画像版本、`manifestHash`、标签版本、运行时间、Node 和 DSH 版本。

## 6. 场景覆盖表

| 场景 | 现有真实样本 | 本阶段处理 |
|---|---|---|
| 普通项目 | CCGP 结果公告 | dev |
| 多标包 / 同一 URL 多标包 | CSG 11 标的 12 标包 | dev |
| 非数字标包 `【1-1】` | CSG 单包变体 | dev |
| 重新采购 | CCGP 二次采购 | dev |
| 网页不可访问 | 无真实快照 | synthetic（失败注入） |
| 恶意外部指令 | 无 | synthetic |
| 重复执行 / 中断恢复 | 由 runner 构造 | 运行层场景，不需样本 |
| 金额单位异常、缺失字段 | 历史 Excel `9,7`、0 值 | legacy_unverified，仅放 dev |
| 不同生命周期阶段、同供应商不同标包、多候选、多中标、联合体、重复转载、相似名称 | **暂无** | 在覆盖表中标为“缺样本”，不合成业务事实 |

独立评估集本阶段为空。报告会明确写出“独立评估集为空，所有准确率类指标均未评估”。
