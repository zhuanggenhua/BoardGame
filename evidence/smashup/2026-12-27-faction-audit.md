# 大杀四方派系补审记录

2026-12-27

## 审计范围与结论等级

结论等级：仍有残余范围。用户要求把未完成的审计继续做完。本轮核对所有明确派系，复跑近期失败，分别登记领域、静态检查和实际玩家入口。未修改派系开放状态，未发布资源。

- [实施中 15 派系的逐项表](2026-12-27-faction-matrix.md)覆盖 209 种卡牌、30 个基地。所有 239 行均能定位中英文名称、效果字段和本地运行图，牌面含义以录入材料为准。
- [原有 152 派系补审表](smashup-supplemental-audit-coverage-2026-11-22.md)逐行统计为 255 项补审完成、17 项补审中、1893 项待补审，共 2165 项。此前 250 项沿用历史记录，圣诞夜惊魂新增市长、盒子里的杰克南瓜灯、怪物花环、玩具僵尸鸭。随后新增尖牙利爪 POD 的保护判定，原版、咬紧牙关 POD 和葫芦小金刚仍在补审中。
- 两表不重叠。getAllCardDefs 与 getAllBaseDefs 共返回 2223 种卡、204 个基地。另有 22 种公共宝藏和无派系的北极基地，不并入派系分母。
- 15 个派系标为 in_progress 表示开发进度。原表的补审完成只表示该对象指定的领域结论。二者都不代表本轮取得新浏览器证据。

## 12 月 27 日续审

专项检查最近一次完整记录为 22:35 启动的 full8，27 个文件 530 项通过。下方 30 项失败是历史记录。此次既有规则修复，也有旧用例迁移和扫描器修改，包括按分句区分触发与持续加力、核对动态来源、识别按座次取下一响应人。通过数不能折算为补审完成数。该次运行早于下述离场修复。

### 咬紧牙关 POD 与限时力量

原文见补审表 vigilantes_tough_it_out_pod 行，与 public/locales/en/game-smashup.json 同键核对一致。原文为 “Play on a minion. Ongoing: This minion has -3 power and can't be destroyed. At the start of any player's turn, you may destroy this action to give this minion +3 power until the end of your turn.” 中文时点和目标一致，无文案改动。

首个失败为 zhongguo-new-factions.test.ts 回手后仍有 host 的记录。timed-power-lifetime.test.ts 进一步复现同一 UID 重打后回合结束修正值从 0 错变为 −3，场内移动对照正常。HEAD 63b93fa07c 的限时记录也没有离场清理，未找到此前离场正确的版本。旧测试只看一直留场到期的结果。

domain/reduce.ts 在新随从入场时把力量修正初始化为 0，旧记录却仍会按 UID 扣回。现在由 afterMinionExit 依据结算后仍在基地上的随从保留记录，覆盖回手、摧毁、清场、埋葬、转区、牌库顶底、交换、储存和回合末自动回牌库。场内移动、换控制者、仅移除附件不结束随从的在场周期。直接复测的两条路径均通过，重打后到期修正保持 0，移动后 +3 到期归零。其他离场入口为代码核对，未逐个实测。该结果只证明领域生命周期，POD 反应入口仍须在线验收。

修复后以 vitest-cli-safe.mjs run --configLoader native 运行 timed-power-lifetime 和所有引用 timedPowerModifiers 的测试。首批 7 文件 173 项通过，另一个 worker 超时。随后用 --maxWorkers=1 --no-file-parallelism 单跑 abilities/zhongguo-new-factions.test.ts，81 项通过，包含原失败点。合计 8 文件 254 项通过。新增文件的 testing-structure-guard 和 npm run typecheck 通过。联机前多次运行 e2e-doctor，单文件结束后 CPU 仍为 100%，超过 90% 启动阈值，可用内存 2.90 GB。未启动新浏览器，旧 EACCES 是否仍存在未知。

### 双人入口复验（更新上述启动状态）

