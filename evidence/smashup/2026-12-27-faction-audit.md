# 大杀四方派系补审记录

2026-12-27

## 审计范围与结论等级

截至 2026 年 12 月 28 日，152 个派系的 2165 项对象已补审，212 组共享交互均有对应范围的代表证据。详见[最终复核](#12-月-28-日按交互归并与牌面复核)。早期批次保留当时的失败和阻塞记录。未修改派系开放状态，未发布资源。

- [实施中 15 派系的逐项表](2026-12-27-faction-matrix.md)覆盖 209 种卡牌、30 个基地。所有 239 行均能定位中英文名称、效果字段和本地运行图，牌面含义以录入材料为准。
- [原有 152 派系补审表](smashup-supplemental-audit-coverage-2026-11-22.md)截至 12 月 28 日，2165 项补审完成、0 项补审中、0 项待补审，共 2165 项。详见[历史证据归并](#历史证据归并)。此前 250 项沿用历史记录，圣诞夜惊魂新增市长、盒子里的杰克南瓜灯、怪物花环、玩具僵尸鸭。续审另补齐杰克、博士、乌基布基和尖牙利爪 POD 的领域验证，原版、咬紧牙关 POD 和葫芦小金刚的领域结论见最后一节及对象表。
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

### 圣诞夜惊魂的额外行动与附着

12 月 27 日至 28 日续审。卡文逐字记录与定位见补审表中同名行及 smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md 第 103 至 117 行。复核 domain/atlasCatalog.ts 的 DISNEY_CARDS 及 public/assets/i18n/zh-CN/smashup/cards/compressed/disney.webp，现用图为 4888 × 4096、10 列 6 行。按零起算，27 为零，28 至 32 为万圣节镇的人们、锁震桶、市长、博士和莎莉，33 为杰克，34 至 41 为八种行动（乌基布基 38，冬季惊喜 40）。15 个定义与现图一一对应。历史录入表有单独的编号，不用作运行时索引。

| 修复对象 | 原始效果原文（逐字） | 来源定位 | 发现的问题 | 实际修复点 | 验证结果 |
|---|---|---|---|---|---|
| 莎莉 | Talent: Play a character modifier as an extra action. | 录入表 108，现图 32 | 通常额度用完，花环附着后又可打服装 | domain/reduce.ts 消费指定行动时收回对应的额外额度 | 已用通常额度时后续打出被拒。通常额度尚在时，打完花环仍可打一次服装 |
| 冬季惊喜 | Play a character modifier from your discard pile as an extra action. Shuffle this card into your deck. | 录入表 116，现图 40 | 同样溢出一次行动 | 同上，保留从弃牌堆取回和洗回流程 | 花环附着，服装不可再打，冬季惊喜仅洗回一次 |

原因为 grantContextualExtraAction 在出牌阶段同时增加 actionLimit 和指定卡 UID，reducer.ts 将指定牌标记为额外行动。此前 ACTION_PLAYED 只删除 UID 限制，未使用已增加的一次额度。旧用例只断言发出 LIMIT_MODIFIED。红灯 nms1 的莎莉及冬季惊喜均实际打出了多余的服装。锁震桶的初始断言另有误，立即打出手牌时 extraPlay.ts 同时增加额度和已用次数。复验要求二者分别为 2 和 1，可用次数仍为 1，另一基地的宿主不可选。

七文件串行验证 nms4 共 160 项全部通过。测试位于 src/games/smashup/__tests__/，包括 abilities 下的 disney-factions-abilities、nightmare-before-christmas-supplemental-object-coverage、nightmare-before-christmas-ghostly-presents、nightmare-before-christmas-jack-o-lantern、immediate-extra-action、diy-killers 和根目录 timed-power-lifetime。杰克的指示物来源及抽牌互斥、博士转移普通修正与幽灵礼物解除附着、乌基布基不移动和自毁解除压制均有直接结算结果。上述三项更新为领域补审完成。

圣诞节将属于我们沿用玩家选择界面，只有一个对手也需确认。更新了还在等待自动展示的三条旧测试，校验选人前无展示事件、选人后仅查看者事件投影有牌面、选自己牌或对手牌或跳过以及回合末去向。修复的通常额度、计分前选择及双方页面隐私均保留网页复验状态。未新增 UI 组件。

木叶双人入口本次复验在启动前中止。e2e-doctor 打开 .git/boardgame-heavy-budget/registry.lock 返回 EPERM，标准 run-e2e-single.mjs 入口等待 .git/boardgame-e2e/runtime-registry.json.lock 超时，未进入浏览器。无新增截图。未改服务、锁或权限。

### 指定行动、火山爆发与宝藏选择

12 月 28 日复核。上面 nms4 之后又复现了额外行动先打时的边界。限制测试初跑有三项失败。原方案递增 actionsPlayed，会将后续第一张通常行动误判成额外牌。只查已打次数也会把先打的指定额外牌当作通常行动。最终在 domain/commands.ts 匹配具体牌及即时额度，再应用伊莱莎和黑熊口粮限制。domain/reduce.ts 消费指定牌时扣回发放的 actionLimit，不占用通常行动计数。额外牌先打、通常额度已用尽、已打过一张额外牌及对手开启禁令均有正反例。补审表的伊莱莎与黑熊口粮 POD 行记录对应原文及剩余范围。

| 修复对象 | 原始效果原文（逐字） | 来源定位 | 发现的问题 | 实际修复点 | 验证结果 |
|---|---|---|---|---|---|
| 火山爆发 | 打出基地牌库顶的牌然后你可以移动一个你的仆从到那里 OR 摧毁一个没有玩家仆从的基地然后用两个基地代替。 | public/assets/i18n/zh-CN/smashup/cards/compressed/polynesian_voyagers.webp 第 9 槽，2026-07-28-polynesian-voyagers-intake-contract.md 第 77 行 | 确认移动后无移动事件，且缺少替换分支 | domain/abilityRuntime.ts 将带程序续接的答复交回原程序，保留旧派系入口。abilities/polynesian_voyagers.ts 用已有选择界面补上模式与基地，BASE_CLEARED 后在原位和场尾各放一个基地，必要时洗回弃堆 | 移动与跳过 2 项、模式选择与空基地替换及补牌 3 项全部通过 |

共享路径。15 文件扩大回归 cross5 共 512 项，首跑 508 项通过。三项旧宝藏断言缺少 defId，补全选择数据后继续保留宝藏 ID、来源下标、目标及最终结果断言。第四项为火山爆发误走同名旧处理器，无法取得目的地。green6 按失败名称和关联分支复测 12 项全部通过，含四个原失败。火山爆发替换分支另经历 vr 初跑 3 项失败、2 项通过，补实现后 5 项通过。圣诞夜惊魂对象回归增加额外行动限制后 18 项通过。多批存在重叠，不合并通过总数，未将此前 530 项的结果视为本次增量后的全量结果。

新增交互。火山爆发在场上存在没有玩家随从的基地时才提供两种模式。新增基地模式保留移动或跳过，替换模式只列没有玩家随从的基地，不触发得分。涉及中英文提示、两种模式下的目标选择和双方观察结果。真实网页验收未完成。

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

## 12 月 27 日验证证据与当时残余范围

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
| 交互真实入口 | representative_only | 后续 14 个网页用例通过，含两席联机，覆盖范围见最后一节 |
| 验证证据 | representative_only | 见修订记录及各测试文件，限所列场景 |
| 新交互覆盖矩阵 | representative_only | 212 组逐组记录代表、版本和证据范围，见 interaction-accepted.json |
| 最终截图 PASS 清单与 VIEWER_URL | representative_only | 已取得网页操作与截图，未逐图做视觉验收或发布截图页面 |
| 共享影响与代表链依据 | representative_only | 见修订记录及各测试文件，限所列场景 |
| 缺口分类与范围裁定 | passed | 见两张逐项表和未通过断言清单 |
| 旧 evidence / 旧结论回写 | representative_only | 见修订记录及各测试文件，限所列场景 |
| 残余范围声明 | passed | 见两张逐项表和未通过断言清单 |

### 交朋友 POD 录入合同（locked）

ghost_make_contact_pod · Make Contact · 幽灵。主源 public/assets/i18n/en/smashup/cards/compressed/tts_atlas_10.webp（1876×2100，SHA256 5316479B90B36B6F2790FE7CB8C96EB129C3F8B35C10DC5B411422DAF09CDD60）。englishAtlasMap.json 与 pod-atlas-config.json 定位 5×4 第 6 帧（从零起），内存完整裁图 x375 y525 w375 h525。上方白字标题、蓝色幽灵画面、白字 Action 和右下幽灵标记，无额外数字、费用或操作区。图面原文如下。

> Play on a minion. If you have any cards in your hand, destroy this action. Otherwise, take control of this minion. Ongoing: After this action leaves play, give control of this minion to its owner.

打在一个随从上，打出后按剩余手牌判定自毁或控制，持续至行动离场后归还拥有者。双语 effectText 误用了经典版打出门槛。ghosts_pod.ts 定义目标，ghosts.ts 处理分支，reduce.ts 处理离场。无需新增选择交互，无未决图面字段。

交朋友 POD 双语文案已按原卡纠正。移回牌库顶、移出游戏的两项回归在修复前均取得错误控制方 0，修复后回到拥有者 1 且保留其他附着。解除附着、移出游戏、埋葬、收存及公共离场路径现在读取同一实例的 onAttachmentLeavePlay，场内重新附着独立。ghosts.test.ts 32 项通过。仅补齐此行的领域证据。

### 12 月 28 日按交互复核

在仓库根执行 `node --import tsx scripts/verify/smashup-interaction-audit.ts --remaining --accepted evidence/smashup/interaction-accepted.json --json`。省略 --remaining 扫描全库。hand 和 activations 按操作列成员，pending 每种未登记代表证据的操作只出现一次。入库时按 key、对应入口 revision、代表对象、证据文件和范围复核。共享实现变更会使该入口的已有记录进入 stale。组件以外的特例仍须核对逻辑差异。批准仅覆盖约定的操作至交接，不外推后续选择和结算。

- 全库 2223 张定义、204 个基地。2251 条手牌绑定归入 31 组，主动能力从 20 组去掉标签兼容层重复声明后为 18 组。剩余补审对象对应 1753 条手牌绑定、27 组，319 条主动绑定、16 组。数量反映待核对的操作分组，不等于缺陷或需要重跑的浏览器用例数。
- 其余入口从运行时触发时机、反制注册和 prompt 来源单列。10 项都能定位。mounties_eh 和 world_champs_eh 复用同一 canTriggerEh、worldChampsEhTrigger 和 worldChampsEhSpecial，条件为本人回合首张行动且有己方随从。mounties-legality.test.ts 9 项通过，覆盖响应、回手、反制与次张行动反例。此证据只覆盖领域行为。
- 代表复用记录 alien_invasion。原补审表提交 2a969cf22d 同名行及 e2e/smashup/smashup-base-minion-selection.e2e.ts 第 2303 行起，从普通手牌点选目标随从后交接到另一基地。复查至本次 revision，原用例、外星人实现、手牌与目标判定未改，Board 增加折叠栏位置样式，commands 修改额外额度与伊莱莎限制。本次只复用无额外额度、无上述限制的普通打出，不覆盖新限制。Collateral Damage 历史用例从牌下储存区打出，不作手牌入口证据。
- 五个交互审计文件 28 项通过。handInteractionAudit.test.ts 5 项通过，含同组普通行动在己方、对方随从与空基地、手牌量 1 和 2 的合法目标对照。自动提取发现的动态 branchingChoice.ts:507 属于现有通用配置转发。静态来源有处理器不证明真实页面可交互。未给逐个来源新增 E2E。
- 双人真实入口重试 e2e-1798387965500-k2t3kj 在 20 秒选派系等待结束时仍显示“加载游戏模块”。仅本用例改用现有 60 秒开局等待，保留素材加载与断言。复跑在连续三次可用内存低于 1% 后被 watchdog 终止（0.22%），无双人验收结论。后续 doctor 采样 CPU 100%、可用内存 0.92GB，启动上限 90%、内存下限 1GB。未关闭保护或结束其他工作进程。

## 2026-12-28 后续选择归并与双人复验

这一节更新上面的双人阻塞和动态分支提取记录。执行 `node --import tsx scripts/verify/smashup-interaction-audit.ts --remaining --json`，默认读取 `evidence/smashup/interaction-accepted.json`。不带 --remaining 可查看全库。每个操作只登记一个代表、实现版本、证据文件和适用范围。先核对全库代表再筛选未完成对象。重复记录、文件缺失、代表不属于该操作会报错。修改共享实现后旧证据失效并重新进入队列。实测把代表换为不存在的来源时命令拒绝该记录。

- 手牌和主动能力按补审表筛选，分别为 1752 条绑定、27 类和 319 条绑定、16 类。后续弹窗按全库提取，来源与卡牌多对多。1372 个建窗或转发位置（含条件展开和 3 个适配器）对应 1524 个来源、1253 组候选及提交配置、148 类共享操作。静态找到 60 个产生后续选择的起点，未定位来源、未解析建窗、缺失处理器、提取告警均为 0。动态运行时分支仍需用行为测试核对。
- 建窗按目标、面板、单选或多选、控制项、展示方式、用途和预览归并。候选、接收人、工厂参数、后续交接单列。木叶决斗先选与次选共享点选步骤，分别保留候选约束。分支恢复使用外层 program 注册的处理器，6 个 fairies 调用的具体执行器分开记录。移除原动态告警豁免。resolveOrPrompt 无直接生产调用，只保留转发位置。
- 木叶复验命令为 `node scripts/infra/run-e2e-single.mjs default e2e/smashup/smashup-konoha-online.e2e.ts --workers=1`。此前先后遇到虚拟列表未显示派系、预置局面未同步回合和阶段、交换后在基地卡内部查找同级随从。测试现使用实际搜索框，同步预设局面，并核对服务端基地归属和目标基地容器内可见随从。e2e-1798391920782-eu3ixg 通过 1 项。双方手选派系，预设出牌前局面后点击卡卡西复制佐助并交换，打出终结谷之战、选两名决斗者、双方跳过，核对回手位置、所有者、行动消耗和弃牌。未验证决斗出牌的其他分支。
- 实测代表覆盖普通手牌无目标行动、场上随从天赋、普通随从单选。另复用上节标准版入侵的第二步，smashup-base-minion-selection.e2e.ts 第 2303 行起等待 alien_invasion_choose_base、点击基地 1 并核对随从实际到达。此次未重跑该历史网页用例。两类点选分别关联 232 和 130 组配置。当前筛选下共 187 个操作键尚无已登记代表（手牌 26、主动 15、全库弹窗 146），其中可能已有历史证据。不能把这项统计换算为缺陷、浏览器用例数或对象补审完成数。
- 入侵两版共用图集及移动程序。旧版 POD 对带 ghost_incorporeal 的对手随从提前报错，标准版会进入过滤后的选择。统一 getActionMinionTargetRule，手牌审计直接使用真实判定。两个版本在保护用例中都只剩合法随从，普通目标从基地 0 移到 1。手牌版本更新仅涉及该入口和既有三类特例判定提取，复核标准版与木叶无目标行动路径不变。alienAuditFixes 和 handInteractionAudit 合计 25 项通过。补审台账只新增有完整对照的 alien_invasion_pod。
- 修正极客回手、格林童话团队合作的已知卡处理按钮，以及美人鱼女王、神秘客、通路禁止 POD、火焰陷阱 POD 的模式按钮。保留取消与即时校验，新增旧目标类型检查。删除波利尼西亚航海家未调用的私有建窗函数。四个派系文件验证 158 项通过，另四个模式与交互链文件 149 项通过。格林童话断言改为通过 getSimpleChoicePrompt 读取后单项复验通过。面板和交接测试 72 项通过，最终提取、目标、展示、交互链与归并测试 41 项通过。不同轮次有重叠，未累加。

## 历史证据归并

2026-12-28。以新增 201 项历史领域结论和 7 项直接补审更新上节数字。原有 260 项不重复排审。运行 `node --import tsx scripts/verify/smashup-interaction-audit.ts --remaining --json`，用 objectQueue 回查 1697 个对象。180 个有旧审计表格候选行。继续递归查找 evidence/smashup 下的 Markdown 后，另有 767 个在其他位置提及，750 个没有找到精确 ID。排除本次补审台账与当前报告本身。正文提及只作定位，中文名和其他目录可能还有证据，不能据此断言从未审计。

| 历史矩阵 | 参考提交 | 复用的领域记录 |
| --- | --- | ---: |
| Big in Japan | 97e76dd54c | 59 |
| What Were We Thinking | e990af2f0a | 52 |
| shayu | 65d4ba266b | 30 |
| Cease and Desist | 4785d09333 | 26 |
| yuanhou | 65d4ba266b | 19 |
| 极客专项 | e990af2f0a | 15 |

逐项依据在补审表。核对历史行、英文规则文字和本轮通过的对象行为用例。极客原先仅有名称的五项按本地卡图和专项报告补齐，英文为本轮翻译。未按照派系整批放行，排除了已撤销结论、只靠相邻卡复制的旁证以及只有注册引用的条目。复用只覆盖记录的领域行为，未覆盖其它版本、额外分支或游戏内展示。排审脚本核验历史行内容摘要、现行英文规则和测试标题，原表格行移动不影响复用。实测五项文字空缺时回到队列，补齐后复用 201 项，已失效 0 项。该检查不自动识别所有实现和测试正文变更。

### 交互复用

新登记七项。Collector 用手牌点基地，以及在有跳过按钮时选择合法随从，见 smashup-base-minion-selection.e2e.ts 第 2135 行起。斥力靴计分前点击 Special，见 e2e-1795447606260-bxz6c1。Cease 的有债必还和合体形态分别点选己方随从、基地。极客粉丝在普通随从额度用完时发动手牌能力，禁卡表在已打开面板中搜索并点选卡图。后者开窗命令通过测试工具提交。旧版 Cease 选择玩家和 Big in Japan 多个后续选择同样使用命令提交，未当成点击证据。本次没有新跑网页测试。

在全库登记 12 条，当前筛选命中 11 条。局部选项函数的返回值现在能区分卡图与按钮。全库弹窗由原 148 类细分为 156 类。剩余对象对应手牌 26 类、主动能力 16 类。合计 198 类中 187 类尚未登记有效代表（21、14、152），旧数字碰巧也是 187。分类和范围都已变化，不能据此推断需执行的网页测试数。静态提取的 1524 个来源没有未定位项或缺失处理器。

### 修复和验证

- 非月球替换基地曾两次报告新基地不在牌库。调用栈分别指向 processAffectTriggers 和 processDeckInspectionTriggers。原事件与派生事件的各轮扫描都从各自批次起点重放，只继承之前扫描产生的系统状态。验证没有重复消费警告，牌库只少一个新基地，弃堆只增加一个旧基地。反应和基地相关六文件 298 项通过。
- 令人震惊旧断言遗漏了合法候选的 defId。补齐合法快照和伪造新候选中的同一字段，以隔离晚出现的基地。红测 1 项失败后，定向 8 项和包含该文件的 13 文件 525 项通过。极客和反应队列四文件 60 项通过，建窗分类及完整性 21 项通过。
- 三派系双语规则按 cards/longzu 的 12、13、18、25、26、28 格及 base/shayu 的 0、1、3、4、7、10 格补齐。旧的 base/compressed/longzu.webp 与 6 月 3 日修订冲突，无生产引用，已移出正式目录保留在 temp/smashup-audit-20261227-1798377529565/obsolete-base-longzu-946b2147.webp，SHA-256 为 946b214749a58ce02135cb1893f46c07cb3ba1f29a0ce87eba6d77368c008438。同步清理两份清单中的旧图记录，按游戏清单恢复根清单的卡图源 PNG 元数据。原资源断言保留。接入与能力三文件 59 项通过。未上传或部署。各次验证有重叠。

## 12 月 28 日按交互归并与牌面复核

当前台账共 2165 项，2165 项补审完成、0 项补审中、0 项待补审。前文各批次数字保留为当时快照。已归并最初 947 个对象的历史引用，涉及 299 份报告、1890 对对象与报告、7304 处行号。按原始名单回查，947 项补审完成、0 项补审中、0 项待补审。仅提名、撤回结论、部分风险说明都不能单独证明通过。

复算用 `node --import tsx scripts/verify/smashup-interaction-audit.ts --remaining --json`。按手牌、场上主动能力及弹窗控件分别记录代表和范围。弹窗选择的对象来源仍保留独立绑定。同版复用需比对双语规则、牌面数据、变体关系、能力映射和操作入口。只复用原行已证明的结论。领域证据以测试文件、断言位置和 LF 归一化摘要定位。代表操作仅覆盖该交互，不能推定所有卡牌结算正确。

### 牌面与实际结算

- 以中文 base/zhongguo 第 0、1、2 格为准，撤销旧汇总对三个基地的相反判断。时髦镇每回合可复制一次至本基地另一己方随从，跳过不扣次数。廉价小饭馆只在基地行动将进弃牌堆时改洗回拥有者牌库，随机顺序随事件保存。卡车服务站在回合开始可选择双向转移基地行动，保留归属。覆盖清场、转移、回手与不发动。
- 斥力靴 POD 补上计分响应窗口和发动入口。绿色战队经典版与 POD 的额外随从能力分开。补齐三张超级英雄 POD 的双语卡文。冲浪企鹅可移动本基地其他玩家的随从，保留原拥有者。
- 逆转夺控后的年轻火枪手按新控制者响应。舞王不受每回合一次限制，两个同名战术同时间戳也分别结算，复制本身不递归触发。
- 阿瓦隆迷雾改为把选择的至多三张随从洗入原牌库，补入牌序断言。经典浪人按 aiji 第 21 格放一枚标记，POD 保持两枚。武者之道按 aiji 第 19 格，只在当回合离场进弃牌堆时抓一张。覆盖跨回合、计分、队列归属和牌库底替代。
- 兵蚁按 cards5 第 43 格转移一枚指示物。六足死神以项目《泰坦机制与卡牌抄录》和 taitan1 第 5 格为准，七枚即可进场，无需弃牌，随从离场需实际有标记，不限控制者。英文 tts_atlas_8789f47742 第 12 格印的是六枚加弃牌版本，原图保留，版本差异仍可见。终止使用旧弃牌弹窗。

- 神圣炽天使补齐中英文能力。绿洲丛林经典版英文图从迪士尼的 22 点基地改回 12 点的 Jungle Oasis。漂亮美眉八个英文基地按 tts_atlas_1219 从 0 至 7 逐格绑定。海盗 POD 按 tts_atlas_4 第 17 格补回每回合一次、可选择移动，蒸汽女皇按 tts_atlas_12 第 19 格只保护行动。译文同义时只认可 interaction-rule-equivalence.json 逐对核过的双语原文摘要，数据和绑定检查仍保留。
- 焦油坑按 base1 第 15 格，每次消灭都放牌库底。大图书馆按第 10 格依次决定是否抽牌，测试了第一位跳过、第二位接受和侦察兵并发触发。九命之家按 base3 第 1 格由拥有者决定是否拯救，恢复消灭时保留控制者。
- 埋骨地按 wangling_base 第 2 格，己方回合别处进入弃牌堆的己方力量不超过 3 的随从可选择埋葬，接受后记次数。无面者之城按 yuanhou 第 5 格记录本回合搜牌。哥布林洞穴按 goblins_bases 第 0 格让各玩家分别决定是否掷币。
- 共享命令测试见 abilities/shared-card-effects、abilities/shared-talent-effects、bases/shared-base-effects。涉及的卡牌逐个断言，交互按控件复用。测试入口按文件定位，执行 node scripts/infra/vitest-cli-safe.mjs run --configLoader native --maxWorkers=1 --no-file-parallelism 加测试文件路径。

- 超空间排除出发地。交出控制权与交换人质按点选对象结算，交出随从使用控制权目标规则，允许选择免疫消灭的随从。太阳纹身按同一行动家族计数，避免经典版和变体各加一次。
- 对照中文 cards2 第 0 至 11 格，修正米斯卡塔尼克六张行动的中英文说明。变形，出发！在计分前允许只选部分随从，只有移动者临时减力。共享命令测试覆盖两种版本手牌打出新生吸血鬼的差异、跨基地交换、疯狂牌及计分前行动等。计分后可能自动切换回合，临时效果按结束回合前的事件核验。

- 持续效果核对见 abilities/shared-ongoing-effects。按 baokemeng 第 56 格修正人类的愚蠢，两版均防止其他玩家卡牌消灭己方随从，仍可移动。石像按实际移动发起者及随从控制者检查。飞行组件和触动定位附着宿主，触动取消宿主能力至回合结束。创世加力与失去保护持续至自己的下一回合开始。装甲剑龙 POD 修正中文天赋说明。飞艇采用移动目标筛选并兼容 POD 来源。

- 共享触发覆盖萌芽、自毁后登场、持续抽牌和行动加力。外星导师补充跨派系即时加力事件来源。九头蛇与邪恶大师按版本家族匹配，核对消灭后的移动、额外出牌和获分。自埋行动转出结算区，避免再次入弃牌堆。
- 共享泰坦用例核对 13 个对象的手动进场条件及部分力量和额度，未由此推断全部天赋。炸药惊喜按 aiji 第 42 格和英文 tts_atlas_54 第 5 格核对。玩家手中的副本可以因其他牌被对手查看而响应，牌库中的副本仍须实际被展示。
- 疯狂怪物派对与自助餐 POD 以 tts_atlas_24 第 1、2 格核对，保留消灭触发与反制窗口。凶恶百倍 POD 以 vigilantes_pod 第 9 格核对，通常行动选择 0 至 3 枚标记，计分未获胜时可从弃牌堆回手。

- “谁爱你，小老弟？”用 vigilantes_pod 第 11 格校正抓牌和额外打出两种选择，复用悬浮机器人的选基地交互。第 5 格“不屑一顾”改为当地其他玩家的随从减一，到控制者下回合开始失效，后来进场的随从同样受影响。
- all_stars_pod 第 4、9、11 格分别核对非无限循环、准备战斗、粉丝。手牌打出标准行动、挑选两张并决定余牌去向、弃置换牌分别使用既有的能力。炮灰采用改向提示，修复忍者行动误标为非行动的问题。维京葬礼按 aiji 第 2 格判断拥有者，借来的宿主不移出游戏。
- 全副武装按 cards1 第 47 格和英文说明处理已进入结算的能力。项目旧审计笔记“仅限对方”与原卡有出入，这里以原卡为准。POD 保护保留对手限定。葫芦小金刚进场扣除通常随从额度。终极之歌限定己方额外随从基地、无合格随从时展示手牌、强制进场的随从能力持续取消到回合结束。数羊按每个行动实例每回合一次处理。
- 场上持续行动此前只登记了计分后的能力，系统未生成相应选项。现在幽灵和鬣狗巢穴均通过当前计分基地的响应入口，核对控制者、目标、压制和已使用来源。幽灵走到实际的接收标记选择。没有给所有持续行动添加通用的额外按钮。

### 共享交互核对

运行 `node --import tsx scripts/verify/smashup-interaction-audit.ts --remaining --check --json` 检查对象与全库入口。清空对象队列后仍核对手牌 31 组、主动能力 18 组和弹窗 163 组。1382 处弹窗构造位置和 3 个适配入口解析为 1266 个绑定组。1533 个来源保留各自处理函数。没有把可复用的外观当作相同的结算。

- 17 组沿用已核实的代表证据。新增计分后基地行动分支时按变更前摘要核对原代表，原命令、响应与布局分支未改。新增入口证据基于 shared-entry-contracts.test.ts 的 41 组命令校验，覆盖代表合法提交和非当前席位拒绝。
- PromptOverlay.groups.test.tsx 使用每组的一个来源和构造的选项验证 154 组控件。条件多选分别测单选和多选。核对提交的交互 ID、选项 ID、顺序及跳过，有棋盘直选的组还核对目标分流。这里使用组件测试和卡面替身，不能证明每个实局里有正确的图、位置、候选或后续结算。
- 台账中圣诞夜惊魂六张牌等原补审中行按所列领域断言结案。莎莉、冬季惊喜、锁震桶、零零、圣诞服装、万圣节镇居民的具体浏览器路径没有逐牌复跑。新控件根据结构产生新分组。已有记录校验代表归属和版本，新测试还检查测试文件摘要。场上来源与具体能力的差异仍由对象用例覆盖。

### 实际网页入口

七份脚本在 e2e/smashup 下，使用 `npm run test:e2e:file -- <文件>` 分别执行。共十四个用例通过，其中圣诞夜惊魂使用双人联机。

| 文件 | 实际观察 | 运行记录 |
| --- | --- | --- |
| smashup-zhongguo-funky-town-base.e2e.ts | 实点第二张重叠随从，原目标和复制目标各一枚，抽一张，交互与触发队列清空。修复前禁用牌悬停层会挡住第二次点击。 | e2e-1798430441299-t9yznw |
| smashup-zhongguo-truck-stop-base.e2e.ts | 结束上一回合后实点转入行动，来源基地清空、拥有者不变。 | e2e-1798429860423-cibwrs |
| smashup-zhongguo-greasy-spoon-base.e2e.ts | 计分清场后核对行动去向及手牌数量。 | e2e-1798429706392-vesqde |
| smashup-zhongguo-rally-before-scoring.e2e.ts | 普通与计分前分别实点，核对增益、让过及清场。 | e2e-1798432848217-kmg4t4 |
| smashup-zhongguo-turn-the-beat-around-before-scoring.e2e.ts | 普通和计分前各实点同基地加力与减力，核对让过后没有残留响应。 | e2e-1798433110243-xhn2ds |
| shared-audit-decisions.e2e.ts | 火山爆发新增并移动，选择空基地替换成两个。展示力量四随从后分别抓牌和点基地额外打出，普通额度保持未用。 | e2e-1798439567110-fadzq6 四例通过 |
| christmas-online-feedback.e2e.ts | 双方选完派系后实点对手，只有出牌者能看牌，借牌归还。螺旋山丘与万圣节镇逐席选修正牌，前者回手，后者多选确认后归还拥有者。 | e2e-1798434371720-b6q1yb 前者及隐私通过，万圣节镇按页面“确认 (1)”修正定位后单跑 e2e-1798434626050-bfprh4 通过 |

万圣节镇、螺旋山丘及哥布林洞穴由系统依次询问有资格的席位，每人可独立跳过。补审表的基地已全部有领域结论。弹窗工具现在读取对象参数透传的多选配置、本地选项函数及牌池默认展示，避免把万圣节镇与螺旋山丘误归为同一控件。

操作代表见 interaction-accepted.json 的 base_funky_town 与 base_truck_stop。测试文件位于 src/games/smashup/__tests__，涉及 abilities/zhongguo-new-factions、abilities/musketeers-resolution、abilities/avengers、abilities/penguins、abilities/round-table-knights、abilities/samurai、baseScoring、reactionQueueEventPlayerContext 及 smashup.smoke 中的六足死神。未对全部派系作网页或视觉验收，未发布。

### 最后一次复核

- 原始 947 项中，850 项回到领域断言，97 项按同版合同复用。历史记录中的提名不计为通过。整表共 201 项直接复用历史行，431 项同版复用，两项数字的分母均为 2165。
- 专项审计采用 vitest.config.audit.ts 和 src/games/smashup/__tests__/。首轮 552 项通过，4 项失败。补充维尔反制文案匹配和埋骨地选项的目标标识，明确移动发起者，抽牌从运行上下文取随机源。复测 29 个文件 556 项通过，无跳过。此前列出的 30 项失败保留为旧记录。
- 默认配置复测 abilities/shared-、bases/shared-base-effects、PromptOverlay.groups 与 PromptOverlay.interactions，14 个文件 441 项通过，无跳过。应用类型检查和本轮共享用例、审计脚本的定向严格类型检查通过。
- 对照试验只在临时证据副本中改错一项泰坦天赋的测试摘要。对象队列仍为空，检查退出码为 1，仅这一个操作重新列出。使用正式记录检查，待审、失效、过期和已移除的分组均为零。


## 12月28日实施中15派系收口

用户明确授权验收通过后解除实施中。对象范围固定为原矩阵239行，含209张卡牌与30张基地，不能随状态变化丢失范围。复用原合同和领域证据，只对失效或新增语义补审。

新增或变更的交互合同如下；实际验收结果见本节后文。

| 合同与来源 | 真实入口 | 玩家动作与选择 | 权威后态 | 禁止错误 |
|---|---|---|---|---|
| 莫奈持续能力，官方 Geckos 卡文 | 正式在线双席房间，出牌阶段控制者 | 点击场上莫奈，用一次行动机会抓牌 | 行动计数增加、抓一张，来源留场，耗尽后不可再发动 | 作为天赋每回合限一次、伪造一张实体行动、遗漏行动后触发 |
| 莫奈即时额外行动替代 | 结束了回收附着行动后的正式窗口 | 选择莫奈替代本次即时行动 | 本次窗口关闭，普通额度不增加，取回牌留手 | 反复消费同一次机会、把取回牌弃掉 |
| 起源故事，用户本轮明确裁定 | 在线手牌，牌库顶非目标牌在合格牌前 | 打出，看到公开揭示，关闭展示 | 取合格牌，其余洗回，额外行动保留 | 跳过揭示、非目标牌丢失或重复制入 |
| 沉默小丑修后入口 | 在线从手牌打出，弃牌堆有标准行动 | 点基地，再选弃牌行动并决定附加可选效果 | 借打行动结算，牌堆去向正确，无旧持续入口 | 预置场上后直接从弃牌打牌冒充onPlay |
| 爱普莉尔中文卡图 | 正式手牌放大 | 点击次级检视 | 完整牌面末句显示抽一张牌 | 显示旧的力量4随从限定、修改其他卡图 |

逆转新增己方候选、融合牌分类及团队合作新增引用复用原控件，各对象用正式领域命令检查候选及效果。不得把共享控件通过外推为未测规则子句。

### 本轮修复与直接证据

- 起源故事按用户明确裁定逐张公开揭示到合格随从／杀人狂，取出合格牌，其余揭示牌洗回剩余牌库。普通随从与必须杀人狂两分支均有行为用例；双席网页确认公开展示、目标入手、其他牌仍在牌库、额外行动保留。
- 莫奈补齐用行动机会换抓牌的持续发动入口。普通、指定、共享弹性及即时额外机会分别消费正确额度，不生成实体行动；保留视同打出行动的规则事实。卡卡西复制、来源压制、全局限制、过去的帮助／信件存牌清理和AI枚举使用同一来源解析。
- 逆转允许己方被自己的设置压住的随从作为目标。未改变控制者时不登记虚假恢复，但仍销毁己方行动。
- 融合牌在杀人狂、小丑、阿南西、格林、俄国童话、摔跤手与剑客的隐区检索中使用共享随从型／行动型判定；逐来源验证候选、提交与去向。团队合作补上影舞者及POD的自名引用，中文名字对齐。
- 牌库搜索复用现有空库重建和借牌所有权处理。九个此前空库直接跳过的来源在洗入事件正式提交后再取候选。检索结束洗牌，所选牌按合同公开，确无合格牌也完成检索与洗牌。
- 小丑女和林中小屋把拒绝留在搜索前；接受搜索且有合法牌时必须选牌，不能查看后假装未找到。小丑女弃置行动，小屋将随从入手；无合格牌仍洗牌。
- 樵夫斧头等待防止摧毁询问结束，按实际摧毁事实决定搜索。防止窗口保留行动因果归属；现有行动帧续接改为栈，先完成内层搜索，再恢复决斗／借牌等外层。逐项保留反制取消策略，并支持旧单槽存档恢复。九命之家救下与拒绝救下、内外层顺序都有正式命令回归。
- 麦当劳小丑没有行动可取时仍公开揭示全部牌库并洗回。沉默小丑从手牌打出的实际入口取代旧场上provider证据。

搜索通则对照[发行商详细规则](https://smashup-rulebook.alderac.com/wiki/Detailed_Rules_for_Cards,_Abilities,_and_Other_Wackiness)，可选范围同时对照本地锁定的英文卡文；不套用其他游戏的主动检索失败规则。

### 正式网页验收

统一脚本：e2e/smashup/smashup-in-progress-closeout.e2e.ts。通过项目原生 run-e2e-single 入口运行，在正式在线双席房间完成选派系后注入合法动作前状态，实际点击手牌、基地与选项，最后回读服务端状态。五条代表均已各自通过；不将同一控件的每张卡再重复网页审计。

| 代表 | 实际观察 | 通过记录 |
|---|---|---|
| 莫奈普通机会 | 点击场上来源抓牌，消费额度，耗尽后入口关闭；检视抽到的爱普莉尔 | monet-capture.log，1例通过 |
| 莫奈即时机会 | 回收大砍刀后选择改为抓牌，取回牌留手，普通额度不增加 | remaining-online.log，对应例通过 |
| 起源故事 | 双席看到非目标大砍刀与合格杰森，关闭后杰森入手，其余牌洗回 | e2e-1798450747387-uribp5，对应例通过 |
| 沉默小丑 | 手里点基地落场、借打弃牌围巾、抓牌后跳过附加弃牌、结算结束 | e2e-1798453207072-f7pfs6，此例通过 |
| 小丑女 | 搜索前决定、卡牌网格选围巾、围巾弃置、其余留库且交互结束 | girl-online.log，独立1例通过 |

沉默小丑同批的小丑女原用例因面板定位错误失败，未把整批记为通过；修正为实际卡牌网格后独立复测通过。日志是本任务临时复现输出；长期复现依据为脚本、源代码和依赖锁。

截图保存在 [Current](15派系审计/Current/)。已人工查看起源故事公开展示、沉默小丑选择、莫奈即时替代、小丑女搜索前决定与强制选牌及修正后的中文牌面；截图仅证明相应页面状态，完整链由同一用例最终状态断言证明。

### 中文牌面资源

爱普莉尔中文原图末句错误限制为印刷力量4的仆从。前轮只修正规则段，作者母版的其余16槽与原运行图内容一致。先前误用无损WebP导出造成15.63 MB，本轮已按项目质量95、不降采样压至4,626,078字节，比原4,776,586字节更小；最终有损压缩具有轻微像素差异，文字与卡面内容已核对。两层manifest及正式页面实际响应哈希一致。补出的PNG仍是依据原运行图与文字修正生成的可编辑母版，不能称为找回原始工程源图。详见[牌图压缩验收](2026-12-28-geckos-atlas-compression.md)。

[正式手牌检视中的压缩修正版](牌图压缩/Current/爱普莉尔-压缩后.png)。资源合同改为核对实际存在的源图和运行图，不再要求源图必须不存在。

### 最终结案

- 本轮固定15派系、239个唯一对象（209张卡、30个基地），矩阵全部已验收。历史2165项原范围继续固定，本轮与其无重复对象；合计2404个唯一对象。本轮复用旧合同、控件及仍适用的行为证据，失效或新增语义补审后才结案。
- 55个测试文件、977项通过，零失败、零跳过。共享入口42项与控件组件155项在其中。状态相关组件与资源合同复测37项通过；木叶默认池旧断言改为验收后加入已启用DIY的默认池，其所在文件4项再测通过。列表、详情、可选性和原有扩展启用边界均保留正确行为。
- 应用类型检查、定向严格类型检查（新增规则测试及审计工具）和本轮差异空白检查通过。独立复核已核过莫奈的复制／存牌语义、搜索、融合分类、摧毁防止归属与续接顺序。
- 15个实施中状态已从唯一元数据来源移除。矩阵固定审计派系全集，不再根据实施中标记动态缩小；每行绑定历史原合同、当前行为用例摘要及双语规则／正式定义摘要，并直接核对展示文案。
- 共享交互共214组：手牌31、主动19、弹窗164。采用当前组件／命令回归和已核网页代表更新受影响版本，保留原证据范围；两个新组分别为莫奈持续发动和小丑女强制牌库选择。没有按每张卡重复控件审计。
- 原生审计检查通过：实施中矩阵239项及历史台账2165项均退出0；待审、失效、过期、已移除分组及已验收但未解除标记均为0。对照副本只改坏莫奈的一项用例摘要，退出1且仅莫奈重新列队。正式记录未被对照检查修改。
- 当前为本地验收完成，未提交、推送或部署。五个新网页代表的动作前状态是合法注入，不声称从随机开局打完整局，也不把功能或截图外推为所有搭配的逐牌视觉验收。

复现门禁：

    node --import tsx scripts/verify/smashup-interaction-audit.ts --object-matrix evidence/smashup/2026-12-27-faction-matrix.md --check --json
    node --import tsx scripts/verify/smashup-interaction-audit.ts --remaining --check --json

完整对象清单与逐项引用：[239项验收矩阵](2026-12-27-faction-matrix.md)。新能力和搜索回归位于 src/games/smashup/__tests__/abilities/ 的 geckos-monet-action-replacement、luchadors-reversal-own-target、diy-killers-origin-story、in-progress-fusion-selection 和 empty-deck-search；邻接范围及其原有用例继续保留。

### 牌图压缩补充验收

本轮仅复验受影响图集：15项资源合同通过，正式在线抓牌与检视1例通过，实际响应4.63 MB且SHA匹配；其余四例动作源码经摘要核对未变，按原范围复用。当前压缩与截图见[独立收口记录](2026-12-28-geckos-atlas-compression.md)。原15派系对象审计和状态解除结论保留，未发布。
