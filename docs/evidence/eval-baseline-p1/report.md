# 招投标情报评估报告

- 生成时间：2026-12-09T04:17:40.449Z
- 数据集：`tender-eval-v1` / `2026-12-09.1`
- Manifest SHA-256：`580a4b1add2fd1bbb361f4daf9fc2d9c7268b7ac316faf9ff53f18a52b0f4097`
- Split：`dev`（样本 6，实际尝试 5）
- 模式：`replay`；状态：**completed**
- 包版本：`0.1.0-poc.1`；代码 SHA-256：`6dcb65884a34e03ccee4ef7fb2dc9ca66f8e42b0577fdfe0664ba076d55b9d06`
- Node：`v24.19.0`；DSH：`unknown`（声明范围 `>=0.2.2-rc.5 <0.3.0`）
- 配置哈希：`b2869b603aba6c5cd77a88be57cf04e0829b3372c195efd5da64a29d92cc2a07`；画像版本：`1`；规则版本：`1`

> 测试数量和工程指标不代表业务准确率。没有人工确认标签的准确率、精确率、召回率均为未评估。

## 指标

| 指标 | 值 | 状态 | n | 依据/原因 |
|---|---|---|---:|---|
| acquisition.successRate | 1 | measured | 5 | offline fixture replay: one document per attempted sample |
| acquisition.sourceFailureRate | 0 | measured | 5 | sample runs with fetch/parse/ingest failure |
| acquisition.originalSourceVerificationRate | 1 | measured | 5 | manifest SHA-256 verified offline; not a live HTTP check |
| extraction.fieldAccuracy | not_evaluated | not_evaluated | 0 | no human_confirmed labels in this dataset version |
| extraction.moneySemanticAccuracy | not_evaluated | not_evaluated | 0 | no human_confirmed labels in this dataset version |
| extraction.lotSplitAccuracy | not_evaluated | not_evaluated | 0 | no human_confirmed labels in this dataset version |
| deduplication.accuracy | not_evaluated | not_evaluated | 0 | no human_confirmed labels in this dataset version |
| deduplication.falseMergeCount | not_evaluated | not_evaluated | 0 | no human_confirmed labels in this dataset version |
| deduplication.duplicateOutputCount | 0 | measured | 5 | duplicate profile/entity keys in first-run export operations |
| matching.precision | not_evaluated | not_evaluated | 0 | no human_confirmed labels in this dataset version |
| matching.recall | not_evaluated | not_evaluated | 0 | no human_confirmed labels in this dataset version |
| matching.lotMatchAccuracy | not_evaluated | not_evaluated | 0 | no human_confirmed labels in this dataset version |
| output.excelContractPassRate | not_applicable | not_applicable | 0 | replay evaluation does not invoke the Excel adapter |
| output.dictionaryRulePassRate | not_applicable | not_applicable | 0 | replay evaluation does not invoke the Excel adapter |
| output.humanReviewRatio | 0.071429 | measured | 14 | match_run_results.review_required for first runs |
| reliability.idempotencyRate | 1 | measured | 5 | second replay added no raw documents, candidates or business records |
| reliability.interruptionRecovery | true | measured | 1 | child process SIGKILL followed by reopen and successful rerun |
| reliability.taskSuccessRate | 1 | measured | 5 | sample task status |
| reliability.outputConsistencyRate | 1 | measured | 5 | business export content hashes excluding run-specific Markdown reports |
| cost.durationMs | 793 | measured | 10 | sum of first and second replay run durations |
| cost.modelCostCny | unknown | unknown | 0 | not_exposed_by_dsh_tool_result |
| cost.searchCostCny | unknown | unknown | 0 | not_exposed_by_dsh_tool_result |

## 样本结果

| 样本 | 来源类型 | 状态 | 获取成功 | 解析失败 | 首次业务新增 | 二次业务新增 | 输出一致 |
|---|---|---|---:|---:|---:|---:|---|
| ccgp-search-hr | real_public | completed | 1 | 0 | 0 | 0 | true |
| ccgp-award-example | real_public | completed | 1 | 0 | 4 | 0 | true |
| csg-list | real_public | completed | 1 | 0 | 0 | 0 | true |
| csg-notice-example | real_public | completed | 1 | 0 | 14 | 0 | true |
| csg-single-lot-variant | real_public | completed | 1 | 0 | 3 | 0 | true |
| legacy-workbook-unverified | legacy_unverified | not_evaluated | - | - | - | - | - |

## 场景覆盖

| 场景 | 状态 | 样本 |
|---|---|---|
| ordinary_project | covered | ccgp-award-example |
| multi_lot | covered | csg-notice-example |
| same_url_multi_lot | covered | csg-notice-example |
| lifecycle_stages | missing | 缺样本 |
| same_supplier_different_lots | missing | 缺样本 |
| multiple_candidates | covered | ccgp-search-hr, csg-list |
| multiple_winners | missing | 缺样本 |
| consortium | missing | 缺样本 |
| duplicate_republication | missing | 缺样本 |
| similar_names | missing | 缺样本 |
| reprocurement | covered | ccgp-award-example |
| missing_fields | covered | legacy-workbook-unverified |
| amount_unit_anomaly | covered | legacy-workbook-unverified |
| non_numeric_lot | covered | csg-single-lot-variant |
| page_unavailable | missing | 缺样本 |
| malicious_external_instruction | missing | 缺样本 |
| duplicate_execution | covered_by_runner | 缺样本 |
| interruption_recovery | covered_by_runner | 缺样本 |
| discovery | covered | ccgp-search-hr, csg-list |
| single_lot_variant | covered | csg-single-lot-variant |
| legacy_development_material | covered | legacy-workbook-unverified |

## 边界

- 原始来源验证率仅验证 manifest 中的离线快照哈希，不代表本次在线访问成功。
- 自主发现模式本阶段只做搜索提示约束检查，不执行联网发现，也不计算发现召回率。
- 独立评估集为空时，不得把开发集结果解释为独立评估结论。