smashup / independent，标准入口 node scripts/infra/run-e2e-single.mjs default e2e/smashup/smashup-konoha-online.e2e.ts --workers=1。资源恢复后，第一次隔离游戏服 /games 返回 200，测试 API 因 MongoMemoryServer 启动超过 10000ms 退出。第二次成功复用 6174、20000、21000，Playwright 启动一个用例后被 e2e-memory-watchdog 终止（连续三次可用内存不超过 1%，报告值 0.30%）。本次没有复现旧 EACCES。未获得双人选派系、复制、交换、决斗交接与回手的完整结果，也没有可交付截图。需在机器负载稳定后重跑该入口。此用例不覆盖咬紧牙关 POD 的反应选择。

## 权威来源与主链逐项结论

| 范围 | 规则与历史定位 | 本次核对结果及边界 |
|---|---|---|
| 木叶忍者 | openspec/changes/add-smashup-konoha-faction/intake.md 的用户牌面、裁定和逐卡表 | 终末谷是计分后返还基地。可跳过，平局第一均不参与。另有独立行动牌终末谷之战，其选人归属仍按前次暂定解释。复制、力量变化、替身术与混合牌见下。 |
| DIY 杀人狂、小丑 | 2026-09-18-diy-killers-clowns-audit.md 的逐对象表和已登记牌面 | F1 地狱魔盒、爪子手套、大砍刀等同批摧毁及独立批次对照由 diy-killers-puzzle-box 26 例与 destroy-batch-frame 3 例复测。F2 雄蜂与九命之屋放行和救下后不再重复询问，由 diy-killers 复测。F3 起源故事跳过非目标牌如何处理仍缺裁定，空牌库洗回不能裁定顺序。小丑补查马戏篷的弃牌、保留与非行动牌。 |
| 相扑手、火枪手、骑警、摔角手 | 2026-07-13-international-incident-intake-contract.md、2026-07-15-international-incident-effect-atom-matrix.md | 四派系测试与分支用例复跑。逆转从结束回合进入计分前响应，经合法手牌选项、夺控、摧毁确认再计分，详见修订。 |
| 阿南西、格林、俄罗斯童话、古印加 | 2026-07-10-culture-shock-four-factions-intake-contract.md 和 2026-11-20 各派系 followup | 复查阿南西之网首次行动让过、自带去向、收集故事查看并打出附着行动，格雷特在牌库时的名称匹配，俄国变形和揭示牌序、古印加行动反制和石砌。对应测试文件与数量见逐项表。未将组合交互或动态 handler 的扫描失败自动认作误报。 |
| Half the Battle 四派系 | 2026-07-27-half-the-battle-intake-contract.md、smashup-rulers-cosmos-mystic-transference-supplemental-fix-2026-11-22.md | 神秘转移在其他玩家回合开始选择自己的场上天赋。原审计只测自己回合且仅检查返回事件，改为检查提示控制者、选魔法武器、实际抽入牌库顶。保留原半场战争套件的自身回合反例。 |
| 圣诞夜惊魂、车友聚会、节拍一转 | 旧表的来源栏及同目录 Disney 录入表第 103–117、140–141 行 | 逐句对照 17 项录入原文与现行英文。两张双时机行动已复测普通及计分前路径，前者按基地全部行动每张 +1 或 +2，后者加力与减力限制同基地。两条线上窗口均未验收。 |

## 共享影响与修订记录

