# 标准与开源复用调研（P0）

日期：2026-12-09。优先采用官方标准文档和项目仓库，不以项目名称或 README 宣传代替能力验证。

## 1. OCDS 可复用思想

当前稳定文档为 **OCDS 1.1.5**：

- Release 可包含 `parties/planning/tender/awards/contracts`，并支持 release 级 `relatedProcesses`；合同通过 `awardID` 关联授标。[Release reference](https://standard.open-contracting.org/latest/en/schema/reference/)
- Release 不可变；Record 汇总同一 contracting process 的 releases，并可包含 compiled/versioned release。[Records](https://standard.open-contracting.org/latest/en/schema/records_reference/) · [Merging](https://standard.open-contracting.org/latest/en/schema/merging/)
- Lots 是扩展而非核心；采用固定 **Lots v1.1.5**，不跟踪 master。[Lots extension](https://extensions.open-contracting.org/en/extensions/lots/v1.1.5/)
- `relatedProcesses` 可表达 planning/prior/unsuccessfulProcess/framework/replacement 等关系。[Codelists](https://standard.open-contracting.org/latest/en/schema/codelists/#related-process)
- OCID 需要注册 publisher prefix。POC 只用内部 `project_id/process_key`，未注册前不得伪造全球 OCID。[Identifiers](https://standard.open-contracting.org/latest/en/schema/identifiers/)

### 本项目映射决策

- 采购意向/计划 → planning 类事件；正式采购 → tender 类事件；变更/澄清 → 同一项目的新 Notice，不覆盖旧事件。
- 候选人公示 ≠ 最终 Award。核心保存独立 `candidate` 公告与 `BidRecord`，只有结果公告才生成确认授标。
- 标包采用 Lot 语义，奖项/文件可关联多个 lot；标的与标包保留不同层次。
- 重新采购不一律等于修改标题；以轻量 `ProcurementRound` + 关系证据处理，是否新 contracting process 保留复核。
- OCDS 四类采购方式不足以完整表达中国采购方式，原文永久保留，标准映射单独版本化。

本项目是 **OCDS-inspired 内部模型**，POC 不宣称输出已注册、已验证的完整 OCDS。

## 2. 可复用项目

| 项目 | 核实情况 | 决策 |
|---|---|---|
| [OCDS Kit](https://github.com/open-contracting/ocdskit) / [ocds-merge](https://github.com/open-contracting/ocds-merge) | BSD-3-Clause；专门处理 OCDS 编译/合并。 | 后续若输出完整 OCDS，优先复用，不自写版本合并算法；POC 当前不引入 Python 服务依赖。 |
| [Kingfisher Collect](https://github.com/open-contracting/kingfisher-collect) | BSD-3-Clause，Scrapy；面向已有 OCDS publication。 | 借鉴 source adapter、增量下载和磁盘布局；不是中国大陆 HTML 平台开箱采集器，不引入整个栈。 |
| [Digiwhist DCS](https://github.com/digiwhist/master) | 老 Java/PostgreSQL/RabbitMQ 栈，声明 CC BY-NC-SA 4.0。 | 只借鉴 raw → parsed → clean → matched → master 分层；不复制代码，不引入旧栈或 NC 内容。 |
| [Lappercn/tender-master](https://github.com/Lappercn/tender-master) | MIT，含中国站点解析与离线测试；项目较新，宣称能力尚需独立核验。 | 仅列为解析规则/fixture 对照候选；采用任何代码前逐文件核 license、测试与安全，不采用反检测路径。 |
| [ir-st/TenderCrawler](https://github.com/ir-st/TenderCrawler) | 有快照差异思路，但 README 涉及绕过验证码的会话策略。 | 不采用网络访问路径；与 CEB robots 冲突的实现禁止复用。 |
| [facadefish/ccgp-monitor](https://github.com/facadefish/ccgp-monitor) | 当前 README 自述多数模块为占位，尚无成功公告获取。 | 不作为能力依赖或成功先例。 |

## 3. 工程复用结论

- DSH 自带 Tool/Skill/Hook/Subagent/Web/Schedule 扩展点，优先复用，不发明插件协议。
- Node 24 内置 SQLite、fetch、crypto、test runner；业务 POC 不引入微服务、消息队列或独立数据库。
- HTML 使用成熟 DOM parser；配置使用 YAML parser；Excel 原件后续以 `openpyxl` 双模式读取（公式与 cached value），导出另存新文件。
- 原始快照、parser version、标准化版本和模型推断分别保存，使任何解析升级可以离线重放。
- 统计只基于真实覆盖范围；不以爬虫数量、模块数量或虚构准确率作为成果。
