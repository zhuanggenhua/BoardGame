---
name: engine-action-log
description: 行动日志标准：事件、可见记录和反馈追踪——改 action log 或事件展示时查
metadata:
  type: doc
  status: 已交付
---

# ActionLogSystem 使用规范

## 目标

行动日志记录玩家能感知的规则结果和命令结果，帮助玩家解释发生了什么。它不是内部事件 dump，也不是隐藏调试日志。

## 基本合同

- `ActionLogSystem` 只负责收集和落库；系统层不得硬编码游戏文案。
- `formatEntry` 返回 i18n key 的 `ActionLogSegment`，禁止拼接硬编码字符串。
- 日志里的 `playerId`、`targetPlayerId` 等玩家参数在渲染和反馈导出前必须解析成玩家可读名称；游戏 i18n 模板把它们当“玩家名”使用，禁止再硬写 `玩家 {{playerId}}`、`Player {{playerId}}` 或裸编号前缀。确实没有玩家名时，只能由公共展示层统一回退。
- 纯确认、已读、关闭或继续按钮不算玩家可见规则结果；如果命令没有产生新的公开动作或规则结果，`formatEntry` 必须返回 `null`，不得为了“有记录”把确认文案写进日志。
- 玩家可见状态变化必须覆盖：伤害、治疗、摧毁、移动、资源、计分和等价公开结果。
- 掷骰与随机判定结果必须写入玩家可读明细：同时记录真实骰面明细（如 `diceResult` 片段或各骰点数）、修正值、总点与判定结论，不得只写泛化动作名或遗漏骰面；有暗牌/隐藏信息时只记录规则公开部分。
- 内部系统事件、临时 pending、推导 helper 和仅服务测试的事件不得直接进入玩家日志。
- 卡牌、对象或来源类日志必须用可预览片段，不能只给内部 id。同一流程拆分出的后续日志（如检定结果、伤害骰结算）只要提到对应卡牌、事件或地点名称，同样必须绑定可预览引用（`previewRef` / `interactiveParams`），且在浅色/纸底等日志容器中也需具备可读的交互提示样式。

## 事件轮次

命令级日志只能在 `afterEventsRound === 0` 生成。玩家点击、确认、推进、选择这类命令记录只属于第 0 轮；后续轮次只能根据本轮真实新增事件生成事件级记录。

如果后续轮次重复出现同一条命令级日志，必须回到格式化器或管线轮次合同修根因。禁止靠日志 id 去重、UI 过滤、排序或吞 entry 掩盖重复生成。

## 伤害来源标注

伤害 breakdown 构建逻辑归 `engine/primitives/actionLogHelpers.ts`。游戏层只提供一次来源解析器，把 source id 映射成玩家可读标签；框架层负责生成带 tooltip 的伤害明细或轻量来源标注。

来源解析器不得重新计算伤害，不得读取 UI 展示值，也不得为某个游戏手写一套 breakdown。正式伤害数值和明细合同见 [`engine-damage-pipeline.md`](engine-damage-pipeline.md)。

## 音效与动画

行动日志只解释已经发生的规则结果；音效和动画分流见 [`audio-assets.md`](audio-assets.md) 与 [`engine-visual-events.md`](engine-visual-events.md)。不得为了让日志、音效或动画对齐而延迟正式 reducer 结算。

## 验收

- 改日志格式时，至少证明命令级日志不跨轮重复。
- 改伤害日志时，证明日志读取的是 reducer 后的正式 `actualDamage` / breakdown。
- 改对象日志时，证明玩家看到的是可识别对象名称或预览，不是内部路径、id 或测试标签。
- 改掷骰或随机判定日志时，证明日志输出包含真实骰面明细与判定结论，且同一来源的触发与后续结算行均可触发对应预览。
