# 运行与维护说明

## 配置和版本

- 五类配置均需可读取；`loadConfig` 计算确定性 `configHash`，运行记录保存该哈希。
- 当前业务画像使用 `business-profile-20261120`。修改模块、关键词、行业、标签、来源或规则时提升版本，不覆盖历史匹配的含义。
- `config/business/` 是本地业务数据，默认不提交；`config/examples/` 只用于可移植演示。
- 正式来源、画像和规则由人修改。Agent 只能创建候选或建议。

## 数据布局

默认 `TI_DATA_HOME=~/.local/share/dsh-tender-intelligence`：

- `intelligence.sqlite`：权威规范化记录、证据、运行、复核和输出状态；WAL + 外键。
- `snapshots/<sha256>.html|json`：不可变原文，相同内容只保存一次。
- `exports/<runId>/`：JSONL 与 Markdown 输出。
- `imports/`：可选 canonical Excel JSON。

不要将唯一副本放在插件目录。备份应同时包含 SQLite（使用 SQLite 在线备份或停止写入后复制，含 WAL 一致性处理）、快照和配置。

## 重放与恢复

- 原始快照和 `parser_version` 保留，可用新版本解析器重放到**新数据目录**对照，避免直接破坏正式库。
- `collection_runs` 区分 running/completed/completed_with_errors/failed；失败不等于零商机。
- `match_run_results` 保留每次运行匹配，后一次运行不会覆盖前一次的导出依据。
- `export_records` 按 output profile + entity + content hash 判重；不同应用输出互不影响。
- 手工导入先为未验证 `manual_records`，不会直接合并正式 Project。

## 复核与正式导入

重点处理：语义相关性、项目身份、跨源关联、金额冲突、历史 0、非数字金额、非数字标包、缺负责人、枚举失败、多个中标人和原始来源无法验证。

正式 legacy Excel 输出前必须确认：负责人分配、历史 0 的含义、更新键、标包映射和超过 3 个中标人的处理。当前输出画像默认禁用，不能用伪造字段绕过。

## 成本与权限

- 先哈希去重，再解析/粗筛；模型只用于开放发现和复杂语义。
- 相同 quote、模型输入和画像版本应复用结果；预算、模型路由和搜索窗口需在模型实测后配置。
- 网络按主机 allowlist、robots、速率、超时和大小限制执行。
- CEB 禁止抓取；SGCC 挑战不绕过；凭据不进配置、快照、日志或导出。
- 永久调度、付费数据、外部通知和商业平台账号接入均需单独人工批准。
