# 神秘转移持续效果补充修复记录

日期：2026-11-22

## 范围与优先级

`rulers_cosmos` 在 `SMASHUP_FACTION_IMPLEMENTATION_STATUS` 中标记为 `in_progress`，不属于本轮优先补审的 152 个未标记派系。本记录只记录检查既有审计缺口时发现并修复的确证缺陷，不计入 152 个派系的补审进度。

## 卡面原文

> Play on your minion. Ongoing: At the start of each other player's turn, choose one of your actions in play that gives a talent. This minion may copy that talent immediately. Talent: Transfer one of your actions between this minion and another of your minions.

来源： [AEG《Rulers of the Cosmos》规则页](https://smashup-rulebook.alderac.com/wiki/Rulers_of_the_Cosmos)；本地卡面录入见 `public/locales/en/game-smashup.json` 的 `rulers_cosmos_mystic_transference`。

## 缺陷与修复

既有审计记录在 `evidence/smashup/2026-09-18-half-the-battle-four-factions-audit.md` 第 176 行明确记载该牌“待补自身规则链”。复核源码后确认：此前只有主动 `Talent: Transfer...` 注册，没有 `onTurnStart` 注册；卡面 Ongoing 因而完全不执行。

现在注册逐实例 `onTurnStart` 触发，仅在其他玩家回合开始时进入可选响应；响应由该持续行动的控制者处理。候选覆盖场上的基地持续行动和随从附着行动，触发执行前及选择响应时都复核来源牌、控制者、候选牌和天赋执行器仍有效。被复制的天赋以神秘转移所附着的随从和其基地作为执行上下文。

回合边界过滤新增 `turnBoundaryScope: 'otherPlayersTurn'`，避免把事件玩家和响应控制者混为一人；中英文交互提示也已补齐。

## 验证

- `src/games/smashup/__tests__/abilities/half-the-battle.test.ts` 新增两条规则链：其他玩家回合复制随从附着行动天赋、复制基地持续行动天赋。定向运行 `-t "神秘转移"`：3/3 通过（含原有主动天赋测试）。
- `npm run typecheck` 正在复核；完成后在此回填最终结果。
