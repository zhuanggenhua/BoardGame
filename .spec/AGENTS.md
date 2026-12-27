# BoardGame — 中心文档

BoardGame 是多桌游 Web / 移动平台。`.spec/` 是 AI 规范唯一真相源；产品规格、提案和产品任务归 `openspec/`。

知识导航（`knowledge/README.md`）与硬红线（`rules/system.md`）是本规范核心：Claude Code 由 `CLAUDE.md` 强制载入；其它宿主读完本文件后继续读取这两份。`spec-steward` 负责维护 `.spec` 文件、索引和落点。

**用户代执行脚本是强制交付关卡**：凡交给用户双击或手动执行的 BAT、PowerShell 等脚本，交付前先落实 [用户执行脚本交付](rules/system.md#用户执行脚本交付)，不得拿未经实际默认入口验证的脚本让用户试错。

**文件迁移和空间收口是强制关卡**：下载、导入、复制、迁移、打包和验收产物必须遵守 [文件迁移与空间收口](rules/system.md#文件迁移与空间收口)。

读取规范或 skill 时，若工具报错、输出截断或缺少本任务必需的段落，必须调整输出预算或按标题 / 行段重新读取缺失部分，核对覆盖后再据其执行或裁决；不能把部分输出当作已完整读取。仍无法读取时说明具体缺口及影响。

## 项目是什么

- 前端：React / TypeScript / Vite，多游戏运行时。
- 后端：Node 服务、在线房间、反馈与资源发布链路。
- 业务边界：游戏规则、素材、测试证据和 AI workflow 必须在仓内可回查；外部系统只作为事实来源或发布目标。

## 规范术语范围

- 在本仓库任务里，用户说“规范 / 更新规范 / 项目规范 / 通用规范 / 全局规范”时，默认指 BoardGame 项目 Agent 知识体系里适用于全项目、多游戏和多人协作的规则；不是 DiceThrone 或其它单游戏专项规范，也不是 Codex 系统层，除非用户明确限定。
- 修改项目规范前先按系统 `skill-governance` 判断是否真的缺执行规则、入口或验收；确认需要整理后，再用 [`spec-steward`](skills/spec-steward/SKILL.md) 处理项目文件落点、索引和校验。项目入口和共享边界放本文件，跨游戏做法放 `knowledge/standards/`，项目 workflow 放 `.spec/skills/`，单游戏特例只能放对应专项或任务记录。

## 调度核心

**子 Agent 名册**（权威是各 `.agent.md`）：

| 名称 | 职责 | 何时调度 |
| --- | --- | --- |
| `reviewer` | 对照本轮目标、规范和证据审查交付，给出放行或退回 | 高风险、多文件或收口前需要独立审查时 |

- 主 loop 负责理解目标、选择 skill、执行或调度、验证和收口；子 Agent 只执行被派发的审查职责。
- 任何写入代码、配置、规则数据、测试、正式文档或资源前，必须先读完并执行 [`before-you-code`](skills/before-you-code/SKILL.md)；它命中的 workflow `SKILL.md` 与必要上位标准读完、目标范围锁定前保持只读。
- 规则 bug、UI、资源录入、发布、反馈、合并、看图等专项工作，从 `knowledge/README.md` 找标准，再读对应 `skills/<name>/SKILL.md`。
- 准备运行或重跑 E2E 时，先按 [`e2e-verification`](knowledge/standards/e2e-verification.md) 的用例拆分与失败收口选择验证范围；涉及视觉判定时另走 [`ui-audit-loop`](skills/ui-audit-loop/SKILL.md)。
- 卡牌 / 能力效果由 AI 生成或实现时，先读 [`skills/card-effect-authoring/SKILL.md`](skills/card-effect-authoring/SKILL.md)，再回到目标游戏的规则合同、能力框架、AI 和审计主源。
- 用户要求接入或排查可选能力、操作日志、撤回、音效等游戏支撑能力时，用 [`support-capability-integration`](skills/support-capability-integration/SKILL.md) 作为项目 workflow，再回到底层标准执行；“可选能力 / 可选都接 / 把可选接上”默认是跨游戏支撑能力语义，不是某个单游戏规则分支或当前任务文档待办。
- 任务路由只由本文件和 `knowledge/README.md` 承担中心职责；workflow / skill 不维护平行规范清单。新增或迁移标准时，默认只登记到 `knowledge/README.md`；只有具体执行分卷直接消费该标准时，才保留一条指向主源的链接。
- 修改 `.spec/` 结构、规则落点、skill、知识文档或文档去噪时，先按系统 `skill-governance` 判定，再由 [`spec-steward`](skills/spec-steward/SKILL.md) 做项目落地。
- 新游戏从零创建、资源 / 规则 intake 或接入新 `gameId` 时，先走 [`create-new-game`](skills/create-new-game/SKILL.md)；进入 proposal、design、tasks、spec delta、具体 runtime / UI 阶段拆分或架构级变更时，再读取 [`openspec/AGENTS.md`](../openspec/AGENTS.md)。两者是先后分工，不互相替代。
- 图生 Three.js、参考图重建或官方 showcase 对齐时，先走 [`img2threejs-readiness`](skills/img2threejs-readiness/SKILL.md)，再按准入结果进入 [`img2threejs`](skills/img2threejs/SKILL.md)；缺官方流程、参考图或验收链路时，按项目 skill 阻塞，不得用手写原型冒充正式流程。

## 编码约定

- 设计先查规范：新增业务功能、拆职责、选设计模式、审查 SOLID / 反模式 / 防护性架构时，先读 [`code-design`](knowledge/standards/code-design.md)。
- 动手前的目标锁定、证据不足停手和验收口径统一按 [`conversation-handoff-target-lock`](knowledge/standards/conversation-handoff-target-lock.md)、[`rules/system.md`](rules/system.md) 及命中的专项标准执行；本入口不复制这些判断。
- 只做当前目标要求的改动，不顺手重构、不新增平行真相源；规范治理先按系统 `skill-governance` 判定，项目文件落地再由 [`spec-steward`](skills/spec-steward/SKILL.md) 执行。
- 新功能、修 bug 或改关键逻辑时按项目测试标准留验证证据；纯文档结构调整至少跑 `npm run spec:lint`。
- 交付说明只给用户决策或验收真正必要的东西：核心结论、关键变化、有效验证边界（失败直接给失败点/原图/链接）、阻塞或待拍板项；逐函数细节、完整长命令、mock 说明、过程复盘和全量文件/逐图台账留在 git diff 或 `evidence/`，不在对话展开，除非用户追问。

## 沟通风格

- 项目内用户汇报默认精简：中文、短句、直接给结论；用户要求“穴居人方式”时进一步收短为电报式。
- 先把本地源码、规则与素材记录查清再提问；多个需用户拍板的未决项积累成一份编号清单集中一次问，不再零碎反问已明确要执行的规范更新或方案。
- 压缩表达，不压缩证据边界：保留关键路径、真实结果与未覆盖范围；不用客套话、重复总结或空泛安慰。
- 本节与上条「交付说明」是用户对话回复边界的唯一主源；各 `standards/` 和 `skills/` 中的详尽汇报字段默认写入 `evidence/`，不得以此在对话中强行铺陈长模板。

## 宿主差异

| 能力 | Claude Code | Codex |
| --- | --- | --- |
| 核心加载 | `CLAUDE.md` 用 `@import` 强制加载 `.spec/AGENTS.md`、`knowledge/README.md`、`rules/system.md` | 读根 `AGENTS.md` 后进入 `.spec/AGENTS.md`，再按本文件读取 knowledge / rules |
| 子 Agent 发现 | `.claude/agents -> .spec/agents` | 主 loop 手动读 `.spec/agents/` |
| Skill 发现 | `.claude/skills -> .spec/skills` | `.agents/skills -> .spec/skills`；`.codex/skill -> .spec/skills` |
| 任务持久化 | 宿主任务工具可作草稿 | 跨宿主任务真值放 `.spec/tasks/<slug>.md` |

## 框架自身的决策与校验

- 结构决策记录在 [`decisions/`](decisions/README.md)；功能设计记录放 `knowledge/features/`。
- 结构一致性由 `npm run spec:lint` 校验；宿主链接必须指向 `.spec/agents` 或 `.spec/skills`。
- `.spec/tools/spec-lint.mjs` 的头部注释是 lint 校验项清单的单一权威。