1. **混合牌离场丢失另一面**。八忍犬原文见木叶录入表第 23、47 行附近的混合牌材料，规则为“（随从）将你弃牌堆中的一张行动牌洗切入你的牌库。（行动）附着在随从上。（持续）此随从力量-3且能力无效。”终末谷图要求计分后除第一名外每人可把此处一个随从返回拥有者手牌。git blame 显示 787f48635e 中的 reduceMinionReturnedEvent把离场随从写作 minion。实测回手后 isCardActionLike 失去行动面。首次夹具牌库为空导致清场弃牌又被抽走，补足正常抽牌后稳定复现三张牌的类型为 minion、minion、action。按卡牌定义还原实体牌型，旧定义缺失才沿用原区域的默认值。横查计分清场、随从被消灭和回手、附着离场、行动被反制、埋葬、牌库顶底与回合开始的状态推演。涉及 13 种混合牌，实际代表为八忍犬的两面和 gi_gerald_mowat，检查两个牌型判定和手牌、弃牌归属。没有逐一穷举 13 种牌与每一个区域的组合。
2. **起爆符与过期能力**。木叶录入表载明“附着在随从上。（持续）此随从力量-2。回合结束时，若此随从力量为0，消灭此随从。”旧通用审计缺 turnOrder 且宿主原力量 3，改为完整回合字段，验证 3 减 2 不触发、2 减 2 仅消灭宿主。旧恐龙暴走测试暴露缺失 turnNumber 时与缺失 grantedAbilityTurn 误判相等，解构空 metadata 抛错。现要求有真实到期标记。行动来源显式传入移动和消灭 helper，afterEventReduced 的内部结果恢复 SmashUpEvent[] 类型约束，避免摧毁结果收宽到 string。
3. **逆转**。2026-11-20-luchadors-followup.md 的失败点是选择摧毁时年轻火枪手提前 +1。首次直接发 PLAY_ACTION 被待回答选择拦下，改用正式反应选项。验证控制权先交接，敌方全为一不可选，选择前 0，确认两张己方 Set-Up 后 +1 一次且先于 BASE_SCORED。实际得到 4 比 0，弃牌、附着、触发队列、响应窗口与提示均核对。旧网页脚本还固定等待两次强制选择，现领域链已自动推进，未把这两次点击记为成功。原线上问题只取得领域反证。
4. **历史审计入口**。仙灵之环旧用例从已失效模块导入命令，且错误地期待两项奖励同时得到。按 2026-04-28-fairies-intake-contract.md 复核二选一，保留首次、再次、跨回合、不同基地、全局额度和同名额度组合。适者生存改为完整系统并断言命令成功。外星人的 5 个失败来自把行动生命周期通知算入规则效果数量。明确只分离四类通知，同时要求完成事件恰好一次，核验卡牌区域、额度、失效选择及交互关闭。
5. **清单**。首次两项静态资源测试失败。e437c74f0 删除根清单的一批源图记录，按上一个版本与游戏清单完全一致的条目恢复本批 13 项。国际事件与zhongguo使用同一张 4×4 基地图的不同槽位，前者为 8–15，后者为 0–7。英文清单按项目生成器增量生成，仅保留与本次牌库相关、根清单及本地哈希一致的 13 个 WebP 条目，覆盖 165 个对象。未重建 PNG、上传或验证外网可达性。跨全库以 previewRef 查找路径并计算本地 WebP 哈希，8 个无直接图集映射的基地仍需核对替代入口。21 个对象中英文都没有直接 abilityText 或 effectText，可能包含无能力牌，保留为待查，未擅自补文案。

## 验证证据与残余范围

- 全项目 `node --max-old-space-size=6144 node_modules/typescript/bin/tsc --build --pretty false` 首轮发现摧毁结果类型推断错误。修正并完成混合牌改动后复跑，退出码 0。测试结构检查通过，报告格式自检通过。
- 混合牌修复后单独复跑 8 个文件共 120 项，小丑单独复跑 32 项含新增的马戏篷三条分支。均已计入下方去重结果。其余文件是在本轮较早阶段执行，未全部在最后一次代码修改后重跑。
- 判定范围限本地工作区。联机阻塞与专项未通过项保留。

定向测试按文件取最后一次结果，共 45 个文件，789 项通过，0 项失败。文件列表见逐项表。同一文件的前次失败保留在下述修订说明中。同一套件内部存在提前返回的注册过滤分支，因此测试数不等于对象数。首次定向套件执行 35 个文件，661 项通过，3 项失败，分别为两个清单测试与逆转旧入口。另 6 个文件需使用专用配置，已在完整专项套件执行。

复跑定向测试可将逐项表列出的文件加上 src/games/smashup/__tests__/ 前缀，作为 node scripts/infra/vitest-cli-safe.mjs run  的参数并附加 --configLoader native --pool forks --no-file-parallelism --maxWorkers 1。完整专项命令如下。

    node scripts/infra/vitest-cli-safe.mjs run src/games/smashup/__tests__/ --config vitest.config.audit.ts --configLoader native --pool forks --no-file-parallelism --maxWorkers 1

专用配置首轮 477 通过、52 失败，复测 500 通过、30 失败，计 27 个文件 530 项。净增 1 项来自仙灵之环。此复测发生在混合牌区域修正之前。最后一次随机抽样未再命中初次的 kree_prepare_to_engage，未据此认定修复。关键词首次命中 vigilantes_foxy_green，复测命中 ultimates_coordinated_attack，均保留。原型测试中的运行时 handler、动态来源和旧允许清单需与现场分别核对，不能将以下 30 项解释为 30 个已证实的玩法缺陷。

