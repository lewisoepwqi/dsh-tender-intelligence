# spec/v1 — 轻量可执行规格

本目录把 tender 的核心实体与工具面做成机器可检查的索引。它不是完整的 JSON Schema 校验器，也不替代 `src/core/` 的 SQLite 约束、证据校验和测试。

## 文件

| 文件 | 内容 | 检查者 |
|---|---|---|
| `domain.schema.json` | Source / Project / Round / Lot / Notice / Evidence / ReviewDecision / AgentSearchRun / Deliverable / CoverageReport 的字段与必填项 | `tools/verify-spec.mjs` |
| `tools.json` | 20 个 DSH 工具的 name、required 参数、读写属性和分类 | `tools/verify-spec.mjs` 与 `src/plugin/index.mjs` 双向比对 |
| `../tools/verify-spec.mjs` | 迁移连续性、配置示例、公开 fixture/eval 哈希、工具面一致性 | `npm run verify:spec` |

## 权威顺序

1. 用户确认的领域边界与 ADR。
2. `docs/architecture/domain-model.md`。
3. `src/core/schema.mjs` 的迁移与 SQLite 约束。
4. 本目录的机器可读索引。
5. 测试与真实运行证据。

本目录与代码冲突时，以代码与测试为准，并在同一次改动中修正本目录；`verify:spec` 会让工具面漂移直接失败。

## 边界

- 这里只校验结构、枚举、必填项和工具签名，不声称完整的 JSON Schema 语义验证。
- 公开 fixture/eval 的哈希校验不代表本次在线访问成功，只证明仓库内文件未被篡改。
- 证据是否真正支持业务结论仍由 quote 校验、复核和人工判断决定。
- 没有独立人工评估集时，准确率/召回率保持 `not_evaluated`；`verify:spec` 通过不等于业务准确率。
