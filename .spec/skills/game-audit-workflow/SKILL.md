---
name: game-audit-workflow
description: "BoardGame 规则审计 workflow：读取路由、执行顺序和 evidence 落点——做规则、玩法或机制审计时用。"
---

# 游戏审计 Workflow

## 角色

本 skill 是 `workflow / adapter`，只负责审计执行顺序、读取路由和 evidence 落点；不承载审计规则正文，不维护 D 编号清单，也不写单游戏答案。

审计规则主源：

- 规则、玩法、机制实现审计：`.spec/knowledge/standards/description-to-implementation-audit.md`
- 审计入口和缺口分类：`.spec/knowledge/standards/testing-audit.md`
- 证据记录、自检和旧结论回写：`.spec/knowledge/standards/audit-evidence-template.md`
- 规则 bug 与录入合同裁定：`.spec/knowledge/standards/rule-contract-audit.md`
- 资源语义、assetRef、manifest 与错误图片责任裁定：`.spec/knowledge/standards/asset-pipeline.md`、`.spec/knowledge/standards/data-entry.md`
- 真实入口、E2E 和截图证据：`.spec/knowledge/standards/e2e-verification.md`
- 权限、响应窗口、Choice Request、AI 合法动作：`.spec/knowledge/standards/rule-driven-interaction-design.md`
- 回归、同类扩审和漏审归因：`.spec/knowledge/standards/regression-closeout.md`

本 skill 的 `references/reading-map.md` 只负责当前阅读路由，不承载审计规则正文。

## 使用入口

开始前先读 `references/reading-map.md`。它只负责把任务分流到规则 bug、审计、UI / E2E、工具、反馈状态或数据录入；真正的审计判断必须回到上方主源。

## 执行顺序

### 0. 锁定范围

分支流程与卡死审计按[多步结算的可推进性](../../knowledge/standards/testing-tdd.md#多步结算的可推进性)建立覆盖清单，证据中分别记录受检分支和浏览器实测路径。

写清：

- `gameId`
- 本轮对象、规则子句、共享链路或旧 evidence
- 真相来源和合同状态
- 目标入口 / 环境
- 允许使用的对外口径

`审计 / 重审 / 继续 / 全面` 只承接已锁定范围，不自动扩大到整批、全牌库或全仓库。

### 补审已完成审计对象的优先顺序

用户要求补充审计此前已经完成全面审计的对象时，先从该游戏当前权威状态表构造完整对象清单，并按用户明确给出的状态口径计算本轮目标集。若用户明确指定“未标记 / 非实施中”为补审目标，优先覆盖这组对象；已标记实施中的对象不挤占本轮补审队列。这个优先级只约束审计排期：本轮在实施中对象上发现确证问题时，仍按当前授权修复、验证并回写原文和证据，不得因为它不在优先队列而搁置。清单、数量、排除项和进度都要写入本轮 evidence；不得把“未标记”本身当作本轮补审已通过的证据。

### 已完成审计对象的差分补审

- 先将最近一次可定位的完整审计 evidence 作为历史基线，再核对当前对象的规则来源及对象切片、静态定义、实际消费点、共享执行链和直接行为证据。历史结论不是当前正确性的证明。
- 对象原文来源、对象定义、相关执行函数 / 注册点和共享消费路径均可与基线对应且未变化时，复用原证据并记录对应关系；不得重复抓取同一原文、重读等价实现或重跑已覆盖的行为。只重开变化、新增、映射不清或历史证据不能直接覆盖的链路。
- 文件整体变更、时间戳或历史测试曾通过，不能单独判定对象未变。按对象相关定义 / 函数和共享路径检查实际差异；共享路径改变时，沿其引用对象扩展最小影响面。修复后只验证受影响行为边界，玩家可见交互改变时再补真实入口证据。
- 修复记录仍须逐项附原始效果原文和来源定位。可复用原文时，应确认它对应同一规则版本及同一卡面 / 图集 slot；来源或对象切片改变时，重新读取当前原文，不得沿用旧引文。

### 多对象补审的批次节奏

- 先按[交互排审](../../knowledge/standards/description-to-implementation-audit.md#45-按交互排审)对全范围排批，再按效果和配置差异分配验证。每批汇总原文、绑定、消费点及既有证据，统一修复缺口。派系表仅用于盘点与回写。
- 修复后先运行本批直接相关的行为测试和必要静态门禁，再运行能证明玩家真实操作路径的 E2E。一次 E2E 已覆盖本批相同交互链和最终结果时，不再重复跑等价场景；失败后先定位根因，只在修改了根因或断言后重跑受影响范围。更广的既有门禁仍按其明确要求执行。
- 每批验证后立即把每个对象的原文、实现消费、直接结果和发现写入覆盖表，运行 evidence 自检，再进入下一批。只将有对象级证据的行标完成，并同步更新总数与残余范围。

### 1. 选择主源

- 卡牌、技能、Token、状态、阶段、伤害、资源或玩法实现是否吃对规则：读 `description-to-implementation-audit.md`。
- 用户反馈规则 bug、合同缺失、需要回图面或规则源冲突：读 `rule-contract-audit.md`，必要时转数据录入 workflow。
- 真实入口、截图、E2E 或可见结果：读 `e2e-verification.md`。
- 涉及 AI 开局或选人改动，按 [开局选人和派系](../game-ai-adaptation/SKILL.md#开局选人和派系) 核对注册声明、实际确认时点和恢复路径，把结果写入审计记录。
- 响应窗口、特殊行动、权限、AI 或自动推进：读 `rule-driven-interaction-design.md`。
- 旧结论失效、回归或漏审复盘：读 `regression-closeout.md`。
- 需要落 evidence 或对外说已审计 / 已收口：读 `audit-evidence-template.md`。

### 2. 做描述到实现审计

按 `description-to-implementation-audit.md` 执行；先组装本轮对象的最小资料包，缺资料时先整理 canonical 文档、`knowledge/README.md` 导航、项目 skill 入口或 evidence 落点，不把文档数据库、旧总结或临时搜索结果当成审计流程。

本 workflow 不复写语义拆解、共享流程、配置差异、代表链、缺口分类或扩审判定。

### 3. 写 evidence

审计文档默认落到 `evidence/<gameId>/`。已有同主题审计文档时优先原地回写，不新建平行总账。

Evidence 字段、共享流程表、配置差异表、结论等级和旧结论回写格式按 `audit-evidence-template.md` 执行；本 workflow 只约定默认落点和原地回写优先。

### 4. 验证与收口

- 逻辑 / 规则问题优先补领域测试、GameTestRunner 或最小共享合同测试。
- UI / 交互问题按 `e2e-verification.md` 补真实入口 E2E、截图或手工证据。
- 对外说“已审计 / 已收口 / 当前范围已收口”前，运行 `npm run audit:evidence:selfcheck -- <evidence 文件>`。
- 脚本通过只能证明 evidence 结构没有明显漏项，不能替代规则正确性。

## 禁止

- 禁止把单游戏卡牌、骰面、基地、房间、教程章节、截图路径或历史事故写进项目级 workflow。
- 禁止用 `prompt / modal / pending / sourceAbilityId / 按钮可点` 替代最终权威状态。
- 禁止用截图目录、测试文件名、工具成功或旧 summary 替代规则合同和实现消费证据。
- 禁止把 evidence、截图说明、测试报告或复盘文档写成新的规范来源。
- 发现素材或事件接线错误时，先区分录入 / 资源映射、运行时消费和测试断言三层责任；审计只能记录责任与证据，不能用临时资源或裸事件字符串“修通”错误主源。

## References

- `references/reading-map.md`：阅读路由 index。