| 失败套件 | 未通过断言 | 复核线索 |
|---|---|---|
| abilityBehaviorAudit | 遗留 registerAbility 仅允许存在于明确未迁完的旧能力文件 | AssertionError: expected [ 'all_stars.ts', …(36) ] to deeply equal [ 'bear_cavalry.ts', …(19) ]  |
| abilityBehaviorAudit | 遗留 registerInteractionHandler 仅允许存在于明确未迁完的旧能力文件 | AssertionError: expected [ 'all_stars.ts', …(35) ] to deeply equal [ 'bear_cavalry.ts', …(10) ]  |
| abilityBehaviorAudit | 无交互态返回非空事件必须是已复核的机械结算 | AssertionError: expected [ Array(1) ] to deeply equal []  |
| abilityBehaviorAudit | 取第一个候选的代码点必须留在已复核清单内 | AssertionError: expected [ …(87) ] to deeply equal [ …(80) ]  |
| abilityBehaviorAudit | 描述含"回合开始时抽"的持续卡必须有 onTurnStart 触发器 | AssertionError: expected [ Array(1) ] to deeply equal []  |
| abilityBehaviorAudit | 描述含力量修正的 ongoing 行动卡必须有 powerModifier 注册 | AssertionError: expected [ …(5) ] to deeply equal []  |
| abilityBehaviorAudit | 所有 ongoing 行动卡都有对应的效果注册 | AssertionError: 以下 ongoing 行动卡未注册任何效果: expected [ …(2) ] to deeply equal []  |
| audit-d31-dino-tooth-and-claw | D31: 拦截路径1（直接命令执行）— 拦截消灭事件 | AssertionError: expected false to be true // Object.is equality  |
| audit-d31-dino-tooth-and-claw | D31: 拦截路径2（交互解决）— 拦截返回手牌事件 | AssertionError: expected true to be false // Object.is equality  |
| audit-d31-dino-tooth-and-claw | D31: POD版简单保护 — 只保护不自毁 | AssertionError: expected false to be true // Object.is equality  |
| audit-d31-dino-tooth-and-claw | D31: 拦截路径完整性 — 多次拦截 | AssertionError: expected false to be true // Object.is equality  |
| audit-keyword-behavior | 所有卡牌描述中的能力关键词在对应注册表中有匹配条目 | [{"defId":"ultimates_coordinated_attack","cardType":"action","faction":"ultimates","descriptionText":"选择一个基地。将你至多三个角色从其他基地移动到那里。他们每个人都获得+1力量，直到回合结束。"}] Shrunk 0 time(s) Hint: Enable verbose  |
| effectSemanticsAudit | 业务实现不得静默新增手写的力量/指示物事件绕过共享 builder | AssertionError: 发现未登记或过期的 raw power/counter 绕路入口： nightmare_before_christmas.ts 新增或保留了未登记的手写力量/指示物事件 zhongguo.ts 新增或保留了未登记的手写力量/指示物事件: expected [ …(2) ] to deeply equal []  |
| effectSemanticsAudit | 业务实现不得静默新增手写的移动事件绕过共享 move gateway | AssertionError: 发现未登记或过期的 raw move 绕路入口： nightmare_before_christmas.ts 新增或保留了未登记的手写移动事件: expected [ Array(1) ] to deeply equal []  |
| effectSemanticsAudit | 业务实现不得静默新增手写的回手事件绕过共享 return gateway | AssertionError: 发现未登记或过期的 raw return 绕路入口： munchkin_warriors.ts 新增或保留了未登记的手写回手事件: expected [ Array(1) ] to deeply equal []  |
| effectSemanticsAudit | 业务实现不得静默新增手写的控制权变更事件绕过共享 control gateway | AssertionError: 发现未登记或过期的 raw control-change 绕路入口： cease_and_desist.ts 新增或保留了未登记的手写控制权变更事件: expected [ Array(1) ] to deeply equal []  |
| effectSemanticsAudit | 业务实现不得静默新增手写的 detach 事件绕过共享 ongoingDetach gateway | AssertionError: 发现未登记或过期的 raw detach 绕路入口： marvel_villains.ts 新增或保留了未登记的手写 detach 事件 nightmare_before_christmas.ts 新增或保留了未登记的手写 detach 事件 paladins.ts 新增或保留了未登记的手写 detach 事件 wreck_it_ralph.ts |
| effectSemanticsAudit | 业务实现不得静默新增 direct moveMinion helper 绕过共享 move gateway | AssertionError: 发现未登记或过期的 direct moveMinion helper 绕路入口： round_table_knights.ts 新增了 14 处未登记的 direct moveMinion helper 调用: expected [ Array(1) ] to deeply equal []  |
| effectSemanticsAudit | buildValidatedMoveEvents 的 legacy fallback 调用点必须保持显式登记，不能继续新增无来源语义的移动入口 | AssertionError: 发现未登记或过期的 legacy move fallback： wreck_it_ralph.ts 新增了 1 处未登记的 legacy move fallback 调用: expected [ Array(1) ] to deeply equal []  |
| interactionCompletenessAudit | 仅存在允许的动态 sourceId 提取告警 | AssertionError: expected [ …(28) ] to deeply equal []  |
| interactionCompletenessAudit | 所有 Interaction sourceId 都有对应 handler | AssertionError: 以下 Interaction sourceId 缺少 handler 注册: expected [ …(14) ] to deeply equal []  |
| interactionCompletenessAudit | 所有注册的 handler 都被引用 | AssertionError: 以下 handler 为孤儿（无引用）: expected [ …(188) ] to deeply equal []  |
| interactionDefIdAudit | 所有 createSimpleChoice 的卡牌选项必须包含 defId | Error: 以下 Interaction 选项缺少 defId/minionDefId/baseDefId diy_clowns.ts:238 — 选项包含 baseIndex 但缺少 baseDefId diy_clowns.ts:940 — 选项包含 cardUid 但缺少 defId diy_killers.ts:990 — 选项包含 baseIndex 但缺少 bas |
| interactionDisplayModeAudit | 所有卡牌选项都包含 defId 字段 | AssertionError: 发现 40 个选项缺少必要的 defId 字段： src/games/smashup/abilities/bear_cavalry.ts:429 [bear_cavalry_bear_necessities] value 包含 minionUid 但缺少 minionDefId 字段 src/games/smashup/abilities/cea |
| interactionDisplayModeAudit | 按钮语义选项必须显式声明 button displayMode | AssertionError: 发现 1 个按钮语义选项未声明 displayMode： src/games/smashup/abilities/grimms_fairy_tales.ts:1103 [grimms_fairy_tales_teamwork_card] 按钮语义选项缺少 displayMode: 'button' 声明  |
| interactionDisplayModeAudit | 实体卡牌/基地选项必须显式声明 card displayMode | AssertionError: 发现 41 个实体卡牌选项未声明 card displayMode： src/games/smashup/abilities/cease_and_desist.ts:917 [astroknights_prepare_for_battle] 实体卡牌/基地选项缺少 displayMode: 'card' 声明 src/games/smashup/ |
| interactionDisplayModeAudit | 显式 card displayMode 的选项必须提供可渲染 defId | AssertionError: 发现 20 个 card displayMode 选项缺少可渲染 defId： src/games/smashup/abilities/all_stars.ts:385 [dynamic_option] card displayMode 选项缺少可渲染的 defId/baseDefId/minionDefId src/games/smashup/ |
| interactionTargetTypeAudit | 所有 createSimpleChoice 的直点/通用交互都显式声明正确的 targetType | AssertionError: 发现 2 个 targetType 显式声明/误判风险： src/games/smashup/abilities/cease_and_desist.ts:1676 [unknown] 直点手牌交互 targetType 声明错误 → 这是当前玩家手牌直选交互，targetType 必须是 "hand"，当前为 "generic"。 src/gam |
| interactionTargetTypeAudit | smashup_reaction_choose 中手牌响应走手牌，场上 special 走来源本体，跳过/触发才是按钮 | AssertionError: smashup_reaction_choose 选项显示职责异常： 缺少非手牌响应 button displayMode 片段：/id: 'pass'[/s/S]*?value: /{ kind: 'pass' /}[/s/S]*?displayMode: 'button'/ 缺少场上 special 来源本体交互片段：FIELD_SOURCE_ |
| interactionTargetTypeAudit | 同一 sourceId 不允许混用多种 targetType 语义 | AssertionError: 以下 sourceId 存在一号多义的 targetType 语义： [base_uss_undertaking] 同时出现多种 targetType：generic, minion src/games/smashup/abilities/cease_and_desist.ts:2801 -> generic ／ src/games/smashu |

