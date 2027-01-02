---
name: testing-audit
description: 测试审计总入口：审计路由和证据边界——做规则或玩法审计时查
metadata:
  type: doc
  status: 已交付
---

# 测试与审计入口

## 角色

本文件是 `index / adapter`，不承载独立审计规则正文。规则、玩法和机制审计的项目级主源是 [`description-to-implementation-audit.md`](description-to-implementation-audit.md)。

当前审计只从本文件列出的现行主源进入。

## 审计时先选主源

| 目标 | 主源 | 说明 |
| --- | --- | --- |
| 查规则、技能、卡牌、状态、阶段或玩法实现是否吃对规则 | [`description-to-implementation-audit.md`](description-to-implementation-audit.md) | 默认基准；从权威语义追到消费点和最终状态 |
| 查玩家反馈的规则 bug、合同是否锁定、是否要回图面 | [`rule-contract-audit.md`](rule-contract-audit.md) | 先消费已有录入合同；合同缺失或冲突才回录入流程 |
| 写审计 evidence、降级旧结论、声明已收口 | [`audit-evidence-template.md`](audit-evidence-template.md) | 只定义证据字段、结论等级和自检边界 |
| 查新交互、特殊分支及组合流程的验收与交付 | [新交互录屏验收](e2e-verification.md#新交互录屏验收) | 核对代表链、差异及成片 |
| 跑 E2E、截图、视觉或真实入口证据 | [`e2e-verification.md`](e2e-verification.md) | E2E 只证明真实入口和可见结果，不反推规则真相 |
| 推导权限、响应窗口、Choice Request、AI 合法动作 | [`rule-driven-interaction-design.md`](rule-driven-interaction-design.md) | 交互授权和消费者同源的主源 |
| 处理回归、漏审复盘和同类扩审 | [`regression-closeout.md`](regression-closeout.md) | 回到原始症状、最后正常证据和根因分层 |

## 口径归属

本文件不定义审计完成标准。规则、玩法和机制审计口径回到 [`description-to-implementation-audit.md`](description-to-implementation-audit.md)；evidence 字段和结论等级回到 [`audit-evidence-template.md`](audit-evidence-template.md)。

## 禁止

- 禁止把单游戏规则、卡牌名、骰面、公共区对象、单位、场地/区域、教程章节或历史事故写回项目级审计正文。
- 禁止用 `prompt/modal 出现`、按钮可点、截图目录存在、测试文件名或工具绿灯替代最终权威状态证明。
- 禁止把 evidence、截图说明、测试报告或复盘文档写成新的规范来源。
