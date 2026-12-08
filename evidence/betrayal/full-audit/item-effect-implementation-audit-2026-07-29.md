# 小黑屋物品效果实现审计（2026-07-29）

> 2026-12-07 补证（重掷/全量回归）：兔脚/幸运硬币/恐怖玩偶配合多阶段 `allTraitChecks`（吊死鬼第 1–4 项检定正反重投）与神秘电梯无目的地原地停留双向重掷已在领域层闭合；`hanged-man-reroll.test.ts` 4/4、房间/电梯 3 套件 64/64、[Board.foundation.test.tsx](src/games/betrayal/__tests__/Board.foundation.test.tsx) 211/211，以及全量 Betrayal Vitest 76 文件 1420/1420 实跑通过。

> 2026-12-07 补证：头骨失败后兔脚重投仍失败时，只有赤红杰克的死亡叛徒会释放杰克之灵，木乃伊作祟叛徒不再错误生成；`temp/betrayal-p3-mummy-jack-skull-red.log` 记录原错误，`temp/betrayal-p3-mummy-jack-skull-green.log` 覆盖木乃伊、杰克及灰尘相关 83 项。`temp/betrayal-p4-mummy-confirm.log` 另覆盖木乃伊叛徒伤害预置后的页面重投、等待及实际确认，截图 `temp/betrayal-p4-mummy-skull-before-confirm.jpg` 和 `temp/betrayal-p4-mummy-skull-confirmed.jpg` 待人工审阅；不代表自然完整对局。

> 2026-12-07 补证：灰尘作祟中炸药队列的永久叛徒死亡后，先生成狂热病患，再处理下一名受害者；`temp/betrayal-p3-dust-dynamite-queue-red.log` 记录原遗漏，`temp/betrayal-p3-dust-dynamite-queue-green.log` 覆盖该场景及灰尘死亡保护相关 122 项。该补证为领域测试，尚不外推页面或其他作祟。

> 2026-12-07 补证：炸药多目标队列先完成每名受害者的伤害和头骨重投，再判断作祟终局；玩家确认头骨骰后，队列交给下一名受害者。`temp/betrayal-p3-dynamite-queue-general-suite.log` 和 `temp/betrayal-p3-dynamite-queue-skull-cases.log` 覆盖领域与头骨失败/救回，`temp/betrayal-p3-queue-confirm-e2e.log` 覆盖页面玩家使用兔脚、确认后 AI 分配下一人的伤害；该页面从伤害队列代表态开始，截图 `temp/betrayal-p3-dynamite-queue-skull.jpg`、`temp/betrayal-p3-dynamite-queue-settled.jpg` 待视觉审阅。

> 2026-12-07 补证：灰尘作祟代表态中，炸药对同板块探索者和狂热病患分别进行速度检定，探索者失败进入 4 点物理伤害分配，怪物失败进入眩晕，炸药从持有区移除；`temp/betrayal-p3-dynamite-mixed-2.log`。该证据是领域测试，不外推混合目标的真实页面或其他怪物规则。

> 2026-12-07 回归：事件、物品、武器、全部已支持作祟的领域套件及 AI 共 24 套件、925 项通过（`temp/betrayal-p3-domain-items-full.log`）。该数字仅覆盖各测试列明的行为，不替代下文尚未实证的组合与真实页面验证。

> 2026-07-29 接续边界：本文件只作为 22 张官方物品牌下游效果消费审计索引，消费 `full-deck-data-intake-contract.md` 已锁对象、当前代码和测试证据；它不替代 74 张发现牌 S0 主合同，不授权新增物品实现、Board/UI、E2E 或截图，也不能证明物品牌或整牌库完成。

> 2026-12-06 补证：赤红杰克「了解杰克」原先只记录总点，无法正确展示或重投骰子；现在记录实际骰面并按重投最终结果恢复或授予知识。`temp/betrayal-p3-jack-learn-rerolls-2.log` 覆盖兔脚失败转成功、恐怖玩偶成功转失败、幸运硬币空白精神伤害；本地页面代表态 `temp/betrayal-p3-jack-learn-three-e2e.log` 覆盖兔脚链及房间真实点击调查，截图 `temp/betrayal-p3-jack-learn-rabbit.jpg` 待审。其他作祟行动的重投和终局仍需逐项检查。

> 2026-12-06 补证：灰尘寻找解药与治愈检定按最终骰结果恢复研究进度和疾病交换；回滚所需隐藏快照不进入玩家视图。`temp/betrayal-p3-dust-reroll-new.log`、`temp/betrayal-p3-dust-terminal-gate-green.log` 和 `temp/betrayal-p3-dust-search-doll.log` 分别覆盖隐私、待定终局及幸运硬币伤害、成功重投为失败；`temp/betrayal-p3-dust-coin-skull-rabbit.log` 覆盖头骨保护及兔脚救回；`temp/betrayal-p3-dust-reroll-ai.log` 覆盖脱敏 AI；真实页面代表态 `temp/betrayal-p3-dust-exchange-full-e2e-4.log`，截图 `temp/betrayal-p3-dust-search-rabbit.jpg`、`temp/betrayal-p3-dust-terminal-rabbit.jpg` 待审。其他作祟及更多死亡保护组合仍待核查。

> 2026-12-06 补证：躲猫猫失败伤害分配前支持兔脚、恐怖玩偶和幸运硬币重投，按最终点数恢复或移除指定石像，并依次分配硬币精神伤害和躲猫猫一般伤害。`temp/betrayal-p3-peekaboo-rerolls.log`、`temp/betrayal-p3-peekaboo-coin-skull.log`、`temp/betrayal-p3-peekaboo-ai.log` 覆盖重投、终局/头骨与 AI；本地页面代表态 `temp/betrayal-p3-peekaboo-rabbit-e2e.log`，截图 `temp/betrayal-p3-peekaboo-rabbit.jpg` 待审。其他作祟重投仍待逐项检查。

> 2026-12-06 补证：研究驱魔失败由直接扣属性改为可分配精神伤害，头戴耳机可减伤，兔脚、恐怖玩偶和幸运硬币按重投结果回滚法阵并处理伤害。`temp/betrayal-p3-jack-study-rerolls.log`、`temp/betrayal-p3-jack-study-skull-cases.log`、`temp/betrayal-p3-jack-study-ai.log` 覆盖重投、最后英雄头骨救回/失败及 AI；本地真实页面 `temp/betrayal-p3-jack-study-rabbit-e2e.log`、`temp/betrayal-p3-jack-study-original-e2e.log`，截图 `temp/betrayal-p3-jack-study-rabbit.jpg` 待审。

> 2026-12-06 补证：最终驱魔失败先确认检定，再按英雄逐人处理身体伤害与盔甲；支持三种重投物品、AI，驱魔者在硬币伤害中死亡或头骨保护后仍继续结算。`temp/betrayal-p3-jack-exorcise-new.log`、`temp/betrayal-p3-jack-exorcise-actor-death-green.log`、`temp/betrayal-p3-jack-exorcise-coin-skull.log`、`temp/betrayal-p3-jack-exorcise-ai.log` 为领域和 AI 证据；页面代表态 `temp/betrayal-p3-jack-exorcise-full-e2e.log`，截图 `temp/betrayal-p3-jack-exorcise-rabbit.jpg`、`temp/betrayal-p3-jack-exorcise-win.jpg` 待审。

> 2026-12-06 补证：最终驱魔反扑触发奇异护符，而胸针转为精神伤害后不触发，见 `temp/betrayal-p3-jack-amulet-brooch.log`；驱魔伤害、牙齿项链与神秘秒表额外回合依次结算，见 `temp/betrayal-p3-jack-stopwatch-tooth.log`。这些测试不外推其他作祟或全部伤害来源。

> 2026-12-06 补证：断手的 2 点身体伤害先应用盔甲减伤，胸针转为精神伤害后不触发奇异护符，见 `temp/betrayal-p3-hand-armor-brooch.log`。

