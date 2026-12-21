# Fate/Domination 卫宫从者领域审计

- 对象：卫宫从者 `servant-archer`
- 游戏：`fate-domination`
- 日期：2026-12-18
- 文档类型：audit

## 来源裁定

Lasengle 官方 FAQ 是本轮的主真相源。

- 官方 FAQ 为 https://www.lasengle.co.jp/games/dominate-grail-war/faq/
- FAQ 的从者牌组清单列出卫宫三张宝具／技能卡为“无限の剣製、偽･螺旋剣、心眼（真）”。
- FAQ 对无限剑制明示“将从者牌组全部加入手牌”，并说明发动战斗结束时收回包括与该牌同时打出的牌在内的全部从者牌。
- FAQ 对心眼（真）明示将敏捷卡左上角的基础威力设为 0。场景和事件获得的加成仍须保留。
- 发行方 2019-07-17 先行体验会的官方投影片由 Famitsu 报道发布，Archer 投影片照片为 https://app.famitsu.com/wp-content/uploads/2019/07/IMG_0140.jpg 。图中三张卡由左至右对应“无限の剣製、偽・螺旋剣、心眼（真）”，左上印刷基础威力依次为 `0`、`4`、`3`。右侧心眼（真）是金色卡面，与本地旧图不一致。

本地中文原图、OCR 和 TTS Workshop 的“从已打出、手牌、牌库、弃牌堆任意组成至多 12 张”文本相互一致。原图与运行时 PNG 的 SHA-256 都为 `325fce344e4e922be58233745d3a1d29152a39a8baaff82cba78150707262dd3`。但 `source-index.md` 只把中文 CHM 标为用户指定的本地规则书，把 Workshop 标为对照源，没有官方授权中文或同版官方卡图的证据。

因此，“至多 12 张”不高于官方“从者牌组全部入手”的语义。官方卫宫从者牌组恰为 12 张攻击牌，不能从本地资料推导出额外的少选、确认、未选牌去向与 AI 选择链，也不能把它作为毕业条件。

## 技能领域结论

| 官方技能 | 本地实现 | 领域结论 | 验证 |
| --- | --- | --- | --- |
| 无限の剣製 | `sc_emiya_np` | 发动回合最多两张。战斗后全部从者攻击牌回手。残留从下一回合允许 0 至 4 张、禁抽、空手关闭。 | `emiya-unlimited-blade-works.test.ts` |
| 偽･螺旋剣 | `sc_emiya_2` | 行动阶段地利乘 3。战斗阶段登记获胜额外 4 战果。每局一次生命周期继续受 `skill-lifetime.test.ts` 覆盖。 | `emiya-unlimited-blade-works.test.ts`、`skill-lifetime.test.ts` |
| 心眼（真） | 当前 `sc_emiya_1` | 领域将同战场对手的迅捷攻击基础威力归零。FAQ 313–318 要求先结算“改变基础威力”的事件，再归零，场景与普通事件加成仍保留。 | `emiya-unlimited-blade-works.test.ts` |

## 名册裁定

领域与名册可以毕业。UI 卡图替换与真房间验收由根会话负责，不再作为领域与名册实施状态的阻塞条件。

`sc_emiya_1` 保留稳定 ID，并已把运行时名称改为官方“心眼（真）”，基础威力同步为官方投影片可辨认的 `3`。旧的本地 PNG 与 OCR 仍为“炽天覆七重圆环”，因此它不能继续作为该技能的视觉资源。虽然领域效果与官方心眼（真）的敏捷基础威力归零规则相符，项目没有同版官方实体卡图或官方授权中文来证明旧资源可替代官方。

官方 FAQ 280–282 明示所有宝具／技能卡在使用时通常需要魔力至少 `8`，因此 `sc_emiya_1` 和 `sc_emiya_2` 的 `req` 已修正为 `8`。Famitsu 的官方投影片可锁定心眼（真）的印刷基础威力为 `3`。两份独立的 2019 零售卡表交叉记录心眼（真）为“威力 3、特殊、魔力 3”，即 https://www.ebios.club/article/468631300.html 的“３　特殊　魔力３　心眼（真）”与 https://moptt.tw/p/BoardGame.M.1567316925.A.7D7 的“心眼(真) 3 特 $3”。因此 `sc_emiya_1.cost` 已修正为 `3`。未检索到可辨认费用字样的原版实拍或开箱图，费用来源等级低于 Lasengle FAQ 与 Famitsu 投影片，但两份独立同期零售卡表一致，足以完成本轮领域数据裁定。

`src/games/fate-domination/data/identityImplementation.ts` 已把 `servant-archer` 加入 `IMPLEMENTED_SERVANT_IDS`。与并行完成的安格拉合并后，`identity-reference.test.tsx` 断言为 14 名已实施从者且没有 `in-progress` 从者。

## 验证边界

- 命令：`node scripts/infra/vitest-cli-safe.mjs run src/games/fate-domination/__tests__/emiya-unlimited-blade-works.test.ts --config vitest.config.core.ts --configLoader native --pool forks --no-file-parallelism --maxWorkers 1`
- 证明范围：三张技能的领域结算、无限剑制残留、AI 零张确认、普通抽牌禁令和宝石换牌例外。
- 未证明范围：真实 UI 入口、同版官方实体卡图、资源视觉与线上发布结果。

## 对外口径

允许说：官方 FAQ 支持无限剑制的全牌组回手和残留领域行为。至多 12 张选择不是官方毕业条件。运行时 `sc_emiya_1` 已更名为官方“心眼（真）”，以官方 FAQ、发行方投影片和两份同期零售卡表完成领域数据核对。卫宫从者已完成领域与名册实施。

禁止说：本地“炽天覆七重圆环”已被证明是官方卫宫卡图。UI 卡图替换和真房间验收仍属于独立工作。
