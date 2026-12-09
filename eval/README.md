# 评估框架

## 运行

```bash
node src/cli/main.mjs eval run \
  --dataset eval/datasets/tender-eval-v1 \
  --split dev \
  --mode replay \
  --out .runtime/eval-baseline \
  --config-dir config/examples
```

输出：

- `report.json`：机器可读结果，包含数据集、代码、配置、规则版本和全部指标。
- `report.md`：人工可读报告。

## 模式

- `replay`：离线重放真实快照；每个样本执行两次检查幂等和输出一致性；注入子进程 `SIGKILL` 检查中断恢复。
- `discovery`：只检查在线任务搜索提示是否包含评估项目名称、编号或采购人；不联网，不计算发现召回率。
- `trace`：已知标题追溯的预留模式；本阶段不联网，指标为未评估。

## 指标口径

- `measured`：本次运行实际测得。
- `not_evaluated`：缺少人工确认标签或本阶段不执行对应能力。
- `not_applicable`：该模式不涉及，例如离线回放不调用 Excel 适配器。
- `unknown`：运行时不暴露实际成本，值为 `null`，不估算。

原始来源验证率只表示 manifest 中的离线快照 SHA-256 校验通过，不代表本次在线访问成功。测试数量、工程成功率均不代表业务准确率。
