# 命运支配（Fate/Domination）第一批角色与基础流程审计记录

> 审计日期：2026-12-01 ~ 2026-12-02  
> 审计范围：第一批开放对局的 5 名从者 + 2 名御主 + 基本游戏主流程（建房选角 → 准备 → 前哨 → 行动 → 战斗 → 11 回合/誓约胜利之剑/深山町决胜终局）及直接选卡交互规范对齐。

## 1. 交互与规范治理结论

- 已补强 `.spec/knowledge/standards/ui-change-gates.md`、`src/games/fate-domination` Open Design 草稿与 `.spec/knowledge/lessons.md`：
  - 选择、分配或衍生具体卡牌/实体时，必须直接展示真实卡图与卡面本体（或直接在场上/手牌高亮候选卡牌），禁止退化为纯文字条目 + emoji 描述列表。
  - 卡牌技能激活采用卡框正上方独立 `发动`/`取消` 按钮（`.fd-card-above-btn`），卡图四角保持纯净、不叠加角标遮挡。
  - 骑乘（`坐骑召唤`）交互保留唯一主确认按钮（`确认攻击`），确认后留在行动阶段直到玩家主动结束行动。

## 2. 第一批角色规则与卡面逐一核对

| 角色 / ID | 核心能力与卡面核对 | 代码与测试落点 | 放行结论 |
| --- | --- | --- | --- |
| 阿尔托莉雅·潘德拉贡 (`servant-saber`) | `sc_saber_1` 对魔力（魔术/魔法威力归 0）、`sc_saber_2` 风王结界（隐名 -2 费；同战场对手力量攻击威力归 0；实图 `sc_saber_2.png` 已目视核对）、`sc_saber_np` 誓约胜利之剑（高潮回合 +4；第 11 回合获胜直赢） | `abilityRegistry.ts`, `attackSelection.ts`, `saber-nullification.test.ts`, `excalibur.test.ts`, `network-ai.test.ts` | 通过放行 |
| 库·丘林 (`servant-cu-chulainn`) | `sc_cu_1` 贯穿心脏（费用递增、同战场唯一对手直接败北，可被幸运挡下）、`sc_cu_2` 战斗续行（效果移动出工坊至非工坊任意地点）、`sc_cu_np` 突穿死翔之枪（战后按对手数补分） | `abilityRegistry.ts`, `attackSelection.ts`, `piercing-heart.test.ts`, `soaring-spear.test.ts` | 通过放行 |
| 美杜莎 (`servant-medusa`) | `sc_medusa_1` 骑乘（0..3 张合法手牌低费追出）、`sc_medusa_2` 魔眼（战前令无特殊攻击对手败北）、`sc_medusa_np` 骑英之缰绳（无视交战抢占目的地双地利） | `ridingChoice.ts`, `preBattleEffects.ts`, `petrifying-eyes.test.ts`, `bellerophon-terrain.test.ts`, `riding-choice.test.ts` | 通过放行 |
| 伊斯坎达尔 (`servant-rider`) | `sc_iskandar_1` 骑乘、`sc_iskandar_2` 神威车轮（弃置所在战场事件并抽 2 选 1 替换，另 1 张洗回）、`sc_iskandar_np` 王之军势（`0..5` 创造并激活 5 张临时 `cardB1` 追击 / `cardQ1` 翻弄威力 2 基础攻击直至回合结束，回合结束不进牌库/弃牌堆） | `armyChoice.ts`, `FateArmyChoice.tsx`, `chariotChoice.ts`, `roundLifecycle.ts`, `army-of-the-king.test.ts`, `FateArmyChoice.test.tsx` | 通过放行 |
| 兰斯洛特 (`servant-berserker`) | `sc_lance_1` 无穷的武练（战斗阶段复制同战场激活的非残留力量/迅捷攻击，自控源额外 +3，无幸运且已败北时禁用）、`sc_lance_2` 被动（魔力不足 8 仍可出技能；令咒归 0 自动展示全部技能并禁用外部真名解放）、`sc_lance_3` 不为一己之荣光（行动阶段花 1 令咒，最省魔耗折算 `min(floor(cost/2), max(0, cost-4))`，直接选中明置非`<每局游戏限一次>`卡牌/技能生成代理直至回合结束） | `copyEffects.ts`, `abilitySource.ts`, `commands.ts`, `reducer.ts`, `power.ts`, `playerView.ts`, `lancelot-copy.test.ts`, `FateArmyChoice.test.tsx` | 通过放行 |
| 韦伯·维尔维特 (`m_waver`) | `s1` 鉴识眼（无视新都首张暗置事件）、`s2` 战略部署（前哨抽 2）、`s3` 调查（前哨看目标手牌并将 1 张置于牌库顶，次轮禁用）；升华技仅由未开放的莎士比亚触发 | `playerView.ts`, `investigationChoice.ts`, `master-stage-abilities.test.ts`, `investigation-choice.test.ts` | 通过放行 |
| 言峰绮礼 (`m_kirei`) | 双形态切换（隐名时为监督者：`s1` 可看全员未公开从者职阶、`s2` 移动至侦察；显名后为执行者：`s3` 战斗总威力 +2）；升华技仅由未开放的莎士比亚触发 | `abilitySource.ts`, `playerView.ts`, `master-stage-abilities.test.ts`, `FatePlayerDetail.test.tsx` | 通过放行 |

## 3. 基本游戏流程与保留标记

- 核心流程覆盖：身份准备锁角与首发手牌、前哨部署与点位互斥（含双地利占领）、行动阶段双牌明/暗选与能力切换、战斗阶段技能与预设败北拦截、按深山町 → 新都 → 侦察顺序结算、战后令咒选择、8/9/10 回合人数淘汰、第 11 回合胜负及深山町平局决胜（`FateEndgame.tsx` 与 `flow.test.ts`、`endgame-entry.test.tsx`、`natural-round-pipeline.test.ts`）。
- 未开放的 11 名御主与 9 名从者仍保留 `implementationStatus: 'in-progress'`，等待后续批次逐一实装并独立审计。
