# 评估数据集

- `tender-eval-v1`：P1 首轮基线。5 个真实公开快照 + 1 个未验证历史工作簿引用。
- `split=dev`：开发材料，可用于调试。
- `split=holdout`：独立评估集，目前为空。不得把开发集改名后当作独立评估集。
- 所有样本 `labelStatus=unlabeled`，因此字段、金额、标包、去重、匹配准确率均为 `not_evaluated`。
- 历史工作簿只记录来源哈希和场景，不复制原件、不启用正式导入、不作为真值。
- 新增样本必须同步更新 manifest，并保持 dev/holdout 之间 URL、SHA-256、项目编号不重叠。
