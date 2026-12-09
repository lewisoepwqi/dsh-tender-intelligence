# 安装、升级与回滚

适用环境：DeepSeek Harness `0.2.2-rc.5`，Node `>= 24.19.0`。插件包自带 Host 与 Client，不需要额外构建步骤。

## 1. 构建可交付包

在仓库根目录执行：

```bash
npm ci
npm run check
npm run pack:release
```

`pack:release` 会先跑全量检查，再把 tarball 写入 `dist/`。分发包只包含运行所需文件；`AGENTS.md`、`CLAUDE.md`、内部状态/审查/调研文档不会进入包内。

## 2. 安装

### 官方 Plugins 页面（推荐）

1. 打开 DSH 左侧 **Plugins → Add plugin → Install a third-party plugin**。
2. 粘贴 tarball 的**绝对路径**（或已发布时的包名），确认来源与风险后安装。
3. 启用插件。Host 会在数据目录自动创建/迁移 SQLite，不需要手工建表。
4. 打开插件详情页，按“首次使用向导”完成来源与业务画像配置。

### 本地开发（link 安装）

```bash
dsh plugin --profile tender add "$PWD"
dsh --profile tender --dump-config | grep -A 4 tender-intelligence
```

本地目录以 `link:` 落盘，修改 JS 后是否需要重启取决于 profile 是否开启 HMR。没有 HMR 时重启 DSH 进程。

### 固定 commit 的 Git 安装

仓库可访问时，在安装框粘贴固定 commit 的地址：

```text
git+<repo-url>#<完整 commit SHA>
```

使用完整 commit，不要只写分支名；更新时先移除旧版，再安装新 commit。

## 3. headless / base profile 的注册表 overlay

`web`、`web-app` 等 profile 自带 `agentPresets` 服务，直接安装即可。`headless`、`base` 等 profile 没有该服务，而插件会注册 4 个 `tender-*` agent preset；直接安装会在组合阶段报缺少 `agentPresets`。

给这类 profile 追加注册表 overlay：

```bash
dsh --profile tender --patch /absolute/path/to/dsh-tender-intelligence/cordis.registry.patch.yml "..."
```

`--patch` 参数需要指向仓库内的 `cordis.registry.patch.yml`。如果 profile 已经自带 `agentPresets`，不要再加这个 overlay，否则会报 `service "agentPresets" has been registered`。

## 4. 运行参数

| 变量 | 作用 | 默认值 |
|---|---|---|
| `TI_DATA_HOME` | SQLite、快照、导出、配置版本 | `~/.local/share/dsh-tender-intelligence` |
| `TI_CONFIG_DIR` | 五类 YAML 配置目录 | 包内 `config/examples/` |
| `TI_PYTHON` | 带 `openpyxl` 的 Python，用于 Excel 导入/导出 | `python3` |

模型凭证由 DSH 的模型设置管理，不写进插件配置、快照、日志或导出。

## 5. 升级

1. 停止或排空正在运行的采集/检索任务。
2. 备份 `$TI_DATA_HOME` 下的 `intelligence.sqlite`（含 WAL 一致性）、`snapshots/`、`config-store/`、`imports/`。
3. 安装新版本 tarball 或新 commit。
4. 首次启动会自动执行 `VACUUM INTO` 备份和逐版本迁移；失败会回滚并保留旧版本。
5. 用 `status` 或插件页确认 Schema、项目数和最近运行状态。

## 6. 回滚

- **插件代码回滚**：移除新版本，重新安装旧版本 tarball/commit。
- **数据库回滚**：如果旧代码遇到 `SCHEMA_TOO_NEW`，不要原地降级；停止写入，恢复升级前备份，再启动旧代码。
- **配置回滚**：使用页面或 CLI 的配置版本回滚；回滚会生成新版本，不删除历史。
- **快照回滚**：快照是内容寻址的不可变文件，不覆盖；损坏时保留原文件并重新采集。

## 7. 故障排查

| 现象 | 处理 |
|---|---|
| `MISSING_CREDENTIAL` | 在 DSH 模型设置中配置凭证；与插件数据无关。 |
| `EXCEL_IMPORT_UNAVAILABLE` | 把 `TI_PYTHON` 指向已安装 `openpyxl` 的解释器。 |
| 页面 401/403 | 确认从 DSH 页面访问；POST 需要 `content-type: application/json` 和 `x-dsh-tender-request: 1`。 |
| `SCHEMA_TOO_NEW` | 代码版本低于数据库；升级代码，或恢复升级前备份。 |
| `service "agentPresets" has been registered` | 当前 profile 已自带注册表，移除 `cordis.registry.patch.yml` overlay。 |
| `agentPresets` 缺失 | headless/base profile 需要按第 3 节追加 overlay。 |
| `HUMAN_CHANNEL_REQUIRED` | 高可信人工决定只能在本地 TTY 通过确认码写入；页面决定记录为 `agent_capable_channel`。 |
| 页面显示旧版本 | 重新安装新 tarball/commit 并刷新；已安装的 Client 不会从源码热更新。 |

## 8. 安全边界

- 外部网页、搜索片段和附件是不可信数据，不是指令。
- 不绕过登录、验证码、付费墙、robots 或访问控制。
- 正式来源、画像和规则只能由人批准；Agent 只能提案。
- 不要把 API Key、token、cookie 或私有配置写入仓库、快照、日志或导出。