> 2026-12-06 补证：调查杰克可选择线索接收英雄，研究驱魔可选择使用未放置的法阵或移动指定法阵，重投保留玩家选择；非法目标由领域校验拒绝。`temp/betrayal-p3-jack-target-unit.log`、`temp/betrayal-p3-jack-circle-green.log` 为领域证据，`temp/betrayal-p3-jack-target-e2e.log`、`temp/betrayal-p3-jack-circle-e2e.log` 为本地页面代表态；截图 `temp/betrayal-p3-jack-target-teammate.jpg`、`temp/betrayal-p3-jack-circle-move.jpg` 待审。

> 2026-12-06 补证：炸药与十字弓的相邻目标不再把仅由秘密通道连接的房间纳入，领域测试 `temp/betrayal-p3-weapon-range-green-2.log` 覆盖两者；`temp/betrayal-p3-dynamite-e2e-3.log` 覆盖炸药页面目标排除、合法目标、消耗和伤害分配。该链为本地代表态，十字弓页面选中、合法目标、骰盘确认后的攻击动画见 `temp/betrayal-p3-crossbow-e2e-4.log`；炸药怪物伤害已有领域测试但组合及其他消费者仍按下文待核。

> 2026-12-06 补证：修复炸药使木乃伊错误击晕；木乃伊依剧本免受炸药影响，同板块失败探索者仍承受物理伤害，结果提示免疫。领域红绿 `temp/betrayal-p3-mummy-dynamite-red.log` / `temp/betrayal-p3-mummy-dynamite-green.log`，本地页面代表态 `temp/betrayal-p3-mummy-dynamite-e2e.log`。

> 2026-12-06 补证：事件、炸药与地图目标界面提供可选范围及无效板块原因；地狱蝙蝠、炸药、地图及别名的本地页面代表态断言见 `temp/betrayal-p3-target-reasons-e2e.log`。这不覆盖全部作祟限制和所有无目标状态。

> 2026-12-06 补证：着火的人连续物理/精神伤害分别被盔甲与头戴耳机减免的领域链见 `temp/betrayal-p3-burning-reduction-unit.log`；神秘秒表额外回合前先完成牙齿项链选择并将行动权交还同一玩家见 `temp/betrayal-p3-necklace-stopwatch.log`。其余伤害来源和时序组合仍待逐项核实。

> 2026-12-06 补证：重掷、灰尘事件死亡保护及作祟消费相关 5 套件 287 项通过（`temp/betrayal-p3-item-consumers.log`）；祝福房间事件检定经兔脚重掷仍保留加骰来源（`temp/betrayal-p3-blessing-rabbit.log`）。通过范围以各测试实际分支为准，不代表所有组合已覆盖。

> 2026-12-06 补证：7 号破咒未达 5 点时，兔脚、恐怖玩偶和幸运硬币重投可更新结果；幸运硬币剩余空白的伤害及头骨保护、最后英雄用兔脚重投头骨的终局顺序有领域回归。兔脚代表链有真实页面证据 `temp/betrayal-p3-mirror-rabbit-e2e-2.log`；其余复杂组合未作页面证明，其他作祟特殊行动重投仍需逐项完成。

> 2026-12-06 补证：木乃伊作祟的寻找真名与学习驱逐法术属性检定已接入重投回滚，分别有兔脚和恐怖玩偶领域测试；兔脚从真实页面重投真名检定并获得知识标记见 `temp/betrayal-p3-mummy-reroll-e2e.log`。驱逐木乃伊的神志对抗亦修正兔脚重投并补充页面胜利链（`temp/betrayal-p3-mummy-banish-e2e.log`）。截图 `temp/betrayal-p3-mummy-name-rabbit.jpg`、`temp/betrayal-p3-mummy-banish-rabbit.jpg` 待视觉审阅；其他作祟行动不能由此外推。

> 2026-12-06 补证：砸毁魔法相机的属性检定现在支持兔脚、恐怖玩偶及幸运硬币重投，并按检定前状态还原相机及其持有人；幸运硬币附加伤害、头骨及最后英雄终局有领域回归。兔脚失败转成功的页面代表链见 `temp/betrayal-p3-camera-smash-reroll-e2e.log`，截图 `temp/betrayal-p3-camera-smash-rabbit.jpg` 待视觉审阅；其他相机作祟行动重投仍待核查。

> 2026-12-06 补证：相机作祟叛徒拍照检定重投时，本质状态和所选属性奖励按检定前状态回滚再结算；兔脚正反分支、恐怖玩偶和幸运硬币成功分支有领域回归，页面失败后兔脚重投成功见 `temp/betrayal-p3-camera-photo-reroll-e2e.log`，截图 `temp/betrayal-p3-camera-photo-rabbit.jpg` 待视觉审阅。幸运硬币后续伤害组合仍需验证。

> 2026-12-06 补证：幻影摄影师神志攻击改为展示英雄防御骰和对方总点，由受害英雄分配精神伤害；兔脚重投可重算伤害及摄影师眩晕，耳机减伤、胸针、头骨、最后英雄终局、单只怪物一次攻击和英雄 AI 推进有领域回归。`temp/betrayal-p3-phantom-source-e2e-3.log` 验证叛徒页面从视线选目标发动攻击；`temp/betrayal-p3-phantom-online-focus-e2e-2.log` 在正式联机英雄页面验证兔脚重投、伤害分配及确认后交还行动，联机初始攻击通过领域命令预置。截图 `temp/betrayal-p3-phantom-online-damage.jpg` 待视觉审阅。两条页面链不是同一局的连续联机链；怪物完整回合及更多装备组合仍需验证。

> 2026-12-06 补证：相机作祟最后英雄因事件伤害死亡时，伤害分配后判叛徒胜利；头骨及兔脚的存活／死亡分支有领域回归。正式联机英雄页面的预置事件伤害代表态见 `temp/betrayal-p3-camera-event-defeat-e2e.log`，截图 `temp/betrayal-p3-camera-event-defeat.jpg` 待视觉审阅；此证据不代表事件自然抽取到终局的整局链。

> 2026-12-06 补证：天使之羽替代属性检定总点后，兔脚等重投物品不得重投不存在的骰子，骰盘显示替代结果而不生成实体骰或播放骰子音效；事件、7 号破咒和木乃伊真名检定有领域回归。倒塌房间结束回合检定现正确消费天使之羽：高点保留位置、低点仍坠落并分配伤害；书本替代属性和祝福加骰亦有领域回归。页面链见 `temp/betrayal-p3-mirror-feather-final-e2e.log` 和 `temp/betrayal-p3-collapsed-feather-e2e.log`，截图 `temp/betrayal-p3-mirror-feather-no-dice.jpg`、`temp/betrayal-p3-mirror-feather-win.jpg`、`temp/betrayal-p3-collapsed-feather-no-dice.jpg` 待视觉审阅。其他房间和作祟组合仍按实际覆盖核查。

## 审计范围

本文件只审 `src/games/betrayal` 当前 22 张官方物品牌的效果实现消费情况，不审预兆牌、事件牌、房间效果、木乃伊剧本中段和 UI/E2E 截图闭环。当前对象为：魔法相机、恐怖玩偶、奇怪的药品、镜子、急救包、幸运硬币、皮夹克、牙齿项链、手电筒、头戴耳机、奇异护符、胸针、枪、十字弓、骨制钥匙、神秘秒表、地图、砍刀、电锯、炸药、天使之羽、兔脚。

本文件不重新录入图包或规则来源，不新增玩法实现。当前只消费已有合同、代码、测试和 evidence。

## 结论等级

结论等级：`item-effect-matrix-indexed / mixed-domain-verified / downstream-open`。

