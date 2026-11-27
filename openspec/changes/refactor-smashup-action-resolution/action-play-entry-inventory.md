# 行动出牌事件调用点清单

这是当前源码的语法扫描快照，不能单凭字段断定真实来源、正文或反制已覆盖；每行仍须追查事件前缀、调用者与续接。未显式标记不等于手牌来源。行号随工作区变化。

| 调用点 | 显式来源 / 去向字段 | 外部正文入口 | 反制入口 |
| --- | --- | --- | --- |
| `src/games/smashup/abilities/all_stars.ts` | 手牌；非无穷循环额外出牌及回手选择 | 正文后续接回手选择 | 内层反制定向通过，完整派系回归运行中 |
| `src/games/smashup/abilities/anansi_tales.ts:374` | fromHandOfPlayerId | 未证实 | 未证实 |
| `src/games/smashup/abilities/anansi_tales.ts:958` | destinationOverride | 未证实 | 未证实 |
| `src/games/smashup/abilities/ancient_incas.ts` | fromDiscard / 场上转牌前缀 | 统一正文入口，正常路径定向通过 | 已开窗口，反制后收尾未通过 |
| `src/games/smashup/abilities/cowboys.ts` | 抽牌提交后从手牌打出 | 统一正文入口 | 反制、JSON 恢复及父子帧关闭定向通过 |
| `src/games/smashup/abilities/diy_clowns.ts` | 沉默 / 跳舞小丑从弃牌堆打出，声明牌库底替代去向 | 统一正文入口，覆盖正文选择及 JSON 恢复 | 跳舞小丑反制定向通过，其他组合待扩展 |
| `src/games/smashup/abilities/diy_killers.ts` 哦 不！！！ | 消灭后的手牌特殊行动 | 已接入事务、正文及响应帧释放 | 真实齐射嵌套反制 / 让过经 JSON 恢复通过；更多响应组合待审 |
| `src/games/smashup/abilities/dragons.ts` | 侧翼攻击转入手牌后打出 | 统一正文入口 | 反制、JSON 恢复及父子帧关闭定向通过 |
| `src/games/smashup/abilities/excellent_movies_teens.ts:2901` | fromDiscard | 未证实 | 未证实 |
| `src/games/smashup/abilities/geeks.ts:273` | 未显式标记 | 未证实 | 未证实 |
| `src/games/smashup/abilities/geeks.ts:785` | 未显式标记 | 同函数调用 | 同函数调用 |
| `src/games/smashup/abilities/geeks.ts:1043` | 未显式标记 | 同函数调用 | 同函数调用 |
| `src/games/smashup/abilities/geeks.ts:2230` | 未显式标记 | 未证实 | 未证实 |
| `src/games/smashup/abilities/goblins.ts:202` | 未显式标记 | 未证实 | 未证实 |
| `src/games/smashup/abilities/half_the_battle.ts:1588` | fromDiscard | 未证实 | 未证实 |
| `src/games/smashup/abilities/half_the_battle.ts:1854` | 未显式标记 | 未证实 | 未证实 |
| `src/games/smashup/abilities/huluwawa.ts:434` | 未显式标记 | 同函数调用 | 未证实 |
| `src/games/smashup/abilities/mega_troopers.ts:1833` | 未显式标记 | 同函数调用 | 未证实 |
| `src/games/smashup/abilities/mega_troopers.ts:1940` | 未显式标记 | 同函数调用 | 未证实 |
| `src/games/smashup/abilities/miskatonic.ts:954` | 未显式标记 | 未证实 | 未证实 |
| `src/games/smashup/abilities/munchkin.ts:490` | 未显式标记 | 未证实 | 未证实 |
| `src/games/smashup/abilities/munchkin.ts:2462` | 未显式标记 | 未证实 | 未证实 |
| `src/games/smashup/abilities/munchkin.ts:2586` | 未显式标记 | 未证实 | 未证实 |
| `src/games/smashup/abilities/munchkin.ts:2881` | 未显式标记 | 未证实 | 未证实 |
| `src/games/smashup/abilities/sheep.ts:265` | 未显式标记 | 同函数调用 | 未证实 |
| `src/games/smashup/abilities/sheep.ts:514` | 未显式标记 | 同函数调用 | 未证实 |
| `src/games/smashup/abilities/steampunks.ts` 机械师 | 弃牌转手前缀、原牌入事务 | 正文传递弃牌来源 | 反制及 JSON 恢复定向通过 |
| `src/games/smashup/abilities/steampunks.ts:889` | 未显式标记 | 同函数调用 | 未证实 |
| `src/games/smashup/abilities/steampunks.ts:962` | 未显式标记 | 同函数调用 | 未证实 |
| `src/games/smashup/abilities/steampunks.ts:1061` | 未显式标记 | 同函数调用 | 未证实 |
| `src/games/smashup/abilities/titans.ts:1386` | 未显式标记 | 同函数调用 | 未证实 |
| `src/games/smashup/abilities/vampires.ts:1188` | 未显式标记 | 未证实 | 未证实 |
| `src/games/smashup/abilities/vampires.ts:1219` | 未显式标记 | 未证实 | 未证实 |
| `src/games/smashup/abilities/vikings.ts:1349` | 未显式标记 | 同函数调用 | 未证实 |
| `src/games/smashup/abilities/wizards.ts` | 学徒从牌库或手牌、群体附魔转牌 | 前缀提交后统一正文入口 | 反制及抽牌替代定向通过；来源、重放和更多组合待审 |
| `src/games/smashup/abilities/world_champs.ts:846` | 未显式标记 | 未证实 | 未证实 |
| `src/games/smashup/abilities/yuanhou.ts:2556` | fromDiscard | 同函数调用 | 未证实 |
| `src/games/smashup/domain/actionCounter.ts:709` | 未显式标记 | 未证实 | 未证实 |
| `src/games/smashup/domain/bury.ts:336` | fromBuried | 同函数调用 | 未证实 |
| `src/games/smashup/domain/bury.ts:395` | fromBuried | 同函数调用 | 未证实 |
| `src/games/smashup/domain/duel.ts:682` | 未显式标记 | 同函数调用 | 未证实 |
| `src/games/smashup/domain/duel.ts:740` | 未显式标记 | 同函数调用 | 未证实 |
| `src/games/smashup/domain/reducer.ts:558` | fromDiscard, fromStored | 未证实 | 同函数调用 |
| `src/games/smashup/domain/reducer.ts:1056` | 未显式标记 | 未证实 | 同函数调用 |

