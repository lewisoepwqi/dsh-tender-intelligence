# 已配置环境的使用方法

## 当前状态

- DSH profile：`tender-web`
- DSH_HOME：`/home/lewis/coding/dsh-tender-intelligence/.runtime/dsh-home`
- 插件：`dsh-tender-intelligence@0.1.0-poc.2`
- 默认配置：`config/examples`（离线真实公告）
- 默认数据：`/home/lewis/coding/dsh-tender-intelligence/.runtime/tender-demo-data`
- 已验证：`tender_run` 成功，2 项目、2 公告、13 标包，Skill 加载成功。
- 临时探针和测试 Web 进程均已清理；没有启动永久后台任务。
- P1 增加自动迁移/备份、任务租约、中断恢复、运行指标和 lossless JSON。新版本首次打开旧库时会在数据库旁生成 `.bak-v<from>-<timestamp>`；不要删除备份，除非已确认恢复无误。
- `tender-web` 可能由用户持续运行；升级或排障时不要擅自停止该进程。

## 启动默认离线模式

```bash
cd /home/lewis/coding/dsh-tender-intelligence
export DSH_HOME="$PWD/.runtime/dsh-home"
dsh --profile tender-web --host 127.0.0.1 --port 3081 --no-open
```

在 Models 页面配置模型凭证后，在对话中输入：

```text
调用 tender_run，taskId 使用 public-fixture-smoke，不要进行在线采集。
```

然后输入：

```text
调用 tender_status，查看最近运行。
再调用 tender_review_list，查看待复核事项。
```

## 切换真实在线模式

停止当前 Web 进程，使用覆盖层重启：

```bash
dsh --profile tender-web \
  --patch /home/lewis/coding/dsh-tender-intelligence/deploy/profiles/tender-live.patch.yml \
  --host 127.0.0.1 --port 3081 --no-open
```

然后输入：

```text
调用 tender_run，taskId 使用 live-public-one-off，online=true。
```

该任务使用 CCGP 和南方电网，最多各 1 个列表页、2 个详情页。不会安装定时任务。现有数据库已有两次成功运行，重复执行应继续幂等。

## 切换历史业务模式

```bash
dsh --profile tender-web \
  --patch /home/lewis/coding/dsh-tender-intelligence/deploy/profiles/tender-business.patch.yml \
  --host 127.0.0.1 --port 3081 --no-open
```

先用只读适配器生成 canonical JSON：

```bash
cd /home/lewis/coding/dsh-tender-intelligence
.runtime/python-venv/bin/python tools/legacy_excel.py import \
  '/home/lewis/coding/已解密/副本-副本-新-招标项目导入表格填写20261207-1909——.xlsx' \
  .runtime/legacy-canonical.json
```

再在 DSH 中输入：

```text
调用 tender_run，taskId 使用 legacy-history-import，canonicalPath 使用 /home/lewis/coding/dsh-tender-intelligence/.runtime/legacy-canonical.json。
```

该操作导入 857 条未验证人工历史记录，不直接合并正式 Project，不覆盖原 Excel。

## 切换回默认演示

```bash
dsh --profile tender-web \
  --patch /home/lewis/coding/dsh-tender-intelligence/deploy/profiles/tender-demo.patch.yml \
  --host 127.0.0.1 --port 3081 --no-open
```

## 业务配置向导

```bash
node src/cli/main.mjs configure \
  --from config/examples --store .runtime/config-store --actor "business-user"
node src/cli/main.mjs config current --store .runtime/config-store
node src/cli/main.mjs config versions --store .runtime/config-store
```

向导不调用模型，先生成提案，确认后应用为新配置版本；旧版本和审计记录保留。

## 离线评估与人工复核

```bash
node src/cli/main.mjs eval run \
  --dataset eval/datasets/tender-eval-v1 --split dev --mode replay \
  --out .runtime/eval-baseline --config-dir config/examples

node src/cli/main.mjs review-decide --review-item review_xxx \
  --decision resolve --decided-by "reviewer-name" \
  --rationale "Checked original notice." --data-dir .runtime/tender-demo-data
```

评估报告不代表业务准确率；没有人工确认标签的指标保持未评估。人工决策只能通过 CLI 记录，Agent 工具不能代写。

## 仍需用户完成

- 在 Models 页面安全填写模型凭证，或启动前注入 `DEEPSEEK_API_KEY`。
- 正式业务导入前确认负责人分配、历史数值 0、标包映射、超过 3 个中标人和目标系统更新机制。