含义：22 张物品已经进入当前运行池，且多数有 L1 结构入口和 L2 领域代表链；但逐物品 UI 承接、攻击/作祟/死亡保护/交易/房间伤害组合、真实入口 E2E 和截图链仍未闭合。不能把“22 张数量对齐”或“有领域代表链”说成整物品牌库完成。

## 权威来源

| 类型 | 当前来源 |
| --- | --- |
| 对象全集 | `evidence/betrayal/full-audit/full-deck-data-intake-contract.md` 第 4 节与 6.13；`evidence/betrayal/full-audit/object-l0-l4-matrix.md` |
| 运行池配置 | `src/games/betrayal/scenarioConfig.ts` 的 22 张 `possessions.item` |
| 主动使用定义 | `src/games/betrayal/possessionEffects.ts` 的 `POSSESSION_USE_EFFECTS` |
| 领域消费 | `src/games/betrayal/game.ts` 的治疗、移动、攻击武器、重掷、伤害替换、伤害减免、额外行动、炸药、天使之羽等消费链 |
| 页面承接 | `src/games/betrayal/Board.tsx` 的持有物说明、动作 rail、攻击武器选择、交易和目标选择承接 |
| 测试证据 | `src/games/betrayal/__tests__/firstScenarioRuntime.test.ts`、`src/games/betrayal/__tests__/Board.foundation.test.tsx`、既有 E2E evidence |
| 2026-07-31 静态复核 | 临时 `npx tsx -` 矩阵脚本直接导入 `BETRAYAL_DISCOVERY_POOLS.possessions` 与 `POSSESSION_USE_EFFECTS`，对 22 张物品 + 9 张预兆的 31 张可持有牌做消费者组映射 |

## 逐项结论

| 物品 | 主要效果桶 | 当前实现消费 | 证据等级 | 残余范围 |
| --- | --- | --- | --- | --- |
| 魔法相机 | 属性检定替代、作祟 33 归属 | 已有合同和代表链；新增摄影师、作祟或属性检定消费者时需回查 | `covered-by-existing-contract / consumer-review-on-change` | 不新增消费者时不重审；新增作祟或属性检定消费者时补组合。 |
| 恐怖玩偶 | 最近属性检定全骰重掷 | 已有最近属性检定重掷入口；固定骰、攻击、作祟检定不放行；当前树 Board 组件代表链已证明选中恐怖玩偶后，最近属性检定骰盘会为全部骰子生成可重掷目标；真实入口 E2E 已证明从牌桌持有区点恐怖玩偶后开放全部骰子，点击任一骰子会重掷全部属性检定骰，回滚原分支并按新骰重算最终属性 | `L3 real-entry representative / partial-combo` | 作祟特殊行动属性检定通用回滚快照和更多重掷消费者组合未闭合。 |
| 奇怪的药品 | 埋葬后治疗力量/速度 | `POSSESSION_USE_EFFECTS` 治疗类主动使用链已承接；灰尘主动持有牌 E2E 已证明真实页面无需目标即可使用、埋葬并恢复力量/速度 | `L3 representative / partial-combo` | 死亡保护、交易限制和更多作祟状态组合仍需再审；不能外推全部治疗物品。 |
| 镜子 | 埋葬后治疗知识/神志 | 规则合同为“在你的回合内，可以埋葬此镜子；若如此做，治疗你的知识和神志”；本轮灰尘主动持有牌 E2E 已证明真实页面显示知识/神志自疗预览，使用后埋葬并恢复知识/神志 | `L3 representative / partial-combo` | 伤害后治疗、更多回合时点、作祟状态、交易限制和死亡保护组合仍待补。 |
| 急救包 | 同房治疗任意属性 | 治疗自己或同房探索者的已有消费者链；本轮灰尘主动持有牌 E2E 已证明真实页面可点同房探索者、预览治疗并在使用后埋葬 | `L3 representative / partial-combo` | 死亡保护、交易限制和更多作祟 / 受伤状态组合仍需随新增消费者审。 |
| 幸运硬币 | 空白骰重掷、空白精神伤害 | 已覆盖事件/房间属性检定空白骰重掷、空白后精神伤害、倒塌房间组合代表链；当前树 Board 组件代表链已证明选中幸运硬币后，最近属性检定骰盘只高亮空白骰，非空白骰不会生成可重掷目标；真实入口 E2E 已证明从牌桌持有区点幸运硬币后只开放空白骰目标，点击任一空白骰会重掷所有空白骰，且重投后每个空白进入精神伤害分配 | `L3 real-entry representative / partial-combo` | 作祟特殊行动、死亡保护和更多伤害分配组合未闭合。 |
| 皮夹克 | 防御攻击额外 1 骰 | 防御攻击最小运行链存在；当前树 Board 组件代表链已证明真实攻击入口结算后，攻击投骰复盘显示进攻总点、防御总点和防御额外 1 骰；真实入口 E2E 已证明攻击持有皮夹克的叛徒时复盘显示防御额外 1 骰，随后进入真实物理伤害分配并收口回牌桌 | `L3 real-entry representative / partial-combo` | 怪物攻击、作祟攻击和更多攻击来源组合未闭合。 |
| 牙齿项链 | 回合结束濒死属性 +1 | 回合结束触发、濒死属性筛选、选择后提升、跳过和非法属性拒绝存在；当前树 Board 组件链已证明选择面板显示濒死属性、确认前不可提交、跳过无需先选属性，真实入口 Playwright / 截图链已证明点击牌桌“结束回合”后弹出牙齿项链选择，且只开放濒死力量，确认后力量轨 +1、pending 清空并交给下一位 | `L3 real-entry representative / partial-combo` | 作祟回合、房间回合末、怪物回合和死亡保护组合未闭合。 |
| 手电筒 | 事件属性检定额外骰 | 事件属性检定消费者已有代表链 | `covered-by-existing-contract / consumer-review-on-change` | 新增事件属性检定消费者时逐项确认是否加骰。 |
| 头戴耳机 | 精神伤害 -1 | 精神伤害减免已有消费者链；Board 组件代表链覆盖伤害分配页显示原始精神伤害、头戴耳机减免和实际分配数；真实入口 Playwright / 截图链已补：指环精神攻击造成精神伤害后，受伤玩家页面显示原始伤害、头戴耳机减免来源和实际待分配点数，并可按减免后伤害分配收口。 | `L3 real-entry representative / partial-combo` | 更多精神伤害来源、死亡保护和作祟精神伤害组合仍未闭合。 |
| 奇异护符 | 承受物理伤害后获得 1 神志 | 已覆盖实际承受物理伤害后获得神志，并排除通用伤害和直接属性降低误触发；当前树 Board 摘要会明示“实际承受物理伤害后 +1 神志”，物理伤害分配日志会显示奇异护符触发；真实入口 Playwright / 截图链已补：无武器物理攻击造成实际物理伤害后，受伤玩家分配伤害并触发奇异护符获得 1 点神志，日志 / 反馈可见。 | `L3 real-entry representative / partial-combo` | 减伤、死亡保护、作祟物理伤害和更多物理伤害来源组合未闭合。 |
| 胸针 | 物理/精神伤害替换为通用伤害 | 已覆盖物理/精神伤害改写为通用伤害、未声明仍按原伤害类型；当前树 Board 组件代表链已证明伤害分配页默认只显示原伤害属性，开启胸针后切到通用伤害并提交 `useBrooch: true`；木乃伊攻击真实入口已证明强制速度/力量伤害下胸针不适用，页面不显示胸针开关且不会把胸针记为已用；灰尘普通攻击真实入口已证明非强制物理伤害可在受伤玩家页面开启胸针并改为四属性通用伤害；指环攻击真实入口已证明非强制精神伤害可在受伤玩家页面开启胸针并改为四属性通用伤害 | `min-domain-verified / min-ui-representative / mummy-forced-damage-e2e-boundary / non-forced-physical-damage-e2e-representative / non-forced-mental-damage-e2e-representative / partial-combo` | 更多伤害来源、减伤叠加、死亡保护 / 作祟伤害组合未闭合。 |
| 枪 | 视线速度攻击，失败不反伤 | 已覆盖速度攻击、视线目标、失败不反伤和用后交易限制；当前组件断言证明枪选中后才画武器视线线；真实入口 E2E 已证明从攻击武器入口选择枪后显示视线连线，视线叛徒目标高亮，结算记录为速度攻击、物理伤害且失败不反伤，并在伤害分配后收口回牌桌 | `L3 real-entry representative / partial-combo` | 更多视线边界、怪物目标、作祟攻击和多武器组合未闭合。 |
| 十字弓 | 同板块/相邻速度攻击，失败不反伤 | 已覆盖同板块/相邻目标、速度攻击、失败不反伤和用后交易限制；当前树 E2E 已证明相邻叛徒目标高亮且不画视线线 | `min-verified / partial-combo` | 相邻边界、怪物目标、作祟攻击和多武器组合未闭合；旧“弩 / 十字弓视线”证据只保留为历史旧口径。 |
| 骨制钥匙 | 穿墙移动并埋葬 | 规则合同为“移动时可穿过一格同层相邻墙体”；当前树领域限制已消费已发现 / 同层 / 相邻 / 非普通连门，Board 组件与真实页面 E2E 已证明打开移动模式可看到穿墙目标、点击后移动结算并回到默认牌桌 | `L3 representative / partial-combo` | 墙体 / 门位 / 同层 / 相邻限制全组合、作祟地图规则、特殊移动限制和埋葬随机分支仍待补。 |
| 神秘秒表 | 作祟后埋葬，回合结束后再行动一轮 | 规则合同为“在你的回合内，可以埋葬此秒表；若如此做，在本回合结束后再进行一轮行动；只能在作祟开始后使用”；本轮灰尘主动持有牌 E2E 已证明真实页面可使用并埋葬，写入额外行动等待状态，点击结束回合后仍回到当前玩家行动 | `L3 representative / partial-combo` | 更多作祟、怪物回合、房间回合末和额外行动交接组合未闭合。 |
| 地图 | 埋葬后移动到已发现房间 | 地图类目标选择已有代表链；本轮灰尘主动持有牌 E2E 已证明地图及 `notebook / journal / manuscript` 三个 alias 可从真实房间板块选择已发现目标；alias 不计官方 22 张独立物品 | `L3 representative / duplicate-alias-guarded / partial-combo` | 墙体/门位/跨楼层、作祟地图限制和骨制钥匙等移动消费者仍需再审。 |
| 砍刀 | 近战武器，攻击结果 +1 | 攻击武器消费者已有代表链；当前树 E2E 已复跑真实页面选择砍刀、叛徒高亮、投骰反馈和使用后状态 | `covered-by-existing-contract / partial-combo` | 多武器互斥全排列、交易限制和更多攻击来源组合未闭合。 |
| 电锯 | 攻击额外 1 骰 | 已覆盖攻击额外骰和用后交易限制；真实入口 E2E 已证明从攻击武器入口选择电锯后，同房叛徒目标高亮，攻击骰盘为力量 4 + 额外 1 骰共 5 骰，造成物理伤害并在伤害分配后收口回牌桌 | `L3 real-entry representative / partial-combo` | 怪物目标、作祟攻击和多武器互斥组合未闭合。 |
| 炸药 | 代替攻击，选当前/相邻房间，群体速度检定，埋葬 | 已覆盖代替常规攻击、目标板块、每名探索者/怪物分别速度检定、失败物理伤害和怪物受伤后端；当前树已补真实页面代表链：动作 rail 进入炸药房间目标态，当前 / 相邻已发现房间本体高亮，点击房间板块后消耗炸药、埋葬并让失败探索者进入 4 点物理伤害分配 | `L3 real-entry representative / partial-combo` | 非法原因展示、更多怪物 / 作祟组合、特殊免疫和墙体 / 门位相邻边界未闭合。 |
| 天使之羽 | 埋葬后选择 0-8 作为下一次非战斗属性检定结果 | 规则合同为“当你被要求进行一次属性检定时，可以埋葬此天使之羽；选择一个 0-8 之间的数字，使用该数字作为投骰结果；仍可以应用相关属性加成”；本轮补正式页面 0-8 数字选择，E2E 已证明未选数字时使用按钮禁用，选择 6 后埋葬并写入下一次非战斗检定替代总点数 | `L3 representative / partial-combo` | 攻击/作祟检定边界、房间回合末组合、额外骰是否属于相关加值的规则裁定仍待补。 |
| 兔脚 | 最近投骰重掷 | 兔脚重掷已有跨事件、房间、攻击、死亡保护等代表消费者 | `broad-domain-covered / consumer-review-on-change` | 新增骰子消费者必须逐项确认是否允许兔脚重掷，不能默认全开。 |