全副武装四条旧脚本中，三次直接选择受保护目标被拒，另一次缺少绑架目标。现有脚本未走到预期的拦截结算，原断言保留。交互目标重点复查 base_uss_undertaking、goblins_make_your_own_luck 的多种语义。现有扫描把动态生成的部分木叶 handler 列为未引用，不能仅凭动态注册排除风险。未改白名单。

8 个基地没有直接 previewRef。续查 ui/SmashUpCardRenderer.tsx 的 !originalAtlasId 分支，按 defId 查 data/englishAtlasMap.json。base_castle_blood、base_crypt、base_moot_site、base_standing_stones、base_egg_chamber、base_the_hill 分别落在 tts_atlas_1218 的 4、5、6、7、1、0，base_laboratorium 和 base_golem_schloss 落在 tts_atlas_0157978c57 的 6、7。两个 WebP 均存在于 public/assets/i18n/en/smashup 的 cards/compressed 和 pod-assets/compressed。仅核实查找路径与文件，未核对最终页面裁切和跨语言叠字。

下列仅有名称的英文条目中，至少 geeks_felicia_day、geeks_fan、superheroes_mild_mannered_citizen、base_tabletop 和 base_crystal_fortress 在 abilities/geeks.ts、abilities/superheroes.ts 或 domain/baseAbilities_expansion.ts 有实际规则消费。不能一概归类为白板，需核对原始卡面和文字显示入口。

