# 大杀四方《半场战争》四派系批次审计回写

> 历史批次快照。2026-12-28复核已写回[当前对象矩阵](2026-12-27-faction-matrix.md)与[主报告](2026-12-27-faction-audit.md#12月28日实施中15派系收口)。旧失败只证明当时版本，当前规则、交互与开放状态分别核对。


## 2026-11-21 忍者神龟全面审计收口（实现仍有缺口）

- 真相来源：[发行商忍者神龟卡牌说明](https://smashup-rulebook.alderac.com/wiki/Adolescent_Epic_Geckos)。本节仅回写当前派系，不改变其他三个派系结论。
- 爱普莉尔没有己方印刷战力 4 随从时，抽牌为可选；旧实现强制抽牌。现有选择抽牌或跳过；无牌可抽时不显示无意义交互。她可以用不同名随从交换，旧候选排除印刷战力 0 的随从，已修正。领域测试 `-t 爱普莉尔` 5/5 通过；两条预置真实页面抽牌/跳过测试 2/2 通过，运行 `e2e-1795176192987-wmauyc`；零战力随从交换预置页面 1/1 通过，运行 `e2e-1795177591836-p7ayx4`。两次均检查交互截图；完整在线 AI 验证尚未完成。
- 爱普莉尔图面冲突：真实页面放大图（`e2e-1795233191161-w7i9kg` 失败截图）写“抽一个印刷力量4的仆从”，发行商原文及本地中文规则文案均为抽牌库顶一张牌，不限定牌种或力量。该冲突位于中文卡图本身，当前尚未修正或验收，不能称为此牌全面通过。
- 爱普莉尔交换候选进一步接入场上来源随从的有效名称，预置获得额外名称的跨派系领域回归通过；交换相关领域定向回归 7/7 通过。共用的 Abe 动态名称生命周期、该组合真实页面和在线隐私仍待验证，不将此项外推为完整名称系统通过。
- 爆炸新闻：发行商要求选一张抓取，其余牌按任意顺序放回；原实现抓牌后无重排交互。现通过正式能力续接和有序选择合同处理余牌；领域回归检查所选牌入手、余牌顺序、未查看牌保持其后，以及 AI 能构造合法排序。预置牌库后从手牌实际出牌，在页面点击抓牌、逐张排序和确认后核对牌库，1/1 通过（`e2e-1795231457776-qopsrs`，截图已检查）；联机隐私与完整 AI 对局尚待验证。
- 北斋：天赋每个基地至多选一个随从；旧实现允许提交同基地多个选择后静默丢掉重复基地。现改为共享选择合同限制 `baseIndex` 唯一，领域测试验证非法同基地组合拒绝、跨基地组合生效及 AI 合法选择不含重复基地；牌桌多选确认按钮也接入同一约束。天赋门槛现按实际打出行动数而非常规额度判断，同时修正康定斯基同门槛；预置一次常规和一次额外行动的真实页面 1/1 通过并检查截图（`e2e-1795226590527-xe2r69`），完整在线 AI 对局尚未验证。
- 大师的教学：首张行动时无己方随从，仍须执行独立的额外行动部分；旧实现直接结束。现已补分支，领域测试通过，预置真实页面实际打出后获得额度并打出下一张行动（1/1，`e2e-1795225576711-6raf25`，截图已检查）；首张行动事实与额外行动组合仍需复核。
- 首张行动：原实现读取额度计数，连续两张回旋踢时第二张错误只抽一张；大师的教学在此前打出额外行动时也会误走首张分支。现将实际行动序号随出牌事实与既有反制结算传递，选择恢复时沿用同一序号。相关领域回归覆盖连续出牌、大师教学、对手让过反制、阿南西额外打出与无限循环额外打出；预置页面实际连续打出两张回旋踢后核对四张新手牌 1/1（`e2e-1795232613017-vu30ra`，截图已检查）。尚需覆盖旧存档中途升级与完整在线对局。
- 壁虎力量：旧实现按额度判断，且条件未达仍能消耗天赋。现由行动事件归约按卡牌实体记录每回合打出次数，排除本牌后检查其他行动，未达条件时在命令层拒绝；测试覆盖前回合附着、本回合附着、实际打出两张其他行动和各玩家回合重置。预置额外行动额度后通过页面实际附着、出牌、悬停附着牌并发动放标记，1/1（`e2e-1795233895693-5jttto`）；选择条由遮挡牌面改为顶部显示，截图已检查。旧存档若在本回合中途升级且缺逐牌记录，当前拒绝该天赋，兼容迁移尚未解决；移动和 +2 分支、线上 AI 仍待验证。
- 千层饼派对：非首张行动时应先打出额外低战力随从，再在该随从所在基地放置标记；真实命令链当前先出现旧基地的标记选择，领域回归失败，需完整承接额外随从及后续标记结算。
- 校园暴力：计分后特殊响应原来误走普通移动分支，现分离普通与特殊能力并从响应窗口取计分基地；获胜者原先也被错误提供该特殊响应，现由正式计分帧保存计分时排名并用其判断资格。预置基地后实际进入计分的真实页面 2/2 通过：未获胜者可回收该基地随从，胜者不可使用（`e2e-1795230315578-ohe218`）；领域测试另覆盖并列第一和计分后场上力量变化。计分收尾文件 17/17 通过，其余五份计分、反应和回合相关回归 40/40 通过；尚未覆盖所有特殊能力组合。
- 壁虎说唱：原交换选择允许跳过，且有己方随从但无可交换候选时首张行动丢失额外行动。现仅列出有合法候选的来源并要求完成交换；无候选时仍获得首张的额外行动。交换相关领域定向测试 8/8，预置页面实际出牌验证无候选后继续出牌及页面点击完成强制交换两条（`e2e-1795231609125-miplgw`，此前同场景截图已检查）。首张行动统一判断仍有下述遗留，不能推及非首张正确性。
- 下水道隐蔽处：第二张行动无需打到该基地也应触发，旧注册只监听目标基地且使用额度计数。现监听全场行动，并把行动序号作为触发事实传给结算；领域回归检查第一、第二、第三张及标记落点，预置真实页面 1/1 通过（`e2e-1795228367924-ocwk3z`，截图已检查）。所有玩家本回合行动张数在换回合时清零，回合外行动重新计数；基地触发队列、回合周期和阿南西之网相关领域测试共 38/38 通过。页面同场回旋踢少抽牌属于上条独立遗留。
- 验证状态：行动序号改动后的 `npm run typecheck` 通过；壁虎力量后续变更仍需再跑类型检查。完整 `half-the-battle.test.ts` 曾为 43/46，新增三条序号回归均通过，壁虎力量随后通过定向回归；千层饼派对、梵高仍待处理，莫奈持续能力也未完成。跨派系阿南西、怪客及注册表共 85/86，唯一失败为完美的礼物重复出现送牌选择；分别移除新增的出牌事件序号和能力参数后依然复现，原因未定。不得将这些局部结果当作整派系通过。
- 莫奈与梵高：源码只注册出场能力，未找到其各自持续能力的注册或对应派系命令入口；分别缺少以抽牌替代打行动并触发能力、标准行动存放及回合开始或赢得基地后的洗回。梵高在场时通过 `PLAY_ACTION` 打出标准行动后没有存放机会，新领域回归已复现失败。尚须按完整出牌时机和结算链补实现及玩家入口验证。
- 本轮已完成 C11 的 14 个卡牌定义、20 张实体卡及 2 张基地逐项规则与实现审计；这是“审计覆盖完成”，不代表所有规则都已正确实现。整批其他三派系仍未审，不在本轮继续。

### C11 对象级完整覆盖矩阵

| 对象 | 权威语义 | 消费点与直接证据 | 审计结论 / 未闭合项 |
| --- | --- | --- | --- |
| 北斋 `geckos_hokusai` | 打出时可给己方随从 +1；每回合至少打出两张行动后，每基地至多给一个随从 +1 | `geckosHokusai` / talent；领域测试核对行动数、同基地重复目标拒绝及 AI 合法选择；预置牌桌 E2E `e2e-1795226590527-xe2r69` | 规则实现和代表牌桌链有证据；完整联机 AI 对局及权限隐私未验证 |
| 康定斯基 `geckos_kandinsky` | 打出时本随从临时 +1；满足两行动后可选本随从临时 +2 或移动另一己方随从到此处 | `geckosKandinsky` / talent；领域测试走移动分支、覆盖门槛；希曼复制天赋领域用例另经 +2 分支 | +1 和两个分支有领域证据（+2 经复制入口）；康定斯基本体的 +2 牌桌路径仍缺直接验证 |
| 莫奈 `geckos_monet` | 打出时抽一张；持续效果允许在可打行动时改为抽牌，并如同打出行动触发所有能力 | 仅注册 `onPlay` 的 `geckosMonet`；未发现持续触发器、替代出牌入口或对应虚拟行动事实 | 功能实现缺失：持续替代、行动序号、行动触发器、AI / 自动推进消费者均未闭合 |
| 梵高 `geckos_van_gogh` | 打出时可将弃牌堆标准行动洗入牌库；打出标准行动后可存于本牌下；自己回合开始或赢得本基地后，将其下所有牌洗回牌库 | 仅注册 `onPlay` 的 `geckosVanGogh`；领域测试直接打标准行动后未出现存放交互 | 功能实现缺失：存放、回合开始释放、获胜基地释放均无运行入口；现有存放生命周期规则未被消费 |
| 爱普莉尔 `geckos_june` | 若己方有印刷战力 4 随从，可换成手牌或牌库里不同名随从；否则可选择抽牌库顶一张 | `geckosJune` / minion-swap 与 draw prompt；领域交换 / 可选测试、零战力目标测试；真实页面 `e2e-1795176192987-wmauyc`、`e2e-1795177591836-p7ayx4` | 规则实现有代表性页面证据；中文卡图写成“抽印刷力量 4 随从”，与正式规则及 locale 冲突，玩家可见语义错误仍在 |
| 爆炸新闻 `geckos_breaking_news` | 查看牌库顶四张，选一张抓取，其余任意顺序放回；若为本回合首张行动，额外打行动 | `geckosBreakingNews` / pick + ordered-return continuation；领域断言抓取、余牌顺序、未查看牌位置及 AI 合法排序；真实页面 `e2e-1795231457776-qopsrs` | 本地最终牌区链及代表页面通过；联机隐私和完整在线 AI 未验证 |
| 回旋踢 `geckos_flip_kick` | 抽一张；首张行动再获额外行动，否则再抽两张 | `geckosFlipKick` 读实际 `actionPlayOrdinal`；领域测试覆盖连续出牌、反制让过及额外打出；真实页面 `e2e-1795232613017-vu30ra` | 首张 / 后续行动数与本地收口有证据；旧存档迁移和完整在线对局未验证 |
| 壁虎飞艇 `geckos_gecko_blimp` | 首张行动移动己方随从并获额外行动；之后移动任意随从 | `geckosGeckoBlimp` 按实际行动序号过滤移动候选；现有合并领域用例走首张分支 | 静态消费链与首张分支相符；非首张任意目标及无己方目标边界缺直接验证 |
| 壁虎力量 `geckos_gecko_power` | 附着到随从；两张“其他行动”后可移动宿主、放 +1 或临时 +2 | `validateGeckosGeckoPowerTalent` 以逐实体出牌记录排除自身；领域测试核对条件及拒绝；真实页面 `e2e-1795233895693-5jttto` 只证明 +1 分支 | 正常存档计数与 +1 有证据；旧存档缺 `actionCardPlayCountsThisTurn` 时拒绝天赋；移动 / +2 牌桌分支和在线 AI 未验证 |
| 壁虎说唱 `geckos_gecko_rap` | 用己方随从换不同名、战力不高于它的随从；首张行动获额外行动，否则新随从 +1 | `geckosGeckoRap` / 强制 swap；领域测试覆盖无候选首张奖励、不可跳过交换、非首张加力；真实页面 `e2e-1795231609125-miplgw` | 主要交换及首张奖励有代表性页面链；完整在线 AI 与所有反制组合未验证 |
| 千层饼派对 `geckos_lasagna_party` | 先打出战力不超过 2 的额外随从；首张行动另获额外行动，否则在“该基地”给随从放两枚 +1 | `geckosLasagnaParty` 当前先按原 `targetBaseIndex/baseIndex` 建标记 prompt，再处理额外随从；完整领域套件红测 | 功能实现阻塞：标记选择发生在额外随从实际落点之前，可能指向旧基地；领域测试失败，无真实页面收口证据 |
| 校园暴力 `geckos_now_you_know_bullying` | 普通打出可移动己方随从；非计分胜者在基地计分后可回收该基地己方随从 | 普通与 special 分离；special 读取锁定计分排名；领域用例覆盖胜者 / 并列及结果快照；页面 `e2e-1795230315578-ohe218` | 代表性响应窗口与胜负权限已验证；其他并存响应组合未覆盖 |
| 大师的教学 `geckos_masters_teachings` | 给己方随从两枚 +1；首张行动获额外行动，否则可临时 +2 | `mastersPromptProgram` 的标记和续接；领域测试覆盖非首张、首张且无己方随从；页面 `e2e-1795225576711-6raf25` | 主要分支有本地状态与代表页面证据；完整在线 AI / 响应组合未验证 |
| K.C. Smith `geckos_kc_smith` | 融合牌随从面获额外行动；行动面获额外随从 | 静态融合定义两面 `abilityTags`；`geckosKcSmith` 以实际场上随从判断面 | 未发现可独立成功的两面最终状态断言或页面链；原合并领域用例先在壁虎力量 prompt 辅助函数失败，K.C. Smith 断言未执行；属验证缺口，不能据此判实现正确或错误 |
| 下水道隐蔽处 `base_sewer_hideout` | 任意基地打出的本回合第二张行动后，可给本基地随从 +1 | `onActionPlayedScope: allBases` + `actionPlayOrdinal === 2`；领域测试覆盖第一 / 第二 / 第三张，页面 `e2e-1795228367924-ocwk3z` | 本地与代表页面链通过；联机隐私和所有 action-play 组合未验证 |
| 科技球 `base_technoball` | 每回合第一次在该基地打出随从后，可额外打行动 | `technoball` 由 `onMinionPlayed` 及每基地本回合计数判断；合并领域测试有断言，但该测试先在壁虎力量步骤失败，科技球断言未执行 | 目前只有静态消费链；没有已执行的领域最终状态断言或真实页面，多玩家 / 同批次边界未验证 |

### 当前复跑与缺口分类

- `node scripts/infra/vitest-cli-safe.mjs run src/games/smashup/__tests__/abilities/half-the-battle.test.ts --configLoader native`：52 项中 49 通过、3 失败。两项为产品链红测：千层饼派对顺序不符、梵高未出现存放选择。第三项是合并测试夹具过时：用例仅设置 `actionsPlayed`、未设置新计数 `actionCardsPlayedThisTurn/actionCardPlayCountsThisTurn`，导致壁虎力量 talent 无交互；辅助函数收到 `undefined` 而抛 `reading 'sys'`，该失败不证明运行时主路径错误，也使其后的 K.C. Smith、基地断言没有执行。
- 明确的实现 / 玩家可见问题：莫奈持续能力缺失；梵高持续存放与释放缺失；千层饼派对目标时序错误；爱普莉尔中文卡图规则文字错误；壁虎力量的旧存档兼容失败。
- 明确的审计验证缺口：康定斯基 +2 分支、壁虎飞艇非首张分支、壁虎力量移动 / +2 分支、K.C. Smith 融合两面、科技球多玩家边界；莫奈 / 梵高 / 千层饼派对也没有真实页面闭环。九条既有 Gecko E2E 证明各自代表场景，不等同全派系在线隐私 / AI / 每分支 UI 验证。
- 共享时序审计结论：行动序号改动有领域证据覆盖普通、额外出牌及反制让过后的首张判断；但爆炸新闻重排、非首张大师教学等多步续接使用共享 `createAbilityRuntimeContinuation` / `SYS_SMASHUP_ABILITY_RUNTIME_CONTINUE`。本次没有证据证明这些交互挂在正式 `ResolutionFrame` 上并覆盖恢复 / 清理，因此标为事务生命周期验证缺口；不能由单元最终牌区断言外推成 frame 生命周期通过。
- AI / 隐私 / 兼容审计结论：北斋与爆炸新闻的领域 AI 候选有直接断言，其余能力没有完整在线 AI 与多客户端私有信息验证；壁虎力量旧局计数映射缺失会拒绝天赋，存档兼容有明确缺口；莫奈替代出牌的 AI / action trigger 也因能力入口缺失而未接通。
- 规则主源：[发行商 Adolescent Epic Geckos 逐卡规则页](https://smashup-rulebook.alderac.com/wiki/Adolescent_Epic_Geckos)。派系对象数为 14 个定义（20 张实体卡）与 2 个基地；实现对账为 `src/games/smashup/data/factions/half_the_battle.ts`、`src/games/smashup/abilities/half_the_battle.ts`、`src/games/smashup/domain/`、`src/games/smashup/__tests__/abilities/half-the-battle.test.ts`。
- 当前结论等级：`仍有残余范围`。C11 对象清单与直接消费链已审完，但实现缺陷和必要入口验证缺口仍在；不得称为“派系功能已完成”或“全面通过”。C12–C14 保持未审，不在本轮继续。

## 基本信息

- 对象：忍者神龟、特种部队杰拉尔德、宇宙的巨人希曼、珍珠和幻像
- 日期：2026-09-18
- 主真相源：`src/games/smashup/data/factions/half_the_battle.ts`、`src/games/smashup/abilities/half_the_battle.ts`、`src/games/smashup/__tests__/abilities/half-the-battle.test.ts`、`smashup-half-the-battle-four-factions.e2e.ts`
- 当前状态：四派系继续 `in_progress`。本轮完成对象范围与代表链对账，不把 3 条真实入口外推为整批 direct L3/L4。

## 审计范围

- 忍者神龟：14 张唯一卡 + 2 张基地，含 `geckos_hokusai`、`geckos_kandinsky`、`geckos_monet`、`geckos_van_gogh`、`geckos_june`、`geckos_breaking_news`、`geckos_flip_kick`、`geckos_gecko_blimp`、`geckos_gecko_power`、`geckos_gecko_rap`、`geckos_lasagna_party`、`geckos_now_you_know_bullying`、`geckos_masters_teachings`、`geckos_kc_smith`、`base_sewer_hideout`、`base_technoball`。
- 特种部队杰拉尔德：12 张唯一卡 + 2 张基地，含 `gi_gerald_viscount`、`gi_gerald_go_gerald`、`gi_gerald_now_you_know_home_safety`、`gi_gerald_mowat`、`gi_gerald_obstruction`、`gi_gerald_sawbones`、`gi_gerald_ski_lift`、`gi_gerald_can_do`、`gi_gerald_mabel_lean`、`gi_gerald_shellback`、`gi_gerald_dice_ninja`、`gi_gerald_rosie`、`base_gi_geralds_base`、`base_uss_banner`。
- 宇宙的巨人希曼：15 张唯一卡 + 2 张基地，含 `rulers_cosmos_gal_woman`、`rulers_cosmos_guy_man`、`rulers_cosmos_andko`、`rulers_cosmos_man_with_arms`、`rulers_cosmos_frogga`、`rulers_cosmos_young_noble`、`rulers_cosmos_armor_of_battle`、`rulers_cosmos_dolts_halfwits_fools_morons`、`rulers_cosmos_fearless_friend`、`rulers_cosmos_magic_weapon`、`rulers_cosmos_myaaah`、`rulers_cosmos_mystic_transference`、`rulers_cosmos_now_you_know_toxic_waste`、`rulers_cosmos_powerful_sword`、`rulers_cosmos_sword_thats_powerful`、`base_power_castle`、`base_slime_pool`。
- 珍珠和幻像：12 张唯一卡 + 2 张基地，含 `pearl_images_pearl`、`pearl_images_crystal`、`pearl_images_ruby`、`pearl_images_topaz`、`pearl_images_alls_right_with_the_world`、`pearl_images_dressing_room`、`pearl_images_jam_all_night_long`、`pearl_images_love_unites_us`、`pearl_images_now_you_know_bike_safety`、`pearl_images_shes_got_the_power`、`pearl_images_truly_outstanding`、`pearl_images_were_up_youre_down`、`base_concert_venue`、`base_recording_studio`。
- 不在本轮范围：POD 变体、远端素材发布、非代表对象的全量浏览器直测、其它半场战争扩展。

## 结论等级

结论等级：`代表性验证，批次仍有残余范围`。

- 领域测试已证明多步选择、随从返回、附着保护、额外行动 / 随从、牌库 / 弃牌堆和力量 / 生命周期局部最终状态。
- 真实入口已证明派系选择页、希瑞的真实天赋链、玩乐一整夜的真实持续战术链；这三条不是 4 派系全部对象的 direct L3/L4。
- 本地源 PNG 缺失、远端资源公开 URL / `HEAD 200` 未闭合，继续作为资源链残余；不把它误说成规则层根因。

## 审计自检表

| 自检项 | 状态 | 证据 |
| --- | --- | --- |
| 对象范围 | `passed` | 4 个正式数组的 53 张唯一卡 + 8 张基地已锁定，具体 ID 见本节。 |
| 真相源状态 | `scoped_debt` | 本地 TS / manifest / intake 合同可用；源 PNG 与远端发布链仍不完整。 |
| 原子语义断言 | `passed_scoped` | `half-the-battle.test.ts` 覆盖代表对象及共享 effect atom；非代表对象保持残余。 |
| 实现消费链 | `passed_scoped` | `half_the_battle.ts`、公共 interaction / ongoing / extra quota 与 base ability 入口均已对账。 |
| 最终权威结果 | `passed_scoped` | 领域测试与 3 条 E2E 回到手牌、牌库底、基地随从、力量、额外额度、triggerQueue / interaction 清理。 |
| 交互真实入口 | `representative_only` | 真实 E2E 只有选择页、希瑞、玩乐一整夜代表链。 |
| 验证证据 | `passed_scoped` | `half-the-battle.test.ts` 通过；E2E 3/3 代表链通过。 |
| 共享影响与代表链依据 | `passed` | `sharedFlowId` 见下表，清楚区分共享链与需要新增 direct L3/L4 的对象。 |
| 缺口分类与范围裁定 | `passed` | 主要是对象级证据和资源发布残余，不将其误归类为已经定位的玩法根因。 |
| 旧 evidence / 旧结论对账回写 | `passed` | 2026-07-28 文档顶部已追加 2026-09-18 当前回写。 |
| 残余范围声明 | `passed` | 明确禁止说四派系完整实装或全面审计已完成。 |

## 共享流程审计与代表链依据

| sharedFlowId | 代表对象 | 一致性核对 | 当前裁定 |
| --- | --- | --- | --- |
| `smashup-half-the-battle-minion-target-choice` | 希瑞、北斋 / 康定斯基等艺术家随从 | 候选生成、来源玩家、目标随从 / 基地、payload、最终手牌 / 牌库底与交互清理已核对。 | 希瑞代表链通过；其它对象仍需 direct L3/L4 或共享判等。 |
| `smashup-half-the-battle-ongoing-base-talent` | 玩乐一整夜、壁虎力量、神秘转移 | 持续行动附着、天赋入口、额外额度、玩家范围、力量限制和回合结束清理已核对。 | 玩乐一整夜代表链通过；不外推整派系。 |
| `smashup-half-the-battle-fusion-card` | 杰拉尔德融合牌、希曼装备牌 | 融合对象、力量 / ability tags、出牌后效果和目标限制由静态数据与 L2 测试核对。 | L2 通过，真实入口仍需扩大。 |

## 原子语义与实现消费

| 派系 | 原子语义 / 实现消费 | 最终权威结果 | 直接证据 | 缺口分类 | 状态 |
| --- | --- | --- | --- | --- | --- |
| 忍者神龟 | 画家随从天赋 / 持续效果、校园暴力计分后 special、额外行动与基地能力。 | 选择随从返回手牌、额外行动额度、基地力量和交互清理在领域测试中有断言；希瑞不属于本派系，不能替代本派系对象。 | `half-the-battle.test.ts` + 派系选择页 E2E；无本派系玩法 direct L3/L4 全量。 | `representative_only` / 资源链残余。 | `in_progress` |
| 特种部队杰拉尔德 | 融合牌出牌、挡路 / 外科医生 / 老水手目标选择、额外效果和基地能力。 | 融合牌拆分与目标选择在领域测试中有最终状态；无整派系浏览器直测。 | `half-the-battle.test.ts`；派系选择页代表入口。 | `representative_only` / 资源链残余。 | `in_progress` |
| 宇宙的巨人希曼 | 希瑞、希曼、奥克、邓肯武士、青蛙人、武器 / 保护 / 转移与基地能力。 | 希瑞天赋真实链将临时战术置于牌库底并清空 interaction；其它对象主要为 L2。 | 3/3 E2E 中希瑞真实天赋链；`half-the-battle.test.ts`。 | `representative_only` / 资源链残余。 | `in_progress` |
| 珍珠和幻像 | 珍珠 / 水晶 / 红宝石 / 黄玉、玩乐一整夜、力量与基地链。 | 玩乐一整夜真实链完成额外低力随从额度与奖励；其余对象缺整批 direct L3/L4。 | 3/3 E2E 中玩乐一整夜真实持续战术链；`half-the-battle.test.ts`。 | `representative_only` / 资源链残余。 | `in_progress` |

## 缺口分类与范围裁定

| 条目 | 分类 | 现实影响 | 最小补救 |
| --- | --- | --- | --- |
| 非代表对象 direct L3/L4 | 审计证据缺口 | 当前只能证明共享链和代表对象，不能证明每张卡从真实牌桌可操作并正确收口。 | 按 53 张卡 + 8 张基地对象表补真实入口，或为同一 sharedFlow 建立逐项判等证据。 |
| 本地源 PNG 缺失 | 真相源 / 资源缺口 | 不能完成原始图件到压缩产物的完整回查。 | 恢复正式源图后重跑资源合同与 manifest 校验。 |
| 远端资源公开回查 | 发布链阻塞 | 不能声称服务器资源已发布。 | 具备凭据后上传并验证代表 URL `HEAD 200`。 |

## 验证证据

- `src/games/smashup/__tests__/abilities/half-the-battle.test.ts`：定向领域行为测试通过，覆盖多个新增对象的最终状态、负向和清理。
- `node scripts/infra/run-e2e-single.mjs ci e2e/smashup/smashup-half-the-battle-four-factions.e2e.ts`：3/3 代表性真实入口通过，包含四派系选择页、希瑞真实天赋、玩乐一整夜真实持续战术。
- 证据限制：3 条通过只覆盖上述代表链，不覆盖 4 派系全部对象，不覆盖远端资源发布。

## 修订或失效记录

- 旧文档已经在 2026-08-19 将“四派系完成”降级为代表性验证；本轮继续沿用该降级，不重新摘牌。

## 残余范围声明

本文件完成半场战争四派系当前对象范围、共享流程和代表链对账；四派系仍保留 `in_progress`，直到非代表对象 direct L3/L4 与资源链残余分别关闭。

## 2026-10-23 续审：61 个对象的真实入口矩阵

- 复核正式数组得到 53 个唯一卡牌定义（壁虎 14、杰拉尔德 12、宇宙希曼 15、珍珠与幻像 12）和 8 个基地。下面的 L2 列仅记录领域测试源码能定位到该 ID；仍须结合既有领域断言阅读，字符串出现本身不算行为证明。
- 当前 E2E 文件有 3 个测试：四派系选择页、希瑞真实天赋链、玩乐一整夜真实持续行动链。规则级真实入口只直测 `rulers_cosmos_gal_woman` 和 `pearl_images_jam_all_night_long`；派系选择 / 预览、把卡放进夹具或作为另一张卡的目标均不计作该对象自身规则链。
- 两条真实入口的历史验证结果为 3/3（见上文）；本轮未重跑。其它 51 张卡和 8 个基地没有对象自身规则链的 E2E，因此本批次仍是代表性验证。

| 对象 | L2 源码定位 | 对象自身规则真实入口 |
| --- | --- | --- |
| `geckos_hokusai` | 有：领域测试源码引用 | 无：只在其它卡的目标 / 场景中出现，不计自身能力覆盖 |
| `geckos_kandinsky` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `geckos_monet` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `geckos_van_gogh` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `geckos_june` | 有：领域测试源码引用 | 无：作为额外仆从出现，不计自身能力覆盖 |
| `geckos_breaking_news` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `geckos_flip_kick` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `geckos_gecko_blimp` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `geckos_gecko_power` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `geckos_gecko_rap` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `geckos_lasagna_party` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `geckos_now_you_know_bullying` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `geckos_masters_teachings` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `geckos_kc_smith` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `gi_gerald_viscount` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `gi_gerald_go_gerald` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `gi_gerald_now_you_know_home_safety` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `gi_gerald_mowat` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `gi_gerald_obstruction` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `gi_gerald_sawbones` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `gi_gerald_ski_lift` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `gi_gerald_can_do` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `gi_gerald_mabel_lean` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `gi_gerald_shellback` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `gi_gerald_dice_ninja` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `gi_gerald_rosie` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `rulers_cosmos_gal_woman` | 有：领域测试源码引用 | 有：希瑞真实天赋、临时附着及回合结束置底；历史 E2E 3/3 |
| `rulers_cosmos_guy_man` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `rulers_cosmos_andko` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `rulers_cosmos_man_with_arms` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `rulers_cosmos_frogga` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `rulers_cosmos_young_noble` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `rulers_cosmos_armor_of_battle` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `rulers_cosmos_dolts_halfwits_fools_morons` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `rulers_cosmos_fearless_friend` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `rulers_cosmos_magic_weapon` | 有：领域测试源码引用 | 无：作为希瑞临时附着牌出现，不计自身持续效果覆盖 |
| `rulers_cosmos_myaaah` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `rulers_cosmos_mystic_transference` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `rulers_cosmos_now_you_know_toxic_waste` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `rulers_cosmos_powerful_sword` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `rulers_cosmos_sword_thats_powerful` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `pearl_images_pearl` | 有：领域测试源码引用 | 无：作为玩乐一整夜的来源随从出现，不计珍珠自身天赋覆盖 |
| `pearl_images_crystal` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `pearl_images_ruby` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `pearl_images_topaz` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `pearl_images_alls_right_with_the_world` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `pearl_images_dressing_room` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `pearl_images_jam_all_night_long` | 有：领域测试源码引用 | 有：选择玩家、额外仆从和奖励结算；历史 E2E 3/3 |
| `pearl_images_love_unites_us` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `pearl_images_now_you_know_bike_safety` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `pearl_images_shes_got_the_power` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `pearl_images_truly_outstanding` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `pearl_images_were_up_youre_down` | 有：领域测试源码引用 | 无：待补自身规则链 |
| `base_sewer_hideout` | 有：领域测试源码引用 | 无：待补基地自身触发链 |
| `base_technoball` | 有：领域测试源码引用 | 无：待补基地自身触发链 |
| `base_gi_geralds_base` | 有：领域测试源码引用 | 无：待补基地自身触发链 |
| `base_uss_banner` | 有：领域测试源码引用 | 无：待补基地自身触发链 |
| `base_power_castle` | 有：领域测试源码引用 | 无：仅作为希瑞场景基地出现，不计自身基地效果覆盖 |
| `base_slime_pool` | 有：领域测试源码引用 | 无：仅作为希瑞场景基地出现，不计自身基地效果覆盖 |
| `base_concert_venue` | 有：领域测试源码引用 | 无：仅作为玩乐一整夜场景基地出现，不计自身基地效果覆盖 |
| `base_recording_studio` | 有：领域测试源码引用 | 无：待补基地自身触发链 |

### 当前阻塞与补救

| 条目 | 分类 | 现实影响 | 最小补救 |
| --- | --- | --- | --- |
| 51 张卡与 8 个基地无对象自身 E2E | 当前范围验证缺口 | 当前只能说 2 条规则链有历史真实入口证据，不能说 4 派系对象级 L3/L4 已收口。 | 按上表补对象自身入口，或为确属同一 sharedFlow 的对象逐项完成判等后回写。 |
| 源 PNG / 远端 manifest 回查 | 资源链残余 | 不能声称图件源头或服务器发布链已闭合；这不构成当前规则实现缺陷。 | 恢复正式源图后补资源合同；如需远端发布则另行走发布流程并回查。 |

### 2026-11-22 补充勘误

表中 `smashup-half-the-battle-ongoing-base-talent` 的抽样覆盖描述不代表已核实 `rulers_cosmos_mystic_transference` 的完整 Ongoing 规则链；第 176 行已保留该对象自身链路待补的结论。复核确认此前遗漏了“其他玩家回合开始时复制场上战术天赋”的触发，现已修复并按卡面原文、根因、实现入口和回归证据记录在 [`smashup-rulers-cosmos-mystic-transference-supplemental-fix-2026-11-22.md`](smashup-rulers-cosmos-mystic-transference-supplemental-fix-2026-11-22.md)。这条 in-progress 派系修复不计入未标记派系的 152 项补审进度。