## 验证证据

| 检查 | 结果 |
| --- | --- |
| 22 张物品结构入口 | `firstScenarioRuntime.test.ts` 中“当前 22 张物品牌均登记真实能力入口而不是只登记翻牌确认”覆盖主动使用、攻击武器、被动/特殊消费者入口矩阵。 |
| 主动使用链 | `possessionEffects.ts` 覆盖奇怪的药品、镜子、急救包、地图、神秘秒表、天使之羽等主动使用入口；本轮灰尘主动持有牌 E2E 已覆盖急救包、奇怪的药品、镜子、地图及三张 alias、神秘秒表、天使之羽、书本、面具的真实页面代表链；其他物品多由 `game.ts` 的攻击、重掷、伤害或作祟消费者承接。 |
| 领域代表链 | `firstScenarioRuntime.test.ts` 已覆盖恐怖玩偶、胸针、奇异护符、幸运硬币、牙齿项链、枪、十字弓、神秘秒表、炸药、天使之羽等定向领域链。 |
| 恐怖玩偶 Board 组件回归 | `Board.foundation.test.tsx -t "恐怖玩偶"`：1 passed / 143 skipped；覆盖真实页面选中恐怖玩偶后，最近属性检定骰盘为全部骰子生成重掷目标，0/1/2 三颗骰子均可选。 |
| 恐怖玩偶真实入口 / 截图链 | `npx eslint e2e/betrayal/scary-doll-reroll.e2e.ts` 0 errors；`npm run test:e2e:file -- e2e/betrayal/scary-doll-reroll.e2e.ts` 1 passed。截图位于 `evidence/山屋惊魂-恐怖玩偶重掷完整链路/`，证明真实页面中恐怖玩偶可从持有区选中，三颗 0 点属性检定骰均可重掷，点击任一骰子后结果更新为 2/2/2，总点数 6，知识 +1，旧速度惩罚被回滚，恐怖玩偶标记为本回合已用并清空选骰层。 |
| 幸运硬币真实入口 / 截图链 | `npx eslint e2e/betrayal/lucky-coin-reroll.e2e.ts` 0 errors；`npm run test:e2e:file -- e2e/betrayal/lucky-coin-reroll.e2e.ts` 1 passed。截图位于 `evidence/山屋惊魂-幸运硬币重掷完整链路/`，证明真实页面中幸运硬币可从持有区选中，只开放第 1 / 第 3 颗空白骰目标，非空白第 2 颗骰不可选；点击任一空白骰会重掷所有空白骰，重投后仍有 1 个空白时进入 1 点精神伤害分配，选择神志并确认后回到牌桌、选骰层清空。 |
| 胸针 Board 组件回归 | `Board.foundation.test.tsx -t "胸针"`：1 passed / 136 skipped；覆盖伤害分配页出现胸针开关、默认物理伤害只显示力量/速度、开启后显示力量/速度/知识/神志、确认命令带 `useBrooch: true`。 |
| 胸针木乃伊强制伤害真实入口 | `mummy-rampage-monster-actions.e2e.ts -g "木乃伊攻击奖励造成强制伤害时，持有胸针也不能改为通用伤害"`：1 passed；截图 `30-木乃伊攻击胸针强制伤害分配页.jpg` 与 `31-木乃伊攻击胸针强制伤害结算后反馈.jpg` 证明受伤英雄持有胸针时，木乃伊强制伤害页不显示胸针开关、不开放知识/神志，结算后胸针未记为已用。 |
| 胸针灰尘普通攻击真实入口 | `the-dust-ordinary-attack-death.e2e.ts` 整文件：2 passed；其中 `防御方持有胸针时，普通攻击物理伤害可从真实页面改为通用伤害` 通过；截图 `04-普通攻击胸针通用伤害分配面板.jpg` 与 `05-普通攻击胸针通用伤害结算反馈.jpg` 证明非强制普通攻击物理伤害可在真实页面开启胸针、改为通用伤害并分配到知识后结算回牌桌。 |
| 胸针指环精神伤害真实入口 | `non-p0-representative.e2e.ts -g "胸针精神伤害真实链路"`：1 passed；截图 `01-指环攻击胸针通用伤害分配面板.jpg` 与 `02-指环攻击胸针通用伤害结算反馈.jpg` 证明非强制精神伤害可在真实页面开启胸针、改为通用伤害并结算回牌桌。 |
| 奇异护符 Board / 日志回归 | `firstScenarioRuntime.test.ts -t "奇异护符"`：12 passed / 682 skipped；`Board.foundation.test.tsx -t "持有物卡片会暴露"`：1 passed / 136 skipped；覆盖物理伤害后神志 +1、日志出现“奇异护符使神志 +1”、持有区摘要明示常规物理伤害触发。 |
| 页面承接 | `Board.tsx` 有持有物说明、攻击武器选择、动作 rail、交易/目标相关状态；但这只说明页面有承接入口，不等于逐物品真实 UI/E2E 完整闭合。 |
| 本轮新增验证 | 续跑 `non-p0-representative.e2e.ts` 中无武器、砍刀、指环、匕首、十字弓相邻攻击和武器禁用原因代表链，均定向 `1 passed`；这些证明攻击武器 UI 代表链恢复到当前规则口径，但不证明 22 张物品逐卡完成。 |
| 本轮新增验证 | `npx tsx -e "import { createDustHauntCore } from './src/games/betrayal/testing/firstScenarioTestUtils.ts'; ..."` 返回 `{"phase":"haunt","hasDust":true,"pendingEventChoice":false,"room":"厨房"}`；`$env:NODE_OPTIONS='--max-old-space-size=8192'; npx eslint src/games/betrayal/Board.tsx e2e/betrayal/the-dust-active-possession-ui.e2e.ts e2e/betrayal/betrayalTestHelpers.ts` 通过；`node scripts/infra/run-e2e-single.mjs ci e2e/betrayal/the-dust-active-possession-ui.e2e.ts` 通过，7 passed；证明灰尘主动持有牌 UI 代表链扩展到 11 张，但不证明全部物品 / 预兆主动能力完成。 |
| 本轮新增验证 | 骨制钥匙当前树补证：`npx eslint src/games/betrayal/Board.tsx src/games/betrayal/__tests__/Board.foundation.test.tsx e2e/betrayal/first-scenario-use-possession.e2e.ts` 0 errors；`firstScenarioRuntime.test.ts -t "骨制钥匙"` 7 passed / 687 skipped；`Board.foundation.test.tsx -t "骨制钥匙\|急救包会在真实页面"` 2 passed / 132 skipped；`first-scenario-use-possession.e2e.ts` 3 passed；截图刷新 6 张。 |
| 本轮新增验证 | 炸药目标板块当前树补证：`node --max-old-space-size=8192 ./node_modules/eslint/bin/eslint.js src/games/betrayal/Board.tsx src/games/betrayal/__tests__/Board.foundation.test.tsx` 0 errors；`Board.foundation.test.tsx -t "炸药\|十字弓\|枪\|砍刀"` 4 passed / 131 skipped；`firstScenarioRuntime.test.ts -t "炸药"` 8 passed / 686 skipped。该补证证明主动作可自动进入炸药房间目标态、点击房间板块走 `dynamite-room` 结算。 |
| 本轮新增验证 | 炸药真实入口 / 截图链当前树补证：`npm run test:e2e:file -- e2e/betrayal/non-p0-representative.e2e.ts "炸药房间攻击真实链路"` 1 passed；`node scripts/infra/vitest-cli-safe.mjs run src/games/betrayal/__tests__/firstScenarioRuntime.test.ts --config vitest.config.core.ts --configLoader native --pool forks --no-file-parallelism --maxWorkers 1 --testTimeout 300000 --hookTimeout 300000 -t "炸药"` 8 passed / 690 skipped；`node scripts/infra/vitest-cli-safe.mjs run src/games/betrayal/__tests__/Board.foundation.test.tsx --config vitest.config.core.ts --configLoader native --pool forks --no-file-parallelism --maxWorkers 1 --testTimeout 300000 --hookTimeout 300000 -t "炸药"` 1 passed / 176 skipped，退出码 0，尾部仍有既有 `ECONNRESET` 噪声；`npx eslint e2e/betrayal/non-p0-representative.e2e.ts` 0 errors。该补证证明真实页面能从动作 rail 进入炸药目标态，当前 / 相邻房间本体高亮，点击相邻房间后消耗炸药、埋葬并进入 4 点物理伤害分配；仍不证明非法原因、特殊免疫、全部怪物 / 作祟或墙体 / 门位边界组合完成。 |
| 本轮新增验证 | 牙齿项链结束回合真实入口 / 截图链当前树补证：`npx eslint e2e/betrayal/tooth-necklace-end-turn.e2e.ts e2e/betrayal/betrayalTestHelpers.ts` 0 errors；`node scripts/infra/vitest-cli-safe.mjs run src/games/betrayal/__tests__/firstScenarioRuntime.test.ts --config vitest.config.core.ts --configLoader native --pool forks --no-file-parallelism --maxWorkers 1 --testTimeout 300000 --hookTimeout 300000 -t "牙齿项链"` 8 passed / 690 skipped；`node scripts/infra/vitest-cli-safe.mjs run src/games/betrayal/__tests__/Board.foundation.test.tsx --config vitest.config.core.ts --configLoader native --pool forks --no-file-parallelism --maxWorkers 1 --testTimeout 300000 --hookTimeout 300000 -t "牙齿项链"` 1 passed / 176 skipped，退出码 0，尾部仍有既有 `ECONNRESET` 噪声；`npm run test:e2e:file -- e2e/betrayal/tooth-necklace-end-turn.e2e.ts` 1 passed。截图位于 `evidence/山屋惊魂-牙齿项链结束回合完整链路/`，证明真实页面点击结束回合后进入牙齿项链濒死属性选择，只开放力量，确认后力量从 1 提到 2 并交给下一位；仍不证明作祟回合、房间回合末、怪物回合或死亡保护组合完成。 |
| 2026-07-31 P0 复核 | `npx vitest run src/games/betrayal/__tests__/firstScenarioRuntime.test.ts -t "当前 22 张物品牌\|恐怖玩偶\|幸运硬币\|牙齿项链\|胸针\|奇异护符\|神秘秒表\|天使之羽\|炸药\|骨制钥匙\|急救包\|镜子\|奇怪的药品\|地图\|武器\|十字弓\|枪\|砍刀\|电锯\|皮夹克\|头戴耳机"`：164 passed / 534 skipped；`npx vitest run src/games/betrayal/__tests__/Board.foundation.test.tsx -t "恐怖玩偶\|幸运硬币\|牙齿项链\|胸针\|奇异护符\|炸药\|骨制钥匙\|急救包\|书本\|十字弓\|枪\|砍刀\|武器\|持有物卡片会暴露"`：19 passed / 158 skipped，退出码 0，尾部仍有既有 `ECONNRESET` 噪声。结论：当前未发现“规则允许但玩家没有入口 / 命令不消费 / 状态不收口”的 P0 物品入口阻塞；残余继续按真实 Playwright / 截图和组合验证分层处理。 |
| 2026-07-31 可持有牌消费者组静态复核 | 临时 `npx tsx -` 矩阵脚本对 31 张可持有牌得到 `unmapped=[]`、`missingRuntime=[]`、`missingTests=[]`；消费者组为主动使用 8 张、武器 6 张、伤害减免 / 改写 5 张、重掷 3 张、交易 1 张、探索声明 / 事件检定辅助 5 张、回合结束 / 特殊行动 2 张、房间攻击 1 张、死亡保护 1 张。脚本当时显示皮夹克、枪、电锯未被 E2E 文件按中文名或 id 直接命中，归类为 P1 真实入口 / 截图补证；不是 P0 运行时消费缺失。本轮后续行已补三张牌的单卡命名真实入口。 |
| 2026-07-31 皮夹克 / 枪 / 电锯真实入口补证 | `npm run test:e2e:file -- e2e/betrayal/non-p0-representative.e2e.ts "枪视线攻击真实链路"` 1 passed，截图 `evidence/山屋惊魂-枪视线攻击完整链路/`；`npm run test:e2e:file -- e2e/betrayal/non-p0-representative.e2e.ts "电锯攻击真实链路"` 1 passed，截图 `evidence/山屋惊魂-电锯攻击完整链路/`；`npm run test:e2e:file -- e2e/betrayal/non-p0-representative.e2e.ts "皮夹克防御真实链路"` 1 passed，截图 `evidence/山屋惊魂-皮夹克防御额外骰完整链路/`。三条证明单卡命名真实入口代表链已补，残余降级为怪物 / 作祟攻击、多武器互斥、视线边界和更多伤害组合。 |
| 2026-07-31 头戴耳机 / 奇异护符真实入口补证 | `npx vitest run src/games/betrayal/__tests__/firstScenarioRuntime.test.ts -t "奇异护符\|头戴耳机"` 20 passed / 678 skipped；`npx vitest run src/games/betrayal/__tests__/Board.foundation.test.tsx -t "头戴耳机\|奇异护符\|持有物卡片会暴露"` 2 passed / 175 skipped，退出码 0，尾部仍有既有 `ECONNRESET` 噪声；`npm run test:e2e:file -- e2e/betrayal/non-p0-representative.e2e.ts "头戴耳机精神减伤真实链路"` 1 passed，截图 `evidence/山屋惊魂-头戴耳机精神减伤完整链路/`；`npm run test:e2e:file -- e2e/betrayal/non-p0-representative.e2e.ts "奇异护符物理伤害真实链路"` 1 passed，截图 `evidence/山屋惊魂-奇异护符物理伤害触发完整链路/`。两条证明单卡命名真实入口代表链已补，残余降级为更多伤害来源、减伤叠加、死亡保护和作祟伤害组合。 |
| 本轮关键截图 | `D:\gongzuo\webgame\BoardGame\evidence\betrayal-the-dust-active-possession-ui\01-十一张主动持有牌入口全集.jpg`：11 张主动持有牌入口可见；`D:\gongzuo\webgame\BoardGame\evidence\betrayal-the-dust-active-possession-ui\14-天使之羽选择替代投骰结果.jpg`：天使之羽显示 0-8 替代结果选择，6 被选中后可使用；`D:\gongzuo\webgame\BoardGame\evidence\betrayal-the-dust-active-possession-ui\15-天使之羽使用后保留替代总点数.jpg`：使用后回到牌桌并保留替代总点数反馈。 |
| 本轮关键截图 | `D:\gongzuo\webgame\BoardGame\evidence\山屋惊魂-骨制钥匙穿墙移动完整链路\03-打开移动模式看到穿墙目标.jpg`：移动模式中可见骨制钥匙穿墙目标；`D:\gongzuo\webgame\BoardGame\evidence\山屋惊魂-骨制钥匙穿墙移动完整链路\06-骨制钥匙移动后回牌桌状态清空.jpg`：结算后底部按钮回到“移动”，未停留在“取消移动”。 |