缺少两种直接效果字段的对象为 dino_king_rex、dino_king_rex_pod、munchkin_treasure_dwarf_hireling、all_stars_king_rex_pod、all_stars_king_rex、superheroes_awesome_guy、superheroes_mild_mannered_citizen、superheroes_the_burst、superheroes_mild_mannered_citizen_pod、superheroes_the_burst_pod、superheroes_awesome_guy_pod、geeks_felicia_day、geeks_wil_wheaton、geeks_fan、base_the_jungle、base_tabletop、base_wyrms_desolation、base_the_con、base_dragons_lair、base_converted_cave、base_crystal_fortress。

本轮没有引入玩家新操作。本机联机入口在连接测试数据库前返回 EACCES，先前失败为 127.0.0.1:59166。未新增网页截图、未验证远端或解除实施中标记。后续需处理表中失败，并在能建立本地连接的环境核对计分前窗口、在线双人席位交接等入口。

以上 30 项和联机失败说明保留首次排查现场，专项结果以页首续审记录为准。

## 自检

| 自检项 | 状态 | 证据 |
|---|---|---|
| 对象范围 | passed | 见两张逐项表和未通过断言清单 |
| 真相源状态 | scoped_debt | 规则裁定与原有交互复验见逐项结论 |
| 原子语义断言 | representative_only | 见修订记录及各测试文件，限所列场景 |
| 实现消费链 | representative_only | 见修订记录及各测试文件，限所列场景 |
| 最终权威结果 | representative_only | 见修订记录及各测试文件，限所列场景 |
| 未收口事务生命周期（命中时） | representative_only | 见修订记录及各测试文件，限所列场景 |
| 交互真实入口 | blocked | 联机环境拒绝连接，未生成网页截图 |
| 验证证据 | representative_only | 见修订记录及各测试文件，限所列场景 |
| 新交互覆盖矩阵 | scoped_debt | 规则裁定与原有交互复验见逐项结论 |
| 最终截图 PASS 清单与 VIEWER_URL | blocked | 联机环境拒绝连接，未生成网页截图 |
| 共享影响与代表链依据 | representative_only | 见修订记录及各测试文件，限所列场景 |
| 缺口分类与范围裁定 | passed | 见两张逐项表和未通过断言清单 |
| 旧 evidence / 旧结论回写 | representative_only | 见修订记录及各测试文件，限所列场景 |
| 残余范围声明 | passed | 见两张逐项表和未通过断言清单 |