## 已追查：Munchkin 手牌特殊行动

- `lastCallSpecial`、`cunningPlanSpecial`、`salvageSpecial`、`potionOfParalysisSpecial` 均从当前玩家手牌发出行动出牌事实，然后执行各自的特殊正文；其事件由调用方协调，不能把同一来源再次出牌。
- `ACTIVATE_SPECIAL` 真实命令曾与上述正文各发一次同 UID 出牌事件；已加回归并在共享入口合并为一次，保留事件中的目标。
- `ACTIVATE_SPECIAL` 手牌行动现进入正式反制与正文事务；对应 Munchkin 正常、反制和恢复回归已通过，其他手牌特殊行动仍须按入口覆盖。

## 已追查：阿南西额外行动

- `buildExtraActionPlayEventsFromHand` 用于收集故事的无目标、基地目标、随从目标三条路径，直接声明他人手牌来源且不制造赠牌事实；随后由 `appendActionOnPlayResolution` 接入正文和反制。融合牌选择行动面也走这条链。
- 完美的礼物 / 蜘蛛阿南西先从牌库选中原牌，产生转牌前缀和额外行动事件，以 `destinationOverride: hand` 与正文后赠牌续接指定最终去向，同时请求反制窗口。两条路径都需要父正文恢复、内层反制与最终去向的完整事务；当前测试仍有反制帧或最终弃置红测，不能当作通过。

## 已追查：印加及埋藏入口

- 印加 `buildPlayBaseActionResult` 供结绳文字从弃牌堆、羊驼转移后重打基地行动使用；现接入统一反制和正文入口，羊驼转牌前缀参与顺序预归约并随事件提交。正常重打、JSON 恢复及反制窗口中原牌唯一性已作定向验证；反制结束、最终归位及完整嵌套顺序仍需通过回归，不能视为迁移完成。
- 埋藏行动两个入口携带 `fromBuried`；回合开始揭开标准行动及须选择随从的持续行动均已接入反制。真实入口定向测试覆盖反制、让过、无反制、借牌拥有者、JSON 恢复和选择后的事件回放；基地持续行动及更多嵌套组合仍须核验。