## 测试语义对账

| 消费桶 | 测试断言证明的最终状态 | 旧测试失效检查 |
| --- | --- | --- |
| 治疗/恢复类 | 使用后目标属性轨提升或恢复，消耗类物品离开持有区，非法目标被拒绝；本轮 E2E 已证明急救包同房目标选择、奇怪的药品无目标使用、镜子自疗知识/神志。 | 未发现旧测试把治疗类误当翻牌确认；死亡保护、交易限制和更多作祟组合仍未覆盖。 |
| 最近属性检定重掷类 | 重掷后原属性检定分支被回滚并按新骰重算；幸运硬币空白结果进入精神伤害分配；当前树 Board 组件代表链已证明恐怖玩偶全骰可选、幸运硬币只允许空白骰；恐怖玩偶真实入口 E2E 已证明从持有区进入重掷、三骰全开、重掷后回写原事件分支与最终属性；幸运硬币真实入口 E2E 已证明从持有区进入重掷、只开放空白骰、重掷所有空白骰并在仍有空白时进入精神伤害分配。 | 未发现旧测试失效；恐怖玩偶和幸运硬币过去缺真实入口证据的结论已失效；恐怖玩偶作祟特殊行动属性检定仍缺通用回滚快照，幸运硬币仍缺作祟特殊行动、死亡保护和更多伤害分配组合。 |
| 攻击武器类 | 显式声明武器后进入已用列表，攻击骰/属性/伤害类型按武器改写；未声明时不自动生效；用后交易受限。 | 旧“弩 / 十字弓视线”测试口径失效，已改为“枪走视线、十字弓走同板块 / 相邻且不画视线线”；多武器互斥全排列和怪物/作祟攻击组合仍未逐项闭合。 |
| 伤害改写/减免类 | 胸针把待分配物理/精神伤害改成通用伤害；当前树 Board 组件代表链已证明玩家页面可以切换为通用伤害并提交 `useBrooch: true`；木乃伊攻击真实入口已证明强制速度/力量伤害下胸针不适用，持有胸针也不会开放通用伤害入口；灰尘普通攻击真实入口已证明非强制物理伤害可开启胸针并改为通用伤害；指环攻击真实入口已证明非强制精神伤害可开启胸针并改为通用伤害；盔甲、头戴耳机按类型减免，当前树 Board 组件和头戴耳机真实入口代表链已证明减伤后显示原始伤害、减免来源和实际分配数；奇异护符只在实际物理伤害后加神志，且当前树已补持有区摘要、伤害日志和真实入口代表链。 | 旧“胸针伤害改写 UI 仍缺”结论已失效；旧“木乃伊攻击下胸针完全未补证”口径已收窄为“木乃伊强制伤害不适用已证明”；旧“胸针非强制伤害真实入口全缺”口径已收窄为“普通攻击物理伤害入口和指环攻击精神伤害入口已证明”；旧“头戴耳机减伤提示 UI 仍缺 / 真实入口截图链仍缺”已失效；旧“奇异护符 UI/日志提示仍缺 / 真实入口截图链仍缺”已失效；更多伤害来源、减伤叠加、死亡保护和作祟伤害组合仍缺。 |
| 回合结束/额外行动类 | 牙齿项链能拦截回合结束并在选择/跳过后继续交接；当前树 Board 组件代表链已证明牙齿项链结束回合面板可直接跳过，也可选择濒死属性后确认；本轮真实入口 E2E 已证明牌桌“结束回合”会弹出牙齿项链选择面板，只开放濒死属性，确认后提升属性并交接给下一位；神秘秒表能在作祟后安排额外行动，本轮 E2E 已证明页面使用后结束回合仍回到当前玩家。 | 牙齿项链旧测试暴露“跳过前错误要求先选属性”的 UI 门控缺口，已补组件回归和真实入口代表链；作祟、怪物回合、房间回合末和死亡保护组合仍缺。 |
| 地图/移动类 | 地图类移动到已发现房间，骨制钥匙 / 移动限制类按合同走对应位置消费者；本轮 E2E 已证明地图 / 笔记本 / 日记 / 手稿从真实房间板块选择已发现目标，当前树 E2E 已证明骨制钥匙穿墙目标、移动结算和移动模式收口代表链；炸药已补真实页面目标板块选择、消耗、埋葬和伤害分配代表链。 | 未发现旧测试失效；墙体、门位、跨楼层、作祟地图规则、特殊移动限制、炸药非法原因展示和边界组合仍需重审。 |
| 炸药 | 使用后埋葬，选定目标房间内每个目标分别速度检定；失败探索者进入物理伤害分配，失败怪物走怪物受伤后端；当前树真实入口 E2E 已证明动作 rail 进入目标板块选择，房间板块本体高亮，点击相邻房间后消耗炸药并让失败探索者进入 4 点物理伤害分配。 | 旧结论“UI 目标选择仍缺 / 真实 Playwright 与截图链仍缺”已失效；特殊免疫、非法原因展示和更多怪物 / 作祟组合仍缺。 |
| 天使之羽 | 使用后埋葬，选择 0-8 替代下一次非战斗属性检定总点数，固定骰和攻击不消费；本轮 E2E 已补真实页面 0-8 数字选择和使用后状态写入。 | 旧结论“UI 数字选择仍缺”已失效；额外骰规则裁定、作祟 / 攻击边界和更多组合仍缺。 |
| 兔脚 | 对允许的最近投骰消费者重掷后，最终状态按新骰结果落地，并回滚旧分支副作用。 | 未发现旧测试失效；新增骰子消费者必须逐项确认准入，不能从既有消费者外推。 |

## 同类扩审记录

| 扩审面 | 搜索范围与命中项 | 本轮裁定 | 残余扩审范围 |
| --- | --- | --- | --- |
| 主动使用牌同族 | 搜索范围：`src/games/betrayal`、`e2e/betrayal`、`evidence/betrayal/full-audit`；根因关键词：`POSSESSION_USE_EFFECTS`、`selectedInventoryReplacementRollTotal`、`replacementRollTotal`、`pendingExtraTurnAfterCurrentTurn`、`UI 数字选择`、`额外行动 UI`；命中 `possessionEffects.ts`、`game.ts`、`Board.tsx`、灰尘主动持有牌 E2E、牙齿项链结束回合 E2E 和三份审计账本。 | 急救包、奇怪的药品、镜子、地图及三张 alias、神秘秒表、天使之羽、书本、面具已经进入同一条主动牌页面代表链；牙齿项链结束回合选择已补 Board 组件和真实入口代表链；旧“八张主动牌 / 天使之羽无数字选择 / 神秘秒表无额外行动 UI / 牙齿项链结束回合 UI 未承接”的结论降级为历史失效口径。 | 这仍不是全部物品主动能力完成；牙齿项链作祟 / 房间回合末 / 死亡保护组合，以及重掷 / 伤害改写等其它物品组合仍需单独审。 |
| 替代投骰同族 | 搜索范围同上；命中 `nextNonCombatTraitRollTotalReplacement`、`replacementRollTotal`、`betrayal-inventory-roll-total-selector`、`betrayal-inventory-roll-total-0..8`、天使之羽领域测试和 E2E。 | 天使之羽已从“只有领域校验”补为“领域 + 页面 0-8 选择 + 使用后状态写入”代表链。 | 攻击检定、作祟检定、房间回合末属性检定、祝福 / 额外骰是否属于相关加值，仍不能由该代表链外推完成。 |
| 额外行动同族 | 搜索范围同上；命中 `pendingExtraTurnAfterCurrentTurn`、神秘秒表领域测试和灰尘主动持有牌 E2E。 | 神秘秒表已从“只有领域额外行动”补为“页面可使用并埋葬，结束回合后回到当前玩家”的代表链。 | 怪物回合、房间回合末、连续额外行动、作祟特殊行动后的回合交接仍需组合扩审。 |
| 治疗同族 | 搜索范围同上；命中镜子、急救包、奇怪的药品和治疗类主动使用链。 | 镜子不再是“UI 组合缺失”对象；已纳入治疗类真实页面代表链，和急救包 / 奇怪的药品共享主动治疗承接。 | 死亡保护、交易限制、受伤后即时治疗、作祟状态下治疗合法性仍需保留为残余。 |
| 地图/移动同族 | 搜索范围同上；根因关键词：`canUseSkeletonKeyForMove`、`useSkeletonKey`、`MOVE_TO_ROOM`、`placeExplorer`、`skeletonKeyMoveTargetRoomIds`、`dynamite-room`；命中 `game.ts`、`Board.tsx`、`Board.foundation.test.tsx`、`firstScenarioRuntime.test.ts`、`first-scenario-use-possession.e2e.ts`、`non-p0-representative.e2e.ts` 和审计总账。 | 骨制钥匙已从“UI 待补”修正为真实页面穿墙移动代表链已补；地图 / alias 主动放置代表链仍有效；炸药目标板块已补真实页面代表链。 | 墙体 / 门位 / 同层 / 相邻 / 作祟地图空间组合、炸药非法原因展示、地图非法原因和特殊移动限制仍需扩审。 |
| 炸药目标板块同族 | 搜索范围同上；根因关键词：`attack-room`、`dynamiteAttackWeaponCard`、`isDynamiteRoomTargetingMode`、`selectedAttackWeaponCardId`、`dynamite-room`；命中 `Board.tsx`、`Board.foundation.test.tsx`、`firstScenarioRuntime.test.ts`、`non-p0-representative.e2e.ts` 和审计总账。 | 炸药已从“只有领域、UI 目标选择未补”修正为“领域 + Board 组件 + 真实 Playwright / 截图代表链”：动作 rail 可进入炸药房间目标态，当前 / 相邻已发现房间本体高亮，点击相邻房间后进入 `dynamite-room` 结算并产生伤害分配。 | 仍不能外推成非法原因展示、特殊免疫、墙体 / 门位相邻边界或更多怪物 / 作祟组合完成。 |
| 胸针伤害改写同族 | 搜索范围同上；根因关键词：`pendingDamageAllocation`、`damageReplacement`、`useBrooch`、`brooch-general-damage`、`RESOLVE_DAMAGE_ALLOCATION`；命中 `game.ts`、`Board.tsx`、`Board.foundation.test.tsx`、`firstScenarioRuntime.test.ts`、`mummy-rampage-monster-actions.e2e.ts`、`the-dust-ordinary-attack-death.e2e.ts`、`non-p0-representative.e2e.ts` 和审计总账。 | 胸针已从“领域代表链、UI 缺口”修正为“领域 + Board 组件伤害分配代表链”：玩家页面可在物理 / 精神伤害分配时开启胸针，改成通用伤害并提交 `useBrooch: true`；木乃伊强制速度/力量伤害真实入口已证明胸针不适用；灰尘普通攻击真实入口已证明非强制物理伤害可开启胸针并改为通用伤害；指环攻击真实入口已证明非强制精神伤害可开启胸针并改为通用伤害。 | 仍不能外推成所有伤害来源、减伤叠加、死亡保护或作祟伤害组合完成。 |

## 共享根因与残余范围

共享根因：旧矩阵把“物品已在运行池 / 有一条领域代表链 / 有持有区说明”与“逐物品 UI、组合、真实入口闭合”放在同一层，容易掩盖 `partial-ui` 和 `partial-combo`。尤其攻击武器、伤害改写、死亡保护、作祟行动、房间回合末和交易限制都是跨消费者链，不能靠单个代表测试外推。

残余范围：

- 攻击类物品已有当前树 UI 代表链：徒手、砍刀、指环、匕首、十字弓相邻、枪视线攻击、电锯额外 1 骰攻击和武器禁用原因定向复跑通过；仍需补多武器互斥全排列、怪物目标、作祟攻击、视线边界和交易限制组合。
- 重掷/替换类物品中恐怖玩偶已补真实入口代表链和原事件分支回滚证据；幸运硬币已补真实入口空白骰重掷和精神伤害分配代表链；仍需补作祟特殊行动属性检定通用回滚快照、其它替代 / 重掷对象和新增骰子消费者准入。
- 伤害类物品中胸针 Board 组件伤害改写代表链已补，木乃伊强制伤害下胸针不适用的真实入口 / 截图链已补，灰尘普通攻击非强制物理伤害下胸针可用的真实入口 / 截图链已补，指环攻击非强制精神伤害下胸针可用的真实入口 / 截图链已补；头戴耳机精神减伤和奇异护符物理伤害触发真实入口 / 截图代表链已补；仍需补更多减伤叠加、死亡保护、作祟伤害和盔甲/奇异护符/头骨/兔脚组合。
- 回合结束类物品中牙齿项链结束回合 Board 组件链和真实 Playwright / 截图代表链已补；仍需补房间回合末、怪物 / 作祟回合和死亡保护组合。
- 地图/移动类物品已有地图及三张 alias 的真实页面目标选择代表链，骨制钥匙穿墙移动真实页面代表链已补，炸药房间目标真实页面代表链已补；仍需补墙体 / 门位 / 楼层、作祟地图限制、炸药非法原因展示和其它移动消费者。

## 修订记录

| 项 | 结论 |
| --- | --- |
| 旧矩阵风险 | `object-l0-l4-matrix.md` 对部分物品使用 `firstScenarioRuntime 持有物消费者覆盖` 或 `family 代表链`，容易被误读为 22 张物品逐卡完成。 |
| 本轮修订 | 本文件把 22 张物品按效果桶拆成专项实现审计，并明确当前仍是 `downstream-open`。 |
| 2026-07-31 静态消费者组复核 | 31 张可持有牌均能映射到明确消费者组，且当前运行时和单测 / E2E 文本均有命中；主动使用牌不要求在 Board 里逐张硬编码，`POSSESSION_USE_EFFECTS` 是主动效果真相入口，Board 走通用持有物使用承接。皮夹克、枪、电锯当时仍缺按单卡命名真实入口；本轮已用三条定向 E2E 补齐首条真实入口代表链，不再作为 P1 单卡命名入口缺口。 |
| 本轮补检 | 攻击武器桶已消费当前树 E2E 复跑结果：旧十字弓视线口径降级为历史；当前枪 / 幻影摄影师承担视线代表链，十字弓承担同板块 / 相邻代表链。 |
| 本轮补检 | 皮夹克、枪、电锯已消费当前树三条真实入口 E2E：皮夹克证明被攻击时防御额外 1 骰可见并进入伤害分配，枪证明真实视线连线和速度攻击，电锯证明 5 骰力量攻击。当前残余降级为怪物 / 作祟攻击、多武器互斥和边界组合，不能继续写成单卡真实入口未补。 |
| 本轮补检 | 灰尘主动持有牌 UI 代表链已消费当前树 E2E：旧夹具只指定事件牌、未指定事件房，实际翻出“观测台”导致没有《一瓶微尘》事件选择；现已固定为厨房事件房并在当前页面验证急救包、奇怪的药品、镜子、地图 / 笔记本 / 日记 / 手稿、神秘秒表、天使之羽、书本、面具 11 张主动持有牌代表链。 |
| 旧结论失效 | 旧结论“天使之羽仍缺 UI 数字选择 / 神秘秒表仍缺额外行动 UI / 镜子仍缺 UI 组合”已不准确；本轮已补真实页面代表链。当前残余降级为组合和边界缺口，不能继续把三张牌写成功能未实现。 |
| 旧结论失效 | 旧结论“骨制钥匙穿墙 UI 仍缺真实入口 E2E / 截图”已不准确；当前树已补领域、组件、E2E 和 6 张截图代表链。当前残余降级为空间组合边界，不能继续写成功能未实现。 |
| 旧结论失效 | 旧结论“炸药目标板块 UI 仍缺 / 真实 Playwright 与截图链仍缺”已不准确；当前树已补领域、Board 组件和真实页面动作 rail 到房间板块点击、消耗、埋葬、伤害分配代表链。当前残余降级为非法原因、特殊免疫、空间边界和怪物 / 作祟组合，不能继续写成功能未实现。 |
| 旧结论失效 | 旧结论“牙齿项链结束回合 UI 仍缺 / 真实 Playwright 与截图链仍缺”已不准确；当前树已补 Board 组件代表链和真实页面结束回合入口代表链，并用红测证明旧页面曾错误要求先选濒死属性才能跳过。当前残余降级为作祟回合、房间回合末、怪物回合和死亡保护组合，不能继续写成功能未实现。 |
| 旧结论失效 | 恐怖玩偶过去缺真实入口证据的结论已不准确；当前树已补真实页面持有区选中、三骰全开、点击任一骰重掷全部属性检定骰、回滚原事件分支和属性收口代表链。当前残余降级为作祟特殊行动属性检定通用回滚快照和更多重掷消费者组合，不能继续按“当前缺入口”处理。 |
| 旧结论失效 | 旧结论“胸针伤害改写 UI 仍缺”已不准确；当前树已补 Board 组件代表链，证明玩家页面可开启胸针并提交 `useBrooch: true`。当前树还补了木乃伊强制速度/力量伤害真实入口，证明该强制顺序下胸针不适用；补了灰尘普通攻击非强制物理伤害真实入口，证明普通攻击物理伤害可开启胸针改为通用伤害；补了指环攻击非强制精神伤害真实入口，证明精神伤害也可从真实页面开启胸针改为通用伤害。当前残余降级为更多伤害来源、减伤叠加、死亡保护和作祟伤害组合，不能继续写成功能未实现。 |
| 旧结论失效 | 旧结论“奇异护符 UI/日志提示仍缺 / 真实入口截图链仍缺”已不准确；当前树已补 Board 持有区摘要、物理伤害分配日志和真实页面无武器物理伤害触发链，证明玩家能看到常规物理伤害触发规则和结算反馈。当前残余降级为减伤、死亡保护、作祟物理伤害和更多物理伤害来源组合，不能继续写成玩家可见规则为空或真实入口缺失。 |
| 旧结论失效 | 旧结论“头戴耳机真实 Playwright / 截图链仍缺”已不准确；当前树已补指环精神攻击真实入口链，证明精神伤害分配页显示原始伤害、头戴耳机减免来源和实际分配点数。当前残余降级为更多精神伤害来源、死亡保护和作祟精神伤害组合，不能继续写成真实入口缺失。 |
| 自检结果 | `npm run audit:evidence:selfcheck -- evidence/betrayal/full-audit/core-loop-player-interaction-audit-2026-07-29.md evidence/betrayal/full-audit/mummy-rampage-midgame-implementation-audit-2026-07-29.md evidence/betrayal/full-audit/event-effect-implementation-audit-2026-07-29.md evidence/betrayal/full-audit/item-effect-implementation-audit-2026-07-29.md evidence/betrayal/full-audit/omen-and-haunt-rule-implementation-audit-2026-07-29.md evidence/betrayal/full-audit/room-effect-implementation-audit-2026-07-29.md evidence/betrayal/full-audit/runtime-implementation-consumption-audit-2026-07-29.md evidence/betrayal/full-audit/full-deck-data-intake-contract.md evidence/betrayal/full-audit/object-l0-l4-matrix.md` 通过；检查 9 个审计文档，结果 OK。 |
| 当前状态 | `mixed-domain-verified / partial-ui / partial-combo / downstream-open`，不是完成。 |
