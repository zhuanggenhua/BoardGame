# Smash Up 已完成审计派系补审覆盖台账

日期：2026-11-22

最后更新：2026-12-28

## 当前范围

- 本轮目标来自用户明确口径：未标记为实施中的派系是此前已完成全面审计的对象，均需补充审计；发现确证问题照常修复。
- 清单来源：SMASHUP_FACTION_IDS 与 SMASHUP_FACTION_IMPLEMENTATION_STATUS；按 166 个显式派系 ID 减去状态表中 14 个显式 in_progress 项，得到 152 个目标派系。
- 对象来源：当前 getAllCardDefs() 与 getAllBaseDefs()；本表逐条列出目标派系的卡牌定义和基地定义。
- 当前源码清点：152 个目标派系、1992 个卡牌定义（3076 张牌的拷贝总数）、173 个基地定义。
- 本表是覆盖与进度矩阵，不代替对象级证据；标记补审完成的对象均记录原文、实现消费和最终结果，其余对象仍待补证。
- 当前状态：进行中。468/2165 个对象已补审，17 个补审中、1680 个待补审。
- 圣诞夜惊魂续审见 [额外行动与附着](2026-12-27-faction-audit.md#圣诞夜惊魂的额外行动与附着)。杰克、博士与乌基布基补齐领域证据。莎莉、冬季惊喜、锁震桶及查看对手手牌的网页操作尚未复核。
- 12 月 27 日续审四项的卡文取自 public/locales/en/game-smashup.json。测试路径以 src/games/smashup/__tests__/ 为根。新补审完成一项，三项保留分歧或玩家入口复验。
- [2026-12-27 补审与失败明细](2026-12-27-faction-audit.md)。原表 2165 个 ID 全部对上。圣诞夜惊魂原文来自同目录 smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md。N、D、J 分别指 src/games/smashup/__tests__/abilities/ 下的 nightmare-before-christmas-supplemental-object-coverage.test.ts、disney-factions-abilities.test.ts、nightmare-before-christmas-jack-o-lantern.test.ts，数字为测试起始行。此次四项补审完成仅覆盖无新选择的领域效果，未代替网页或发布验收。
- 本轮扫描：能力标签覆盖与持续效果覆盖均通过。持续效果扫描曾报告 3 张实施中宇宙统治者的附着天赋卡；核对确认三者都有已注册的 talent 执行器，只是静态数据未列 talent 标签。扫描器现按真实目标类型和注册入口识别，复跑通过；这属于扫描器误报修正，不计入 152 个目标派系的对象完成数。
- 本轮新增补审：Avengers 18 个对象全部记录原文、实现和直接行为结果；23 个定向单测通过，Repulsor Boots 真实浏览器计分前响应通过。确认并修复 Hawkeye's Arrows 的牌库耗尽裁定、Repulsor Boots 任意基地移动和手牌特技入口、Widow's Bite 对 Black Widow 的无控制者限制强化。Backtimers 新增 14 个对象，记录官方卡文、实现消费和结果；核实并修复批量停滞标记触发次数、额外牌跳过后的储存牌清理、Future Almanac 强制抽牌、牌库公开展示/重排以及 Lightning Strike 停滞操作入口。对应能力和基地定向回归 116 项通过，TypeScript 检查通过。 Action Heroes POD 新增 17 个对象，逐卡记录原文并与基础版静态玩法合同比对；增加全量能力/交互别名、触发器注册与 POD 孤狼运行时检查；13 项 POD 接入回归通过。S.H.I.E.L.D. 与 S.H.I.E.L.D. POD 新增 24 个对象，逐卡记录原文并验证共享能力、力量修正及 POD 别名；修复 Rescue Mission 把角色放到牌库顶的实现和旧测试错误预期，现按控制者筛选、按各自所有者洗回牌库再抽牌；漫威能力与 POD 资源回归 27 项通过，TypeScript 检查通过。Spider-Verse 与 POD 新增 24 个对象，逐卡写入原文、实现消费和结果；修复牌库搜索洗回范围、好邻居英雄目标选择与所有者归属、责任越大及迈尔斯/蜘蛛感应的计分窗口资格和手牌 Special 入口；Spider-Verse 定向回归及漫威 POD 资源合同覆盖基础版和 POD。
- 本轮补审新增狮子王与花木兰共 34 个对象，逐项记录卡面原文、实现和直接行为结果。狮子王 17 项专项测试通过，另有 4 个真实页面 E2E；纠正旧审计把木法沙触发和荣耀石效果混为一谈的结论。花木兰 17 项对象由 15 个专项行为测试覆盖，雪崩另经真实页面从手牌出牌、选弃牌到各自拥有者牌库的最终状态验证。修复雪崩错误进入弃牌堆及其中英文卡面文案、木须的可选目标、Be a Man 的至多两个目标、李翔天赋入口、金宝持续保护与抽牌范围、训练营和紫禁城基地能力，以及单于无己方角色时的零力量误选。
- 本批卡图来源：卡牌图集 `public/assets/i18n/zh-CN/smashup/cards/compressed/disney_four_factions.webp`（SHA256 `141E1BB8E5DE2305DA57ED51099CC7F0C97493974BA3242857E2373D1AC9E84D`；狮子王 slot 30–44、花木兰 slot 45–59）；基地图集 `public/assets/i18n/zh-CN/smashup/base/compressed/disney_four_faction_bases.webp`（SHA256 `C3A28ECF191DCC601F3FDF1D71963F40D5B863FC54C10D0BEDBEB756FBAE0214`；狮子王 slot 6–7、花木兰 slot 4–5）。
- 本批外星人补审 12 张卡牌和 2 个基地，14 行均写入卡图原文、实现消费和直接结果。定向单测 56 项通过（常规配置 39 项、审计专用配置 17 项），Collector 与 Invasion 两条真实页面交互通过。修复 Collector 误排除 Collector 目标、Terraforming 替换基地时丢弃持续行动 / 泰坦、母星未执行每回合一次的勘误、母舰把被控制的对手随从回到冠军手牌；同步对齐 Probe、Jammed Signal、Terraforming、母星和母舰的中英文现行规则文案。E2E 初始化辅助函数现能识别末个派系确认后直接进入对局的页面终态。
- 本批卡图来源：卡牌图集 `public/assets/i18n/zh-CN/smashup/cards/compressed/cards1.webp`（SHA256 `a07220cb8d13a0ee4469a9996ea4a08b72ce5cff6a16e0e339c3f231f9901766`；外星人 slot 24–35）；基地图集 `public/assets/i18n/zh-CN/smashup/base/compressed/base1.webp`（SHA256 `df5073cdb7969644092ed41e8a6edd2ea5ec44e5ab44fcf4f3db6e84cbb618ee`；家园 slot 1、母舰 slot 5）。现行规则按 [AEG 外星人勘误与裁定](https://smashup-rulebook.alderac.com/wiki/Aliens) 及 [AEG Return 术语](https://smashup-rulebook.alderac.com/wiki/Terms_and_Phrases) 对照。

历史复用行仅覆盖领域结论。规则列与历史提交中的英文规则对照，测试路径相对于 src/games/smashup/__tests__/，报告路径相对于 evidence/smashup/。行尾为原矩阵行的 SHA-256 前 16 位。按 [历史核对说明](2026-12-27-faction-audit.md#历史证据归并) 区分网页操作和领域结果。

## 对象级覆盖矩阵

- Aladdin 本轮补审完成 14 张卡牌与 2 个基地，逐项写入英文效果原文、实现入口和直接行为证据；修复 Wish 将“任意两张非 Wish 牌”错误限制为一张随从加一张行动的问题，并同步修正提示文案。
- Beauty and the Beast 本轮补审完成 13 张卡牌与 2 个基地，逐项回写英文效果原文、实现消费和行为证据；修复 Belle 固定摸三张、Belle/Beast 错误限定同控制者且不识别 Grimms’ Blessing 名称、Enchanted Castle 强制触发被标成可跳过、Enchanted Objects 已用后仍开空触发，以及 Gaston 仅允许持有者用天赋且跳过会锁掉本回合再次尝试。
- Wreck-It Ralph 本轮 15 个对象逐项补审并记录效果原文、实现消费和直接行为证据；修复 Escape Pod 漏掉基地修正牌、Sugar Rush 漏掉向外移动、Sergeant Calhoun 控制者判定、Research Lab Beacon 阈值触发、The Dump 清场拦截与玩家顺序、King Candy 留在原基地的分支，以及 Ralph 指定额外行动额度被无关行动消耗。对同一 “On your turn” 入口顺查后，修正 Agrabah Bazaar、Gaston’s Tavern、The Power Strip 每回合可重复使用的问题。
- Big Hero 6 本轮 17 个对象逐项补记卡面原文、实现消费与直接行为结果。修复神行御姐同行角色移动遗漏、控制面具排除目标和双向选基地/选机器群、控制机器群缺少模式选择与重复转移、小宏无法选择转移数量、芥末无疆缺少固定 +1 分支及标记数动态加成、妖怪只能把标记集中给己方接收者、SFIT 对非加标记事件误触发且错误由行动者抽牌。其余微型机器群、大白、弗雷德、哈妮柠檬、微型机器制造者、新来的学生、团队的努力、升级、版本 2.0、克雷科技均以对象级测试直接验证对应效果。9 个补充测试和 4 个原代表测试通过；类型检查通过。
- Frozen 本轮 17 个对象补记卡面原文、实现消费与逐对象结果。修复 Kristoff 错误的加力条件/天赋、Elsa 英中卡文和 Frozen Port 虚构天赋；补上 Olaf 与 Let It Go 多张牌重排时继承多选参数导致顺序选项无效的问题。Frozen 语义审计 10 项通过，类型检查通过。

## Wish finding 同类扩审记录

- **漏审归因**：旧审计记录 `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-audit-2026-07-25.md:28` 只证明 Wish 交互出现、选择抽牌后关闭，没有执行额外打牌分支。旧对象审计因此没有断言“两张可同为随从、可同为行动、或混搭”，也没有断言两张总额度和 Wish 自身排除；测试断言过窄，旧实现把这条通用效果拆成一张随从额度加一张行动额度，且未排除第二张 Wish。
- **搜索范围**：扫描 `public/locales/en/game-smashup.json` 的卡牌 `effectText` / `abilityText` 中额外打牌数量与类别措辞；横向检索 `src/games/smashup/abilities/**/*.ts` 中额外随从/行动额度的成对调用、任意数量/多张额外牌入口及指定牌 UID 限制。
- **命中与判定**：唯一写成“Play two extra non-Wish cards”的对象是 Wish。固定类型候选包括“Play two extra actions”（Cthulhu、Miskatonic、Wizards、Disco Dancers、World Champs、Mythic Greeks、Kaiju、Action Heroes、Goblins 的对应卡牌/变体），其规则明确要求额外行动；已核代表实现按两份行动额度发放，例如 `cthulhu.ts:498-501`、`wizards.ts:223-228`、`kaiju.ts:176-183`、`mythic_greeks.ts:631-634`、`zhongguo.ts:5092-5097`。固定“一个额外随从和一个额外行动”候选是 Ghostly Arrival、Professor 和 Yokai Attack 的基础版/变体，实现分别发放一份随从与行动额度（例：`all_stars.ts:625-630`、`miskatonic.ts:1323-1325`、`samurai.ts:458-459`），与任意类别共用总数不同。
- **多张但按牌限定的命中**：Cash Out 的“至多三张宝藏牌”按所选卡 UID 逐张发放即时额度，`munchkin.ts:2414-2438,4013-4051`；Cleave 的“任意数量宝藏牌”来自击败怪物后实际获得的 UID，并在 `domain/index.ts:4119-4136` 逐 UID 发放即时、指定卡额度。单张从候选区打出的 extra-card 效果也保留所选卡 UID。它们都有明确牌集合或单卡绑定，不消费 Wish 这种自由选牌共用总额度。
- **结果与残余范围**：以上命中未发现同根因缺陷；Wish 改用两张共用、排除 Wish 的 flexible quota，并以两行动、两随从、混搭、第二张 Wish、第三张牌的状态断言回归。该同类扩审只覆盖这次额度语义的直接候选，不替代其余对象的逐项补审。

## Beauty and the Beast findings 同类扩审记录

- **Belle 抽牌数量语义**：旧实现把卡面“`you may draw up to three cards`”当成固定摸三张。检索英文效果原文中 `Draw up to` / `draw up to`，命中 5 个定义：Belle、Innsmouth Recruitment 与 POD、Miskatonic Things Best Not Known POD、Miskatonic Mandatory Reading POD。抽取数量的实现分别走贝儿选择数量、Recruitment 多数量按钮、Miskatonic 通用 Madness 数量交互；既有 Innsmouth `innsmouth.test.ts:651-777` 和 Miskatonic `meFirst.test.ts:498-1019` / `miskatonic.test.ts:456-556` 直接验证上限内多种数量及跳过。除 Belle 外未发现把最大值强制结算的同类缺口。
- **每回合参与者与持续行动卡持有者**：按英文原文检索 `each player's turn`、逐项核对静态卡牌的 activatable metadata、`USE_TALENT` 校验、UI 可用 UID 过滤和真实命令路径。命中 Mushroom Kingdom、R’lyeh、The Hill 及已映射 POD 版本；它们都是 `onTurnStart` 自动基地触发，不走 ongoing talent 的持有者校验。Gaston 是唯一命中“该回合玩家可以付弃牌费用销毁其他玩家持有的持续行动”的卡：旧命令强制 ongoing owner 匹配且任何 `talentUsed` 都封锁本回合后续尝试；新增 activatable `userScope: currentPlayer`、`useLimit: repeatable`，并让命令与 UI 共用判定。新的端到端命令测试验证非持有者可用、跳过后可重试、弃两张后行动回到原所有者弃牌堆。
- **手牌弃牌触发的强制/可选窗口**：逐项对照本派系手牌弃牌卡面与 `onCardsDiscarded` 注册。Enchanted Castle 的 `After the first time ... place ...` 没有 `may`，是唯一对应的强制选择型基地触发；Petals of the Rose 与 Enchanted Objects/弃牌特技均明确为 `may`。将城堡触发改为 mandatory 后，同步调整 5 个原有迪士尼弃牌链测试，先结算城堡目标再进入可选弃牌特技选择；未发现第二个错标为可选/强制的同类注册。
- **结果与残余范围**：Belle/Beast 同基地名称语义还覆盖对手控制者和有效 Grimms’ Blessing 名称；祝福若只提供“Belle”行动名称，不伪造对行动卡无效的力量指示物事件。迪士尼两份定向测试文件共 56 项通过，`npm run typecheck` 通过。以上是已搜查并直接命中的同类范围，不能据此声称全游戏补审完成。

| 对象类型 | 派系 ID | 对象 ID | 中文名 | 英文名 | 类型 | 数量 | 补审状态 | 原始效果原文/来源定位 | 实现消费点 | 最终权威结果/验证 | finding/修复结果 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 卡牌 | action_heroes | action_heroes_commandbro | Commandbro | Commandbro | minion | 1 | 补审完成 | 原文：`Ongoing: At the end of your turn, if this is your only minion here, draw a card`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11370-11372` | `src/games/smashup/abilities/excellent_movies_teens.ts:566-568,5350-5353`：只在控制者回合结束且此牌为该基地唯一己方随从时抽 1 张 | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:477`；真实牌桌 E2E `e2e/smashup/smashup-action-heroes-supplemental.e2e.ts:82`；截图 `test-results/evidence-screenshots/smashup/smashup-action-heroes-supplemental.e2e/指挥兄弟在回合结束且是基地唯一己方随从时真实抽一张牌/_runs/e2e-1795443025093-bo3uvi/指挥兄弟-回合结束后抽到牌库顶牌.jpg` | 未发现实现缺口；实际结束回合后牌库顶牌进入手牌。 |
| 卡牌 | action_heroes | action_heroes_gracie_brones | Gracie Brones | Gracie Brones | minion | 1 | 补审完成 | 原文：`Ongoing: At the start of your turn, if this is your only minion here, you may place a +1 power counter on this minion and give it an additional +1 power until the end of the turn for each +1 power counter on it.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11374-11376` | `src/games/smashup/abilities/excellent_movies_teens.ts:572-603,5354-5359`：满足唯一己方随从条件时由控制者选择响应；接受后放置指示物并按新总数增加本回合临时力量 | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:801,824`；真实牌桌 E2E `e2e/smashup/smashup-action-heroes-supplemental.e2e.ts:123`；截图 `test-results/evidence-screenshots/smashup/smashup-action-heroes-supplemental.e2e/格蕾西在真实新回合响应中可选择放置力量指示物并获得临时力量/_runs/e2e-1795443025093-bo3uvi/格蕾西-接受后获得计数和当回合力量.jpg` | Finding：官方原文写明 `may`，旧触发为强制结算。改为可选响应，并在不满足唯一己方随从条件时不入队；浏览器中接受后指示物和临时力量均为 1。 |
| 卡牌 | action_heroes | action_heroes_kickboxbro | Kickboxbro | Kickboxbro | minion | 1 | 补审完成 | 原文：`Ongoing: At the end of your turn, you may store a card from your hand under this card. Talent: Play an action stored under this card as an extra action. Special: Before this base scores, if this is your only minion here, you may use this minion's talent.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11378-11380` | `src/games/smashup/abilities/excellent_movies_teens.ts:508-564,890-956,5342-5346,5374-5379`：回合结束存牌、天赋用额外行动打出、符合条件的计分前特殊时机 | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:504,547`；真实牌桌 E2E `e2e/smashup/smashup-feedback-closeout-20260918.e2e.ts:1228`；截图 `test-results/evidence-screenshots/smashup/smashup-feedback-closeout-20260918.e2e/踢拳兄弟天赋后能真实打出牌下行动，并从暂存区进入弃牌堆/_runs/e2e-1795443421182-vdo748/踢拳兄弟-行动结算后从牌下移入弃牌堆.jpg` | 未发现实现缺口；实际天赋选择牌下行动、完成其效果，储存区清空且牌进入弃牌堆。 |
| 卡牌 | action_heroes | action_heroes_robobro | Robobro | Robobro | minion | 1 | 补审完成 | 原文：`Ongoing: After another player plays or moves a minion to here, you may place a +1 power counter on this minion.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11382-11384` | `src/games/smashup/abilities/excellent_movies_teens.ts:605-627,5360-5373`：只对其他玩家将随从打出或移动到此基地的事件入队，并将指示物效果设为可选 | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:889,918`；真实牌桌 E2E `e2e/smashup/smashup-action-heroes-supplemental.e2e.ts:163`；截图 `test-results/evidence-screenshots/smashup/smashup-action-heroes-supplemental.e2e/机器兄弟只对对手打出-移动到此处的随从开放可选力量指示物响应/_runs/e2e-1795443025093-bo3uvi/机器兄弟-跳过后保留原计数.jpg` | Finding：原文写明 `may`，旧触发为强制且己方事件也会排入无效响应。改为可选，并按对手、当前基地和打出/移动事件预筛；浏览器分别接受及跳过，跳过后计数不变。 |
| 卡牌 | action_heroes | action_heroes_rumbro | Rumbro | Rumbro | minion | 1 | 补审完成 | 原文：`Ongoing: During your turn, if this is your only minion here, the breakpoint of this base is reduced by 4.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11386-11388` | `src/games/smashup/abilities/excellent_movies_teens.ts:655-680,5380-5385`：只在当前玩家回合且其在该基地恰有一个己方随从时将临界点减 4 | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:222`；真实牌桌 E2E `e2e/smashup/smashup-action-heroes-supplemental.e2e.ts:221`；截图 `test-results/evidence-screenshots/smashup/smashup-action-heroes-supplemental.e2e/隆布罗只在控制者回合且为唯一己方随从时降低基地临界点/_runs/e2e-1795443025093-bo3uvi/隆布罗-增加第二个己方随从后恢复基地临界点.jpg` | 未发现实现缺口；临界点从 12 降至 8，增加第二个己方随从后恢复至 12。 |
| 卡牌 | action_heroes | action_heroes_warbro | Warbro | Warbro | minion | 1 | 补审完成 | 原文：`Talent: Reduce the breakpoint of a different base where you have exactly one minion by 3 until the end of the turn.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11390-11392` | `src/games/smashup/abilities/excellent_movies_teens.ts:487-506,884-888,5348`：排除当前基地，只列出恰有一个己方随从的其他基地，并减临界点 3 | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:415,439`；真实牌桌 E2E `e2e/smashup/smashup-action-heroes-supplemental.e2e.ts:253`；截图 `test-results/evidence-screenshots/smashup/smashup-action-heroes-supplemental.e2e/战争兄弟天赋从真实基地选择降低另一座恰有一个己方随从的临界点/_runs/e2e-1795443025093-bo3uvi/战争兄弟-选择基地临界点降低三.jpg` | 未发现实现缺口；两个候选边界已由单测覆盖，浏览器选择另一基地后临界点从 16 降至 13。 |
| 卡牌 | action_heroes | action_heroes_all_out_of_bubblegum | All Out of Bubblegum | All Out of Bubblegum | action | 2 | 补审完成 | 原文：`Give one of your minions +2 power until the end of the turn. If it is your only minion at that base, you may play an extra action.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11394-11396` | `src/games/smashup/abilities/excellent_movies_teens.ts:332-344,5336`：目标己方随从本回合 +2；其为基地唯一己方随从时增加额外行动额度 | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:251`；95 项动作英雄/相关能力测试通过 | 未发现缺口；力量增加和额外行动条件分别按目标随从及同基地己方随从数计算。 |
| 卡牌 | action_heroes | action_heroes_collateral_damage | Collateral Damage | Collateral Damage | action | 1 | 补审完成 | 原文：`Reduce the breakpoint of a base by 5 until the end of the turn.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11398-11400` | `src/games/smashup/abilities/excellent_movies_teens.ts:346-350,5337`：对所选基地记录本回合 -5 临界点修正 | `e2e/smashup/smashup-feedback-closeout-20260918.e2e.ts:1228`：Kickboxbro 真实牌桌打出牌下行动后断言首基地临界点从 12 降至 7；截图 `test-results/evidence-screenshots/smashup/smashup-feedback-closeout-20260918.e2e/踢拳兄弟天赋后能真实打出牌下行动，并从暂存区进入弃牌堆/_runs/e2e-1795443421182-vdo748/踢拳兄弟-行动结算后从牌下移入弃牌堆.jpg` | 未发现缺口；目标选择、-5 修正和回合时限与卡面一致。 |
| 卡牌 | action_heroes | action_heroes_final_stand | Final Stand | Final Stand | action | 1 | 补审完成 | 原文：`Special: Play before a base scores where you have exactly one minion. Destroy a minion of printed power 3 or less there controlled by each other player.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11402-11404` | `src/games/smashup/abilities/excellent_movies_teens.ts:352-363,769-807,5338`：只开放符合计分时机的基地，并按其他玩家分别收集印刷力量 ≤3 的候选 | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:699,738`；直接目标与同一对手多候选选择测试通过 | 未发现缺口；按印刷力量筛选并逐对手结算。 |
| 卡牌 | action_heroes | action_heroes_friends_through_eternity | Friends Through Eternity | Friends Through Eternity | action | 1 | 补审完成 | 原文：`Discard a card to play two extra actions.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11406-11408` | `src/games/smashup/abilities/excellent_movies_teens.ts:365-376,729-731,5339`：选择弃牌后授予两次额外行动 | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:626`；针对性测试通过 | 未发现缺口；弃牌 UID 与两份额外行动额度均有断言。 |
| 卡牌 | action_heroes | action_heroes_get_to_the_choppa | Get to the Choppa! | Get to the Choppa! | action | 1 | 补审完成 | 原文：`Move one of your minions from one base to another. If it is your only minion there, you may play an extra action.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11410-11412` | `src/games/smashup/abilities/excellent_movies_teens.ts:378-398,732-762,5340`：先记录移动前源基地唯一己方随从条件，再移动并授予额外行动 | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:662`；针对性测试通过 | 未发现缺口；条件依移动前的所在基地判断。 |
| 卡牌 | action_heroes | action_heroes_hostage_rescue | Hostage Rescue | Hostage Rescue | action | 2 | 补审完成 | 原文：`Search your deck for a minion and place it on top of your deck.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11414-11416` | `src/games/smashup/abilities/excellent_movies_teens.ts:400-413,763-768,5341`：展示牌库并只提供随从候选，选择后将该 UID 置顶 | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:276`；选中的随从 UID 被置于牌库顶，行动牌排除在候选外 | 未发现缺口；候选种类和置顶结果与原文一致。 |
| 卡牌 | action_heroes | action_heroes_lone_wolf | Lone Wolf | Lone Wolf | action | 2 | 补审完成 | 原文：`Play on a minion. Ongoing: This minion has +2 power. If it is your only minion here, it has +4 power instead.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11418-11420` | `src/games/smashup/data/factions/excellent_movies_teens.ts:101-109` 声明附着目标；`src/games/smashup/abilities/excellent_movies_teens.ts:625-638` 按同基地己方随从数量返回 +2 或 +4 | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:201`；唯一己方随从 +4，出现第二个己方随从后改为 +2 | 未发现缺口；比较的是己方随从数，不受对手随从影响。 |
| 卡牌 | action_heroes | action_heroes_pushing_the_limit | Pushing the Limit | Pushing the Limit | action | 1 | 补审完成 | 原文：`For each base where you have exactly one minion, either place two +1 power counters on that minion or draw a card.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11422-11424` | `src/games/smashup/abilities/excellent_movies_teens.ts:415-422,808-850,5344`：逐个符合条件的基地让玩家在 2 个力量指示物和抽 1 张间选择 | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:355`；两个基地分别选择了指示物和抽牌，拥挤基地不产生选择 | 未发现缺口；逐基地提供独立选择。 |
| 卡牌 | action_heroes | action_heroes_slo_mo_attack | Slo-Mo Attack | Slo-Mo Attack | action | 1 | 补审完成 | 原文：`Play on a base. Talent: If you have exactly one minion here, reduce this base's breakpoint by 3 until the end of the turn. Ongoing: Your minions here are not affected by other players' actions.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11426-11428` | `src/games/smashup/abilities/excellent_movies_teens.ts:424-430,695-703,852-855,5345,5380-5382`：唯一己方随从时临界点 -3；保护己方随从免受其他玩家行动影响 | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:462` 验证保护边界；真实牌桌 E2E `e2e/smashup/smashup-action-heroes-supplemental.e2e.ts:287` 验证临界点从 12 降至 9 | 未发现缺口；天赋效果和持续保护由独立行为断言覆盖。 |
| 卡牌 | action_heroes | action_heroes_the_right_person | The Right Person | The Right Person | action | 1 | 补审完成 | 原文：`Play an extra minion on a base where you have no minions. Play an extra action.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11430-11432` | `src/games/smashup/abilities/excellent_movies_teens.ts:432-452,858-863,5346`：分别授予一次额外行动及限于无己方随从基地的额外随从额度 | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:319`；选择基地后只授予该基地的随从额度，单一候选仍由玩家确认 | 未发现缺口；两个额外出牌额度分开处理。 |
| 卡牌 | action_heroes | action_heroes_walk_away_slowly | Walk Away... Slowly | Walk Away... Slowly | action | 1 | 补审完成 | 原文：`Special: Play after a base scores. Return one of your minions there to its owner's hand.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11434-11436` | `src/games/smashup/abilities/excellent_movies_teens.ts:454-485,864-881,5347`：只在基地计分后提供该基地己方随从，并返回所选随从拥有者手牌 | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:771`；计分后由玩家选牌并验证归还拥有者手牌 | 未发现缺口；时机、基地范围和归属人均匹配原文。 |
| 基地 | action_heroes | base_building_rooftop | 楼顶 | Building Rooftop | base | 1 | 补审完成 | 原文：`Breakpoint 20 - VPs: 3 1 1 - At the start of your turn, if you have exactly one minion here, you may reduce the breakpoint of this base by that minion's power until the end of the turn. When this base scores, each player with exactly one minion here gains 1 VP.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11702-11704` | `src/games/smashup/domain/baseAbilities.ts:1823-1869,2640-2649`：回合开始可选按己方唯一随从力量降低临界点，计分时逐玩家检查恰好 1 个随从并奖励 1VP | `src/games/smashup/__tests__/bases/excellent-movies-teens-bases.test.ts:209`；验证接受、跳过及两个符合条件玩家各得 1VP | 未发现缺口；临界点降低持续到回合结束，VP 条件独立结算。 |
| 基地 | action_heroes | base_jungle_camp | 丛林营地 | Jungle Camp | base | 1 | 补审完成 | 原文：`Breakpoint 20 - VPs: 3 2 1 - After this base scores, the winner may return one of their minions here to their hand.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11706-11708` | `src/games/smashup/domain/baseAbilities.ts:1871-1900,2651-2674`：计分后只向冠军提供该基地其控制随从，并可选择是否归还 | `src/games/smashup/__tests__/bases/excellent-movies-teens-bases.test.ts:232`；冠军选择归还后随从从基地进入手牌，跳过不改变状态 | 未发现缺口；冠军与计分后时机均匹配官方原文。 |
| 卡牌 | action_heroes_pod | action_heroes_all_out_of_bubblegum_pod | All Out of Bubblegum | All Out of Bubblegum | action | 2 | 补审完成 | 原文：`Give one of your minions +2 power until the end of the turn. If it is your only minion at that base, you may play an extra action.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11394-11396`；POD 英文卡面文本 `public/locales/en/game-smashup.json:11468`；官方卡文对照 [AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes) AEG Action Heroes L139-149。| `src/games/smashup/abilities/excellent_movies_teens.ts:332-344,5336`：目标己方随从本回合 +2；其为基地唯一己方随从时增加额外行动额度；POD 玩法关系由 `src/games/smashup/domain/variantBindings.ts:18-25,52` 设为共享，具体执行沿用对应基础版处理器。| `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:251`；POD 全量字段对照与直接能力/交互别名审计：`src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:72,168`。| 未发现缺口；力量增加和额外行动条件分别按目标随从及同基地己方随从数计算。；POD 核验：逐卡静态玩法合同相同，已注册规则入口按 shared profile 映射；未发现 POD 独有差异。|
| 卡牌 | action_heroes_pod | action_heroes_get_to_the_choppa_pod | Get to the Choppa! | Get to the Choppa! | action | 1 | 补审完成 | 原文：`Move one of your minions from one base to another. If it is your only minion there, you may play an extra action.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11410-11412`；POD 英文卡面文本 `public/locales/en/game-smashup.json:11484`；官方卡文对照 [AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes) AEG Action Heroes L184-194。| `src/games/smashup/abilities/excellent_movies_teens.ts:378-398,732-762,5340`：先记录移动前源基地唯一己方随从条件，再移动并授予额外行动；POD 玩法关系由 `src/games/smashup/domain/variantBindings.ts:18-25,52` 设为共享，具体执行沿用对应基础版处理器。| `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:662`；针对性测试通过；POD 全量字段对照与直接能力/交互别名审计：`src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:72,168`。| 未发现缺口；条件依移动前的所在基地判断。；POD 核验：逐卡静态玩法合同相同，已注册规则入口按 shared profile 映射；未发现 POD 独有差异。|
| 卡牌 | action_heroes_pod | action_heroes_slo_mo_attack_pod | Slo-Mo Attack | Slo-Mo Attack | action | 1 | 补审完成 | 原文：`Play on a base. Talent: If you have exactly one minion here, reduce this base's breakpoint by 3 until the end of the turn. Ongoing: Your minions here are not affected by other players' actions.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11426-11428`；POD 英文卡面文本 `public/locales/en/game-smashup.json:11500`；官方卡文对照 [AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes) AEG Action Heroes L230-240。| `src/games/smashup/abilities/excellent_movies_teens.ts:424-430,695-703,852-855,5345,5380-5382`：唯一己方随从时临界点 -3；保护己方随从免受其他玩家行动影响；POD 玩法关系由 `src/games/smashup/domain/variantBindings.ts:18-25,52` 设为共享，具体执行沿用对应基础版处理器。| `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:462` 验证保护边界；真实牌桌 E2E `e2e/smashup/smashup-action-heroes-supplemental.e2e.ts:287` 验证临界点从 12 降至 9；POD 全量字段对照与直接能力/交互别名审计：`src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:72,168`; POD 慢动作攻击保护：src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:300`。| 未发现缺口；天赋效果和持续保护由独立行为断言覆盖。；POD 核验：逐卡静态玩法合同相同，已注册规则入口按 shared profile 映射；未发现 POD 独有差异。|
| 卡牌 | action_heroes_pod | action_heroes_final_stand_pod | Final Stand | Final Stand | action | 1 | 补审完成 | 原文：`Special: Play before a base scores where you have exactly one minion. Destroy a minion of printed power 3 or less there controlled by each other player.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11402-11404`；POD 英文卡面文本 `public/locales/en/game-smashup.json:11476`；官方卡文对照 [AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes) AEG Action Heroes L161-171。| `src/games/smashup/abilities/excellent_movies_teens.ts:352-363,769-807,5338`：只开放符合计分时机的基地，并按其他玩家分别收集印刷力量 ≤3 的候选；POD 玩法关系由 `src/games/smashup/domain/variantBindings.ts:18-25,52` 设为共享，具体执行沿用对应基础版处理器。| `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:699,738`；直接目标与同一对手多候选选择测试通过；POD 全量字段对照与直接能力/交互别名审计：`src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:72,168`。| 未发现缺口；按印刷力量筛选并逐对手结算。；POD 核验：逐卡静态玩法合同相同，已注册规则入口按 shared profile 映射；未发现 POD 独有差异。|
| 卡牌 | action_heroes_pod | action_heroes_hostage_rescue_pod | Hostage Rescue | Hostage Rescue | action | 2 | 补审完成 | 原文：`Search your deck for a minion and place it on top of your deck.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11414-11416`；POD 英文卡面文本 `public/locales/en/game-smashup.json:11488`；官方卡文对照 [AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes) AEG Action Heroes L196-206。| `src/games/smashup/abilities/excellent_movies_teens.ts:400-413,763-768,5341`：展示牌库并只提供随从候选，选择后将该 UID 置顶；POD 玩法关系由 `src/games/smashup/domain/variantBindings.ts:18-25,52` 设为共享，具体执行沿用对应基础版处理器。| `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:276`；选中的随从 UID 被置于牌库顶，行动牌排除在候选外；POD 全量字段对照与直接能力/交互别名审计：`src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:72,168`。| 未发现缺口；候选种类和置顶结果与原文一致。；POD 核验：逐卡静态玩法合同相同，已注册规则入口按 shared profile 映射；未发现 POD 独有差异。|
| 卡牌 | action_heroes_pod | action_heroes_walk_away_slowly_pod | Walk Away... Slowly | Walk Away... Slowly | action | 1 | 补审完成 | 原文：`Special: Play after a base scores. Return one of your minions there to its owner's hand.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11434-11436`；POD 英文卡面文本 `public/locales/en/game-smashup.json:11508`；官方卡文对照 [AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes) AEG Action Heroes L253-263。| `src/games/smashup/abilities/excellent_movies_teens.ts:454-485,864-881,5347`：只在基地计分后提供该基地己方随从，并返回所选随从拥有者手牌；POD 玩法关系由 `src/games/smashup/domain/variantBindings.ts:18-25,52` 设为共享，具体执行沿用对应基础版处理器。| `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:771`；计分后由玩家选牌并验证归还拥有者手牌；POD 全量字段对照与直接能力/交互别名审计：`src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:72,168`。| 未发现缺口；时机、基地范围和归属人均匹配原文。；POD 核验：逐卡静态玩法合同相同，已注册规则入口按 shared profile 映射；未发现 POD 独有差异。|
| 卡牌 | action_heroes_pod | action_heroes_lone_wolf_pod | Lone Wolf | Lone Wolf | action | 2 | 补审完成 | 原文：`Play on a minion. Ongoing: This minion has +2 power. If it is your only minion here, it has +4 power instead.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11418-11420`；POD 英文卡面文本 `public/locales/en/game-smashup.json:11492`；官方卡文对照 [AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes) AEG Action Heroes L207-217。| `src/games/smashup/data/factions/excellent_movies_teens.ts:101-109` 声明附着目标；`src/games/smashup/abilities/excellent_movies_teens.ts:625-638` 按同基地己方随从数量返回 +2 或 +4；POD 玩法关系由 `src/games/smashup/domain/variantBindings.ts:18-25,52` 设为共享，具体执行沿用对应基础版处理器。| `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:201`；唯一己方随从 +4，出现第二个己方随从后改为 +2；POD 全量字段对照与直接能力/交互别名审计：`src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:72,168`; POD 孤狼力量修正：src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:200`。| 未发现缺口；比较的是己方随从数，不受对手随从影响。；POD 核验：逐卡静态玩法合同相同，已注册规则入口按 shared profile 映射；未发现 POD 独有差异。|
| 卡牌 | action_heroes_pod | action_heroes_friends_through_eternity_pod | Friends Through Eternity | Friends Through Eternity | action | 1 | 补审完成 | 原文：`Discard a card to play two extra actions.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11406-11408`；POD 英文卡面文本 `public/locales/en/game-smashup.json:11480`；官方卡文对照 [AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes) AEG Action Heroes L173-183。| `src/games/smashup/abilities/excellent_movies_teens.ts:365-376,729-731,5339`：选择弃牌后授予两次额外行动；POD 玩法关系由 `src/games/smashup/domain/variantBindings.ts:18-25,52` 设为共享，具体执行沿用对应基础版处理器。| `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:626`；针对性测试通过；POD 全量字段对照与直接能力/交互别名审计：`src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:72,168`。| 未发现缺口；弃牌 UID 与两份额外行动额度均有断言。；POD 核验：逐卡静态玩法合同相同，已注册规则入口按 shared profile 映射；未发现 POD 独有差异。|
| 卡牌 | action_heroes_pod | action_heroes_pushing_the_limit_pod | Pushing the Limit | Pushing the Limit | action | 1 | 补审完成 | 原文：`For each base where you have exactly one minion, either place two +1 power counters on that minion or draw a card.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11422-11424`；POD 英文卡面文本 `public/locales/en/game-smashup.json:11496`；官方卡文对照 [AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes) AEG Action Heroes L219-229。| `src/games/smashup/abilities/excellent_movies_teens.ts:415-422,808-850,5344`：逐个符合条件的基地让玩家在 2 个力量指示物和抽 1 张间选择；POD 玩法关系由 `src/games/smashup/domain/variantBindings.ts:18-25,52` 设为共享，具体执行沿用对应基础版处理器。| `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:355`；两个基地分别选择了指示物和抽牌，拥挤基地不产生选择；POD 全量字段对照与直接能力/交互别名审计：`src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:72,168`。| 未发现缺口；逐基地提供独立选择。；POD 核验：逐卡静态玩法合同相同，已注册规则入口按 shared profile 映射；未发现 POD 独有差异。|
| 卡牌 | action_heroes_pod | action_heroes_the_right_person_pod | The Right Person | The Right Person | action | 1 | 补审完成 | 原文：`Play an extra minion on a base where you have no minions. Play an extra action.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11430-11432`；POD 英文卡面文本 `public/locales/en/game-smashup.json:11504`；官方卡文对照 [AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes) AEG Action Heroes L241-251。| `src/games/smashup/abilities/excellent_movies_teens.ts:432-452,858-863,5346`：分别授予一次额外行动及限于无己方随从基地的额外随从额度；POD 玩法关系由 `src/games/smashup/domain/variantBindings.ts:18-25,52` 设为共享，具体执行沿用对应基础版处理器。| `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:319`；选择基地后只授予该基地的随从额度，单一候选仍由玩家确认；POD 全量字段对照与直接能力/交互别名审计：`src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:72,168`。| 未发现缺口；两个额外出牌额度分开处理。；POD 核验：逐卡静态玩法合同相同，已注册规则入口按 shared profile 映射；未发现 POD 独有差异。|
| 卡牌 | action_heroes_pod | action_heroes_collateral_damage_pod | Collateral Damage | Collateral Damage | action | 1 | 补审完成 | 原文：`Reduce the breakpoint of a base by 5 until the end of the turn.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11398-11400`；POD 英文卡面文本 `public/locales/en/game-smashup.json:11472`；官方卡文对照 [AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes) AEG Action Heroes L150-160。| `src/games/smashup/abilities/excellent_movies_teens.ts:346-350,5337`：对所选基地记录本回合 -5 临界点修正；POD 玩法关系由 `src/games/smashup/domain/variantBindings.ts:18-25,52` 设为共享，具体执行沿用对应基础版处理器。| `e2e/smashup/smashup-feedback-closeout-20260918.e2e.ts:1228`：Kickboxbro 真实牌桌打出牌下行动后断言首基地临界点从 12 降至 7；截图 `test-results/evidence-screenshots/smashup/smashup-feedback-closeout-20260918.e2e/踢拳兄弟天赋后能真实打出牌下行动，并从暂存区进入弃牌堆/_runs/e2e-1795443421182-vdo748/踢拳兄弟-行动结算后从牌下移入弃牌堆.jpg`；POD 全量字段对照与直接能力/交互别名审计：`src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:72,168`。| 未发现缺口；目标选择、-5 修正和回合时限与卡面一致。；POD 核验：逐卡静态玩法合同相同，已注册规则入口按 shared profile 映射；未发现 POD 独有差异。|
| 卡牌 | action_heroes_pod | action_heroes_gracie_brones_pod | Gracie Brones | Gracie Brones | minion | 1 | 补审完成 | 原文：`Ongoing: At the start of your turn, if this is your only minion here, you may place a +1 power counter on this minion and give it an additional +1 power until the end of the turn for each +1 power counter on it.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11374-11376`；POD 英文卡面文本 `public/locales/en/game-smashup.json:11448`；官方卡文对照 [AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes) AEG Action Heroes L83-92。| `src/games/smashup/abilities/excellent_movies_teens.ts:572-603,5354-5359`：满足唯一己方随从条件时由控制者选择响应；接受后放置指示物并按新总数增加本回合临时力量；POD 玩法关系由 `src/games/smashup/domain/variantBindings.ts:18-25,52` 设为共享，具体执行沿用对应基础版处理器。| `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:801,824`；真实牌桌 E2E `e2e/smashup/smashup-action-heroes-supplemental.e2e.ts:123`；截图 `test-results/evidence-screenshots/smashup/smashup-action-heroes-supplemental.e2e/格蕾西在真实新回合响应中可选择放置力量指示物并获得临时力量/_runs/e2e-1795443025093-bo3uvi/格蕾西-接受后获得计数和当回合力量.jpg`；POD 全量字段对照与直接能力/交互别名审计：`src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:72,168`。| Finding：官方原文写明 `may`，旧触发为强制结算。改为可选响应，并在不满足唯一己方随从条件时不入队；浏览器中接受后指示物和临时力量均为 1。；该修复通过 shared profile 同样适用于 POD 卡面，POD 运行时别名检查通过。|
| 卡牌 | action_heroes_pod | action_heroes_commandbro_pod | Commandbro | Commandbro | minion | 1 | 补审完成 | 原文：`Ongoing: At the end of your turn, if this is your only minion here, draw a card`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11370-11372`；POD 英文卡面文本 `public/locales/en/game-smashup.json:11444`；官方卡文对照 [AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes) AEG Action Heroes L72-82。| `src/games/smashup/abilities/excellent_movies_teens.ts:566-568,5350-5353`：只在控制者回合结束且此牌为该基地唯一己方随从时抽 1 张；POD 玩法关系由 `src/games/smashup/domain/variantBindings.ts:18-25,52` 设为共享，具体执行沿用对应基础版处理器。| `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:477`；真实牌桌 E2E `e2e/smashup/smashup-action-heroes-supplemental.e2e.ts:82`；截图 `test-results/evidence-screenshots/smashup/smashup-action-heroes-supplemental.e2e/指挥兄弟在回合结束且是基地唯一己方随从时真实抽一张牌/_runs/e2e-1795443025093-bo3uvi/指挥兄弟-回合结束后抽到牌库顶牌.jpg`；POD 全量字段对照与直接能力/交互别名审计：`src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:72,168`。| 未发现实现缺口；实际结束回合后牌库顶牌进入手牌。；POD 核验：逐卡静态玩法合同相同，已注册规则入口按 shared profile 映射；未发现 POD 独有差异。|
| 卡牌 | action_heroes_pod | action_heroes_kickboxbro_pod | Kickboxbro | Kickboxbro | minion | 1 | 补审完成 | 原文：`Ongoing: At the end of your turn, you may store a card from your hand under this card. Talent: Play an action stored under this card as an extra action. Special: Before this base scores, if this is your only minion here, you may use this minion's talent.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11378-11380`；POD 英文卡面文本 `public/locales/en/game-smashup.json:11452`；官方卡文对照 [AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes) AEG Action Heroes L93-103。| `src/games/smashup/abilities/excellent_movies_teens.ts:508-564,890-956,5342-5346,5374-5379`：回合结束存牌、天赋用额外行动打出、符合条件的计分前特殊时机；POD 玩法关系由 `src/games/smashup/domain/variantBindings.ts:18-25,52` 设为共享，具体执行沿用对应基础版处理器。| `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:504,547`；真实牌桌 E2E `e2e/smashup/smashup-feedback-closeout-20260918.e2e.ts:1228`；截图 `test-results/evidence-screenshots/smashup/smashup-feedback-closeout-20260918.e2e/踢拳兄弟天赋后能真实打出牌下行动，并从暂存区进入弃牌堆/_runs/e2e-1795443421182-vdo748/踢拳兄弟-行动结算后从牌下移入弃牌堆.jpg`；POD 全量字段对照与直接能力/交互别名审计：`src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:72,168`; POD 踢拳兄弟回合结束储存：src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:227`。| 未发现实现缺口；实际天赋选择牌下行动、完成其效果，储存区清空且牌进入弃牌堆。；POD 核验：逐卡静态玩法合同相同，已注册规则入口按 shared profile 映射；未发现 POD 独有差异。|
| 卡牌 | action_heroes_pod | action_heroes_robobro_pod | Robobro | Robobro | minion | 1 | 补审完成 | 原文：`Ongoing: After another player plays or moves a minion to here, you may place a +1 power counter on this minion.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11382-11384`；POD 英文卡面文本 `public/locales/en/game-smashup.json:11456`；官方卡文对照 [AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes) AEG Action Heroes L115-125。| `src/games/smashup/abilities/excellent_movies_teens.ts:605-627,5360-5373`：只对其他玩家将随从打出或移动到此基地的事件入队，并将指示物效果设为可选；POD 玩法关系由 `src/games/smashup/domain/variantBindings.ts:18-25,52` 设为共享，具体执行沿用对应基础版处理器。| `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:889,918`；真实牌桌 E2E `e2e/smashup/smashup-action-heroes-supplemental.e2e.ts:163`；截图 `test-results/evidence-screenshots/smashup/smashup-action-heroes-supplemental.e2e/机器兄弟只对对手打出-移动到此处的随从开放可选力量指示物响应/_runs/e2e-1795443025093-bo3uvi/机器兄弟-跳过后保留原计数.jpg`；POD 全量字段对照与直接能力/交互别名审计：`src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:72,168`。| Finding：原文写明 `may`，旧触发为强制且己方事件也会排入无效响应。改为可选，并按对手、当前基地和打出/移动事件预筛；浏览器分别接受及跳过，跳过后计数不变。；该修复通过 shared profile 同样适用于 POD 卡面，POD 运行时别名检查通过。|
| 卡牌 | action_heroes_pod | action_heroes_warbro_pod | Warbro | Warbro | minion | 1 | 补审完成 | 原文：`Talent: Reduce the breakpoint of a different base where you have exactly one minion by 3 until the end of the turn.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11390-11392`；POD 英文卡面文本 `public/locales/en/game-smashup.json:11464`；官方卡文对照 [AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes) AEG Action Heroes L126-136。| `src/games/smashup/abilities/excellent_movies_teens.ts:487-506,884-888,5348`：排除当前基地，只列出恰有一个己方随从的其他基地，并减临界点 3；POD 玩法关系由 `src/games/smashup/domain/variantBindings.ts:18-25,52` 设为共享，具体执行沿用对应基础版处理器。| `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:415,439`；真实牌桌 E2E `e2e/smashup/smashup-action-heroes-supplemental.e2e.ts:253`；截图 `test-results/evidence-screenshots/smashup/smashup-action-heroes-supplemental.e2e/战争兄弟天赋从真实基地选择降低另一座恰有一个己方随从的临界点/_runs/e2e-1795443025093-bo3uvi/战争兄弟-选择基地临界点降低三.jpg`；POD 全量字段对照与直接能力/交互别名审计：`src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:72,168`。| 未发现实现缺口；两个候选边界已由单测覆盖，浏览器选择另一基地后临界点从 16 降至 13。；POD 核验：逐卡静态玩法合同相同，已注册规则入口按 shared profile 映射；未发现 POD 独有差异。|
| 卡牌 | action_heroes_pod | action_heroes_rumbro_pod | Rumbro | Rumbro | minion | 1 | 补审完成 | 原文：`Ongoing: During your turn, if this is your only minion here, the breakpoint of this base is reduced by 4.`；来源：[AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes)，本地原文 `public/locales/en/game-smashup.json:11386-11388`；POD 英文卡面文本 `public/locales/en/game-smashup.json:11460`；官方卡文对照 [AEG Action Heroes](https://smashup-rulebook.alderac.com/wiki/Action_Heroes) AEG Action Heroes L104-114。| `src/games/smashup/abilities/excellent_movies_teens.ts:655-680,5380-5385`：只在当前玩家回合且其在该基地恰有一个己方随从时将临界点减 4；POD 玩法关系由 `src/games/smashup/domain/variantBindings.ts:18-25,52` 设为共享，具体执行沿用对应基础版处理器。| `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:222`；真实牌桌 E2E `e2e/smashup/smashup-action-heroes-supplemental.e2e.ts:221`；截图 `test-results/evidence-screenshots/smashup/smashup-action-heroes-supplemental.e2e/隆布罗只在控制者回合且为唯一己方随从时降低基地临界点/_runs/e2e-1795443025093-bo3uvi/隆布罗-增加第二个己方随从后恢复基地临界点.jpg`；POD 全量字段对照与直接能力/交互别名审计：`src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:72,168`; POD 隆布罗临界点：src/games/smashup/__tests__/actionHeroesPodIntegration.test.ts:270`。| 未发现实现缺口；临界点从 12 降至 8，增加第二个己方随从后恢复至 12。；POD 核验：逐卡静态玩法合同相同，已注册规则入口按 shared profile 映射；未发现 POD 独有差异。|
| 卡牌 | avengers | avengers_black_widow | 黑寡妇 | Black Widow | minion | 1 | 补审完成 | 原文：`You may destroy a character here of power 5 or less.`；本地原始卡牌文本 `public/locales/en/game-smashup.json:8030-8032` | `src/games/smashup/abilities/avengers.ts:278-333,1483-1490`：只列当前基地力量不超过 5 的角色，保留主动跳过 | `src/games/smashup/__tests__/abilities/avengers.test.ts:122,162,182`；验证合法目标可摧毁，跳过不改变状态 | 未发现缺口；`may` 被实现为可选选择。 |
| 卡牌 | avengers | avengers_captain_america | 美国队长 | Captain America | minion | 1 | 补审完成 | 原文：`Talent: Each of your other characters here gains +1 power until the end of the turn.`；本地原始卡牌文本 `public/locales/en/game-smashup.json:8034-8036`；在场对象范围裁定：[Marvel 规则书 p.12](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf#page=12) | `src/games/smashup/abilities/avengers.ts:1492-1500`：只给同基地其他己方角色添加本回合 +1 | `src/games/smashup/__tests__/abilities/avengers.test.ts:1071`：验证不影响美国队长、对手角色和其他基地角色 | 未发现缺口；目标范围和持续时间符合原文。 |
| 卡牌 | avengers | avengers_hawkeye | 鹰眼 | Hawkeye | minion | 1 | 补审完成 | 原文：`Draw three cards. Discard two cards.`；本地原始卡牌文本 `public/locales/en/game-smashup.json:8038-8040` | `src/games/smashup/abilities/avengers.ts:265-277,1502-1512`：先抽 3 张，再由玩家选择弃 2 张 | `src/games/smashup/__tests__/abilities/avengers.test.ts:1116`：验证抽到的 3 张、弃 2 张及牌库剩余 | 未发现缺口；抽弃数量与玩家选择均正确。 |
| 卡牌 | avengers | avengers_hulk | 浩克 | Hulk | minion | 1 | 补审完成 | 原文：`Talent: This character gains +2 power until the end of the turn.`；本地原始卡牌文本 `public/locales/en/game-smashup.json:8042-8044` | `src/games/smashup/abilities/avengers.ts:1514-1518`：仅给发动天赋的浩克添加本回合 +2 | `src/games/smashup/__tests__/abilities/avengers.test.ts:1071`：与美国队长天赋同测，浩克最后力量为 8 | 未发现缺口；只强化自身且为本回合效果。 |
| 卡牌 | avengers | avengers_iron_man | 钢铁侠 | Iron Man | minion | 1 | 补审完成 | 原文：`Talent: Move this character and up to one of your other characters from here to another base.`；本地原始卡牌文本 `public/locales/en/game-smashup.json:8046-8048` | `src/games/smashup/abilities/avengers.ts:1257-1277`：可跳过同伴，或选择一名同基地己方角色，然后两者移往另一基地 | `src/games/smashup/__tests__/abilities/avengers.test.ts:237,1208`：分别验证只移钢铁侠和同伴同行 | 未发现缺口；零名或一名同伴两条路径均通过。 |
| 卡牌 | avengers | avengers_thor | 索尔 | Thor | minion | 1 | 补审完成 | 原文：`Search your deck and/or discard pile for Mjolnir, reveal it, and draw it. If you searched your deck, shuffle it. Talent: Move Mjolnir from one character to another.`；本地原始卡牌文本 `public/locales/en/game-smashup.json:8050-8052` | `src/games/smashup/abilities/avengers.ts:622-810,1279-1380`：检索牌库/弃牌堆并公开取得；天赋转移现有雷神锤 | `src/games/smashup/__tests__/abilities/avengers.test.ts:43,276`：验证弃牌堆搜索、牌库候选选择、洗牌要求和同 UID 装备转移 | 未发现缺口；两种能力入口及牌张归属均有覆盖。 |
| 卡牌 | avengers | avengers_assemble | 复仇者集结 | Avengers Assemble | action | 2 | 补审完成 | 原文：`Shuffle up to two characters from your discard pile into your deck.`；本地原始卡牌文本 `public/locales/en/game-smashup.json:8054-8057` | `src/games/smashup/abilities/avengers.ts:336-381,1520-1528`：玩家可选 0 至 2 张弃牌随从洗回牌库 | `src/games/smashup/__tests__/abilities/avengers.test.ts:182,1168`：验证跳过及两张洗回、非随从仍留在弃牌堆 | 未发现缺口；上限、可选性和卡牌类型均正确。 |
| 卡牌 | avengers | avengers_caps_shield | 美队的盾牌 | Cap's Shield | action | 1 | 补审完成 | 原文：`Character attachment. Ongoing: Your characters here are unaffected by other players' spells. If that character is Captain America, they each also gain +1 power.`；本地原始卡牌文本 `public/locales/en/game-smashup.json:8059-8062` | `src/games/smashup/abilities/ongoing_modifiers.ts:808-823`、`src/games/smashup/abilities/avengers.ts:1664-1688`：计算美队持盾的同基地己方角色加力并注册对手行动保护 | `src/games/smashup/__tests__/abilities/avengers.test.ts:98,122`：验证加力、敌方行动阻止、己方行动和非行动能力边界 | 未发现缺口；保护范围与持续力量修正分别验证。 |
| 卡牌 | avengers | avengers_hawkeyes_arrows | 鹰眼箭 | Hawkeye's Arrows | action | 1 | 补审完成 | 原文：`Reveal cards from the top of your deck until you reveal two spells. Draw one spell, then shuffle the rest into your deck. If Hawkeye is in play, you may play the drawn card as an extra spell.`；本地原始卡牌文本 `public/locales/en/game-smashup.json:8064-8067`；牌库耗尽裁定：[Marvel 规则书 p.12](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf#page=12) | `src/games/smashup/abilities/avengers.ts:1381-1414`、`src/games/smashup/domain/abilityHelpers.ts:1294-1365`：牌库原本为空才洗弃牌；翻牌中耗尽则停止，所选牌可获额外行动额度 | `src/games/smashup/__tests__/abilities/avengers.test.ts:361,423`：验证选择、其余牌洗回、特定额外行动、起始空牌库洗入及中途耗尽停止 | Finding：原通用搜索 helper 在中途会再次洗入弃牌，违反规则书对 Hawkeye's Arrows 的明确裁定。新增仅此调用启用的“开始前可洗一次”选项；单测覆盖开始前空牌库和翻牌中耗尽。 |
| 卡牌 | avengers | avengers_hulk_smash | 浩克冲击 | Hulk Smash | action | 1 | 补审完成 | 原文：`Choose a base. Destroy any number of base artifacts on that base. If Hulk is here, you may destroy this base and all attachments on it, then reveal the top card of the base deck to replace it. All characters remain on the new base.`；本地原始卡牌文本 `public/locales/en/game-smashup.json:8069-8072`；替换裁定见 [Marvel 规则书 p.10](https://cdn.1j1ju.com/medias/96/8f/0e-smash-up-marvel-rulebook.pdf#page=10) | `src/games/smashup/abilities/avengers.ts:850-1015,1416-1437`：先选择基地神器，再可选替换；替换后保留角色并弃置基地神器、角色附着 | `src/games/smashup/__tests__/abilities/avengers.test.ts:548,626`：验证附件处理、角色保留和可跳过替换 | 未发现缺口；效果顺序和基地替换清理通过。 |
| 卡牌 | avengers | avengers_jarvis | J.A.R.V.I.S. | J.A.R.V.I.S. | action | 1 | 补审完成 | 原文：`Base artifact. Talent: Draw a card. Discard a card.`；本地原始卡牌文本 `public/locales/en/game-smashup.json:8074-8077` | `src/games/smashup/abilities/avengers.ts:265-277,1532-1542`：先抽 1 张，再由玩家选择弃牌 | `src/games/smashup/__tests__/abilities/avengers.test.ts:502,1246`：验证仅一张可弃牌仍保留选择，并验证抽牌后弃旧牌 | 未发现缺口；抽牌和弃牌顺序都有直接断言。 |
| 卡牌 | avengers | avengers_mjolnir | 雷神锤 | Mjolnir | action | 1 | 补审完成 | 原文：`Character attachment. Ongoing: If Mjolnir is attached to Thor, it has +2 power. Otherwise, it has -2 power.`；本地原始卡牌文本 `public/locales/en/game-smashup.json:8079-8082` | `src/games/smashup/abilities/ongoing_modifiers.ts:824-842`：按当前装备角色动态计算 +2/-2；索尔天赋可转移装备，见 `src/games/smashup/abilities/avengers.ts:1350-1380` | `src/games/smashup/__tests__/abilities/avengers.test.ts:98,276`：验证索尔与其他宿主力量差及转移后 UID 保持 | 未发现缺口；持续修正随当前宿主变化。 |
| 卡牌 | avengers | avengers_modular_tech | 模块化技术 | Modular Tech | action | 1 | 补审完成 | 原文：`Move one of your attachments from one character to another, or an artifact from one base to another. Play an extra spell.`；本地原始卡牌文本 `public/locales/en/game-smashup.json:8084-8087` | `src/games/smashup/abilities/avengers.ts:1016-1200,1439-1454`：支持角色附着和基地神器两类来源，保留 UID 并授予额外行动 | `src/games/smashup/__tests__/abilities/avengers.test.ts:652,1290`：验证角色装备、基地神器跨基地移动及额外行动；受保护目标无效时仍授予额度 | 未发现缺口；两类移动分支和额外行动均有直接覆盖。 |
| 卡牌 | avengers | avengers_repulsor_boots | 斥力靴 | Repulsor Boots | action | 1 | 补审完成 | 原文：`Move one of your characters to another base. Special: You may play this before a base scores to move Iron Man.`；本地原始卡牌文本 `public/locales/en/game-smashup.json:8089-8092`；特殊能力可从任意基地移入或移出：[Marvel 规则书 p.12](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf#page=12) | `src/games/smashup/abilities/avengers.ts:1544-1588`；手牌特技响应入口 `src/games/smashup/domain/reactionSession.ts:803-862,1419-1424`、`src/games/smashup/domain/reducer.ts:1046-1068`、`src/games/smashup/Board.tsx:3388-3395` | `src/games/smashup/__tests__/abilities/avengers.test.ts:815,934`；浏览器 E2E `e2e/smashup/smashup-avengers-supplemental.e2e.ts:5-103`；截图 `test-results/evidence-screenshots/smashup/smashup-avengers-supplemental.e2e/斥力靴可在任意基地计分前把钢铁侠移到另一座非计分基地/_runs/e2e-1795447606260-bxz6c1/斥力靴-钢铁侠从非计分基地移至另一非计分基地.jpg` | Finding：特殊能力原被限制为计分基地上的钢铁侠，真实计分前响应也没有可选手牌特技入口。按规则书放开任意基地来源，并将手牌特技接入计分前响应；消费特技卡但不计入普通行动次数。单测和真实浏览器均验证。 |
| 卡牌 | avengers | avengers_strategize | 战略部署 | Strategize | action | 2 | 补审完成 | 原文：`Look at the top four cards of your deck. Put two on top of your deck in any order. Put the rest on the bottom of your deck.`；本地原始卡牌文本 `public/locales/en/game-smashup.json:8094-8097` | `src/games/smashup/abilities/avengers.ts:1193-1250,1455-1481`：查看至多顶四张、玩家定序两张到顶，其余置底 | `src/games/smashup/__tests__/abilities/avengers.test.ts:733,781`：验证两张定序及仅一张时仍确认 | 未发现缺口；短牌库边界也通过。 |
| 卡牌 | avengers | avengers_tactical_advantage | 战术优势 | Tactical Advantage | action | 1 | 补审完成 | 原文：`Choose a character. It gains +3 power until the end of the turn.`；本地原始卡牌文本 `public/locales/en/game-smashup.json:8099-8102` | `src/games/smashup/abilities/avengers.ts:1590-1611`：对所选角色调用行动影响判定后添加本回合 +3 | `src/games/smashup/__tests__/abilities/avengers.test.ts:122`：验证可选己方或对手角色；被对方盾牌保护时阻止，己方行动仍可生效 | 未发现缺口；目标控制者不设限，行动保护生效。 |
| 卡牌 | avengers | avengers_thunder_and_lightning | 雷霆闪电 | Thunder and Lightning | action | 1 | 补审完成 | 原文：`Destroy a character of power 3 or less.`；本地原始卡牌文本 `public/locales/en/game-smashup.json:8104-8107` | `src/games/smashup/abilities/avengers.ts:1613-1632`：按目标当前力量验证后执行摧毁 | `src/games/smashup/__tests__/abilities/avengers.test.ts:994`：力量 2 目标被摧毁，力量 5 目标无效 | 未发现缺口；力量门槛按当前有效力量判断。 |
| 卡牌 | avengers | avengers_widows_bite | 蜘蛛之吻 | Widow's Bite | action | 1 | 补审完成 | 原文：`Special: Play before a base scores. Each other player's character here gets -1 power until the end of the turn. If Black Widow is here, she gains +2 power until the end of the turn.`；本地原始卡牌文本 `public/locales/en/game-smashup.json:8109-8112`；在场对象裁定：[Marvel 规则书 p.12](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf#page=12) | `src/games/smashup/abilities/avengers.ts:1634-1670`：给该基地所有对手角色 -1，并给当时在场的 Black Widow +2 | `src/games/smashup/__tests__/abilities/avengers.test.ts:994`：验证对手角色、非 Black Widow、异基地目标和对手控制的 Black Widow | Finding：旧实现只强化操作者控制的 Black Widow；原文未限定控制者，改为强化该基地当时在场的 Black Widow。对手 Black Widow 的最终力量从 5 变为 6（-1 后 +2）。 |
| 卡牌 | backtimers | backtimers_sidelined_girlfriend | Sidelined Girlfriend | Sidelined Girlfriend | minion | 4 | 补审完成 | 原文：`You may place a stasis counter on this card. Special: After a stasis counter is removed from this card, you may place a +1 power counter on one of your minions on a base. When you play this card from stasis, play it as an extra minion and place a +1 power counter on it.`；来源：[AEG Backtimers](https://smashup-rulebook.alderac.com/wiki/Backtimers)，官方页 L94、L99；本地：`public/locales/en/game-smashup.json:11510-11513` | `src/games/smashup/abilities/excellent_movies_teens.ts:1750-1777,2096-2128,2236-2247,2423-2429`；`src/games/smashup/domain/ongoingEffects.ts:993-1017` | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:1042,1519-1566,1200-1212`：手牌可選入停滯；從停滯作為額外隨從並獲得 +1；一次移除兩個標記時分別入隊兩次可選 Special。 | Finding：官方 FAQ 要求同一時點移除多個標記時逐次觸發。此前批量 delta 只生成一個觸發；現按每個實際移除標記排入獨立觸發。 |
| 卡牌 | backtimers | backtimers_lifelong_bully | Lifelong Bully | Lifelong Bully | minion | 3 | 补审完成 | 原文：`Add a stasis counter to one of your cards in stasis, OR look at the top two cards of your deck, you may place two stasis counters on one of them, and return the rest in any order.`；来源：[AEG Backtimers](https://smashup-rulebook.alderac.com/wiki/Backtimers)，官方页 L83；本地：`public/locales/en/game-smashup.json:11514-11517` | `src/games/smashup/abilities/excellent_movies_teens.ts:1132-1153,1940-2008,2248-2273` | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:1762-1866`：選擇增標記或查看牌庫；牌庫頂兩張可選一張放置兩個標記，跳過時由玩家指定剩餘牌序。 | Finding：原牌庫分支沒有讓玩家指定任意順序。已加入順序選擇，並在查看前牌庫為空時從棄牌堆洗牌。 |
| 卡牌 | backtimers | backtimers_zany_prof | Zany Prof | Zany Prof | minion | 2 | 补审完成 | 原文：`Ongoing: At the start of your turn, you may remove a stasis counter from, or add one to, one of your cards in stasis.`；来源：[AEG Backtimers](https://smashup-rulebook.alderac.com/wiki/Backtimers)，官方页 L72；本地：`public/locales/en/game-smashup.json:11518-11521` | `src/games/smashup/abilities/excellent_movies_teens.ts:1639-1687,2151-2168,2406-2410`；`src/games/smashup/domain/index.ts:1962-1990,2841-2846` | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:1251-1290,1293-1350`：回合開始由玩家選擇增加或移除一個停滯標記；歸零牌留在出牌階段供玩家使用。 | 未发现实现缺口；触发时机、可选分支和每回合停滞递减结果与原文一致。 |
| 卡牌 | backtimers | backtimers_alex_p_mcglide | Alex P. McGlide | Alex P. McGlide | minion | 1 | 补审完成 | 原文：`You may place two stasis counters on a card from your hand. Talent: If a card had its last stasis counter removed this turn, you may place a +1 power counter one of your minions.`；来源：[AEG Backtimers](https://smashup-rulebook.alderac.com/wiki/Backtimers)，官方页 L61；本地：`public/locales/en/game-smashup.json:11522-11525` | `src/games/smashup/abilities/excellent_movies_teens.ts:1468-1472,2169-2190,2274-2290`；`src/games/smashup/domain/reduce.ts:5225-5245` | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:1439-1517,1625-1759`：手牌牌可被置入停滯；本回合有牌移除最後一個標記後，天賦可給己方隨從放置 +1 標記。 | Finding：最後一個標記移除後牌會離開停滯區，舊記錄隨卡牌丟失。現保留本回合玩家級事實，因此 Alex 的天賦仍可識別該次移除。 |
| 卡牌 | backtimers | backtimers_back_from_the_future | Back From the Future | Back From the Future | action | 2 | 补审完成 | 原文：`Reveal the top three cards of your deck. You may place two stasis counters on one of them. Return the rest in any order.`；来源：[AEG Backtimers](https://smashup-rulebook.alderac.com/wiki/Backtimers)，官方页 L118；本地：`public/locales/en/game-smashup.json:11526-11529` | `src/games/smashup/abilities/excellent_movies_teens.ts:1132-1153,2024-2079,2291-2324` | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:1868-1948`：公開展示牌庫頂三張；選擇一張置入停滯並放兩個標記；玩家可指定其餘牌序，跳過置入時也可重排三張。 | Finding：原處理沒有公開展示牌面，也缺少返還順序的玩家選擇。已補公開展示、任意順序提示及空牌庫洗牌。 |
| 卡牌 | backtimers | backtimers_99_mph | 99 MPH | 99 MPH | action | 2 | 补审完成 | 原文：`Place two stasis counters on a card from your hand. Draw a card.`；来源：[AEG Backtimers](https://smashup-rulebook.alderac.com/wiki/Backtimers)，官方页 L106；本地：`public/locales/en/game-smashup.json:11530-11533` | `src/games/smashup/abilities/excellent_movies_teens.ts:1825-1832,2191-2196` | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:995-1040`：打出後抽一張牌，並由玩家選擇一張手牌放置兩個停滯標記。 | 未发现实现缺口；抽牌数量、来源选择和停滞标记数量均与原文一致。 |
| 卡牌 | backtimers | backtimers_future_almanac | Future Almanac? | Future Almanac? | action | 1 | 补审完成 | 原文：`Place three stasis counters on this card. Special: After you remove a stasis counter from this card, draw a card. When you play this card from stasis, discard it.`；来源：[AEG Backtimers](https://smashup-rulebook.alderac.com/wiki/Backtimers)，官方页 L140、L144；本地：`public/locales/en/game-smashup.json:11534-11537` | `src/games/smashup/abilities/excellent_movies_teens.ts:1764-1777,2325-2336,2430-2435`；`src/games/smashup/domain/ongoingEffects.ts:993-1017` | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:1042-1243,1351-1378`：每移除一個標記強制抽一張；單一 -2 事件的兩個觸發各抽一張；從停滯打出則棄置，不抽牌。 | Finding：觸發被誤設為可選，且批量移除事件只排一個觸發。已恢復強制結算並按官方 FAQ 對每個標記分別觸發。 |
| 卡牌 | backtimers | backtimers_lightning_strike | Lightning Strike | Lightning Strike | action | 1 | 补审完成 | 原文：`Place two stasis counters on this card. Special: When you remove stasis counters from other cards you may place them on this card. On your turn you may use an action play to reduce the breakpoint of a base by one for each stasis counter on this card (up to 5) until the end of the turn and discard this card. When you play this card from stasis, discard it.`；来源：[AEG Backtimers](https://smashup-rulebook.alderac.com/wiki/Backtimers)，官方页 L171；本地：`public/locales/en/game-smashup.json:11538-11541` | `src/games/smashup/abilities/excellent_movies_teens.ts:1779-1807,2337-2354,2436-2442`；`src/games/smashup/Board.tsx:2019-2026,2583-2624`；`src/games/smashup/domain/commands.ts:1100-1186`；`src/games/smashup/domain/reducer.ts:531-593` | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:1042-1243,1951-2010`：其他牌每移除一個標記可分別觸發轉移；停滯中仍可使用正常行動額度發動，依標記數降低臨界點並棄置。 | Finding：停滯中有標記的 Lightning Strike 沒有完整的玩家操作入口，且 fromStored 上下文曾在行動解析中丟失。現提供按鈕、命令校驗和正常行動額度結算；移除多個標記時按個數逐次開放 Special。 |
| 卡牌 | backtimers | backtimers_will_have_to_do | Will Have to Do | Will Have to Do | action | 1 | 补审完成 | 原文：`Place up to two +1 power counters total on your minions, OR remove up to two stasis counters total from your cards in stasis.`；来源：[AEG Backtimers](https://smashup-rulebook.alderac.com/wiki/Backtimers)，官方页 L181；本地：`public/locales/en/game-smashup.json:11542-11545` | `src/games/smashup/abilities/excellent_movies_teens.ts:1842-1924,2197-2233` | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:1042-1243,2103-2163`：玩家先選力量標記分支或移除停滯標記分支；兩分支均可處理 0 至 2 個總標記。 | Finding：舊流程在分支選擇前允許整張牌跳過，和大寫 OR 要求二選一不符。已移除整體跳過分支，保留 up to 的 0 至 2 選擇。 |
| 卡牌 | backtimers | backtimers_help_from_the_past | Help From the Past | Help From the Past | action | 1 | 补审完成 | 原文：`Place three stasis counters on this card. Special: When this card enters stasis, store a card from your discard pile under it. When you play this card from stasis, discard it, and you may play a card stored under it as an extra card.`；来源：[AEG Backtimers](https://smashup-rulebook.alderac.com/wiki/Backtimers)，官方页 L149；本地：`public/locales/en/game-smashup.json:11546-11549` | `src/games/smashup/abilities/excellent_movies_teens.ts:1689-1711,1925-1942,2355-2368,2411-2416`；`src/games/smashup/domain/actionCounter.ts:95-114,454-458`；`src/games/smashup/domain/extraPlay.ts:655-682,842-946` | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:1578-1624,1625-1666,2012-2057,2059-2101`：進入停滯後由玩家選擇棄牌堆牌儲存；從停滯打出後可立即額外打出；放棄時牌下儲存牌進入棄牌堆。 | Finding：進入停滯觸發曾只覆蓋特定入口；現依 CARD_STORED 事件處理所有入停滯來源。另補上放棄額外牌時棄置牌下牌的規則。 |
| 卡牌 | backtimers | backtimers_letter_from_another_time | Letter From Another Time | Letter From Another Time | action | 1 | 补审完成 | 原文：`Place three stasis counters on this card. Special: When this card enters stasis, search your deck for a card and store it under this card. When you play this card from stasis, discard it, and you may play a card stored under it as an extra card.`；来源：[AEG Backtimers](https://smashup-rulebook.alderac.com/wiki/Backtimers)，官方页 L160、L166；本地：`public/locales/en/game-smashup.json:11550-11553` | `src/games/smashup/abilities/excellent_movies_teens.ts:1713-1748,2081-2108,2369-2382,2417-2422`；`src/games/smashup/domain/actionCounter.ts:95-114,454-458`；`src/games/smashup/domain/extraPlay.ts:655-682,842-946` | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:1625-1759,2012-2057,2059-2101`：從牌庫搜尋時展示所選牌並洗牌；空牌庫會先洗入棄牌堆；停滯額外打出可用，放棄時儲存牌棄置。 | Finding：入停滯 Special 曾未涵蓋其他效果放入的牌；搜尋結果未公開展示；放棄宿主的額外打出後，牌下牌也未棄置。三處已補齊。 |
| 卡牌 | backtimers | backtimers_disrupt_the_space_time_continuum | Disrupt the Space-Time Continuum | Disrupt the Space-Time Continuum | action | 1 | 补审完成 | 原文：`Choose up to two cards from your hand. Place a number of stasis counters on each of them equal to the number of cards you chose.`；来源：[AEG Backtimers](https://smashup-rulebook.alderac.com/wiki/Backtimers)，官方页 L129；本地：`public/locales/en/game-smashup.json:11554-11557` | `src/games/smashup/abilities/excellent_movies_teens.ts:2130-2150,2383-2405` | `src/games/smashup/__tests__/abilities/excellent-movies-teens.test.ts:2165-2222`：玩家可選 0 至 2 張手牌；選一張放一個標記，選兩張各放兩個。 | 未发现实现缺口；选择数量、来源区域及每张牌的标记数与原文一致。 |
| 基地 | backtimers | base_alternate_present | 另类现在 | Alternate Present | base | 1 | 补审完成 | 原文：`Breakpoint 20 - VPs: 4 2 2 - After the first time you play a minion here each turn, you may place two stasis counters on a card from your hand.`；来源：[AEG Backtimers](https://smashup-rulebook.alderac.com/wiki/Backtimers)，官方页 L195；本地：`public/locales/en/game-smashup.json:11714-11717` | `src/games/smashup/domain/baseAbilities.ts:1904-1934,2676-2692` | `src/games/smashup/__tests__/bases/excellent-movies-teens-bases.test.ts:249-276`：首個己方隨從打出後可選手牌放置兩個標記；跳過不產生狀態變更。 | 未发现实现缺口；基地临界点、VP 和每回合首次打出后的可选时机均与原文一致。 |
| 基地 | backtimers | base_time_traveling_car | 时间旅行汽车 | Time-Traveling Car | base | 1 | 补审完成 | 原文：`Breakpoint 22 - VPs: 3 2 1 - After this base scores, the winner may place two stasis counters on one of their minions or actions here.`；来源：[AEG Backtimers](https://smashup-rulebook.alderac.com/wiki/Backtimers)，官方页 L206、L212；本地：`public/locales/en/game-smashup.json:11718-11721` | `src/games/smashup/domain/baseAbilities.ts:1936-1998,2694-2732` | `src/games/smashup/__tests__/bases/excellent-movies-teens-bases.test.ts:278-307`：計分後由冠軍選擇其隨從、基地行動或隨從上的附著行動；所選牌移入停滯並放置兩個標記。 | 未发现实现缺口；已按官方 errata 使用计分后的时机，并将随从上的行动纳入“here”。 |
| 卡牌 | shield | shield_nick_fury | 尼克-弗瑞 | Nick Fury | minion | 1 | 补审完成 | 原文：`You may play an extra character here.`；来源：[Smash Up: Marvel 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地：`public/locales/en/game-smashup.json:8118-8121` | `src/games/smashup/abilities/marvel.ts:1136,1697`：授予限定到该基地的额外角色额度 | `src/games/smashup/__tests__/abilities/marvel.test.ts:114-183`：额度指向当前基地且不附加力量上限；POD 合同别名 `:96-110` | 未发现缺口；当前基地限制和“may”对应由玩家决定是否使用额外额度。 |
| 卡牌 | shield | shield_maria_hill | 玛丽亚·希尔 | Maria Hill | minion | 2 | 补审完成 | 原文：`Ongoing: After you play another character here, this character gains +1 power until the end of the turn.`；来源：[Smash Up: Marvel 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地：`public/locales/en/game-smashup.json:8122-8125` | `src/games/smashup/abilities/marvel.ts:1595-1606,1707-1711`：同基地、由当前控制者打出的其他角色逐次触发，给此 Maria Hill 加本回合力量 | `src/games/smashup/__tests__/abilities/marvel.test.ts:347-473`：连续己方触发各加 1、对手打出不触发；Maria Hill POD 别名运行时触发 | 未发现缺口；触发对象为 Maria Hill 自身，角色所有者与控制者不同的判定按控制关系。 |
| 卡牌 | shield | shield_phil_coulson | 菲尔·科尔森 | Phil Coulson | minion | 3 | 补审完成 | 原文：`You may play an extra character of power 2 or less here.`；来源：[Smash Up: Marvel 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地：`public/locales/en/game-smashup.json:8126-8129` | `src/games/smashup/abilities/marvel.ts:1136,1698`：额外角色额度限定在当前基地且 `powerMax: 2` | `src/games/smashup/__tests__/abilities/marvel.test.ts:114-183`：事件断言基地限制与力量上限；POD 能力别名存在 `:96-110` | 未发现缺口；力量上限和基地条件均与原文一致。 |
| 卡牌 | shield | shield_agent | 神盾局探员 | S.H.I.E.L.D. Agent | minion | 4 | 补审完成 | 原文：`Ongoing: If another of your characters is here, this character gains +1 power.`；来源：[Smash Up: Marvel 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地：`public/locales/en/game-smashup.json:8130-8133` | `src/games/smashup/abilities/ongoing_modifiers.ts:840-846`：同基地统计由此随从控制者控制的其他角色，并排除此随从自身 | `src/games/smashup/__tests__/abilities/marvel.test.ts:347-376`：有己方同伴时 +1、敌方独占角色不加；`:347-473` 对照所有者不同但控制者相同/相反的情况；POD Agent 运行时力量断言 | 未发现缺口；“your”按控制权判定，不误按卡牌所有者判定。 |
| 卡牌 | shield | shield_entry_point | 进入点 | Entry Point | action | 2 | 补审完成 | 原文：`Play an extra character.`；来源：[Smash Up: Marvel 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地：`public/locales/en/game-smashup.json:8134-8137` | `src/games/smashup/abilities/marvel.ts:1136,1699`：授予未限定基地和力量上限的额外角色额度 | `src/games/smashup/__tests__/abilities/marvel.test.ts:114-183`：断言额度无 `restrictToBase` 与 `powerMax`；POD 能力别名存在 `:96-110` | 未发现缺口；无附加限制，按原文可打到任意合法基地。 |
| 卡牌 | shield | shield_mission_debriefing | 任务汇报 | Mission Debriefing | action | 1 | 补审完成 | 原文：`Choose a base. Draw a card for each of your characters there.`；来源：[Smash Up: Marvel 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地：`public/locales/en/game-smashup.json:8139-8142` | `src/games/smashup/abilities/marvel.ts:1142-1148`：读取选择基地上由玩家控制的角色数并调用标准抽牌 | `src/games/smashup/__tests__/abilities/marvel.test.ts:294-345`：两名己方角色抽 2 张，只有敌方角色时不产生抽牌事件；POD 能力别名存在 `:96-110` | 未发现缺口；选择基地、计数口径及零张结果均与原文一致。 |
| 卡牌 | shield | shield_proving_ground | 试验场 | Proving Ground | action | 1 | 补审完成 | 原文：`Base artifact. Talent: Play a character of power 3 or less here as an extra character.`；来源：[Smash Up: Marvel 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地：`public/locales/en/game-smashup.json:8144-8147` | `src/games/smashup/abilities/marvel.ts:1483-1484,1701`：以基地天赋额度授予目标基地额外角色，力量上限 3 | `src/games/smashup/__tests__/abilities/marvel.test.ts:114-183`：断言 `talent`、当前基地和 `powerMax: 3`；POD 别名合同存在 `:96-110` | 未发现缺口；目标基地和 ≤3 限制正确，静态数据注册基地目标天赋。 |
| 卡牌 | shield | shield_reassignment | 调任 | Reassignment | action | 1 | 补审完成 | 原文：`Choose a base. Move up to two of your characters from other bases to here.`；来源：[Smash Up: Marvel 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地：`public/locales/en/game-smashup.json:8149-8152` | `src/games/smashup/abilities/marvel.ts:236-281,1150-1157`：只列其他基地己方角色，可选 0–2 并校验实时位置/控制权 | `src/games/smashup/__tests__/abilities/marvel.test.ts:186-228`：从另一基地选择两名己方角色，事件都移到目标基地；POD 能力别名存在 `:96-110` | 未发现缺口；选择上限、目标基地和“other bases”来源范围一致。 |
| 卡牌 | shield | shield_rescue_mission | 救援任务 | Rescue Mission | action | 1 | 补审完成 | 原文：`Special: After a base scores, shuffle all of your characters there into their owners' decks, then draw a card.`；来源：[Smash Up: Marvel 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地：`public/locales/en/game-smashup.json:8154-8157` | `src/games/smashup/abilities/marvel.ts:1512-1563`：筛选基地上由玩家控制的角色，按实际所有者执行离场入牌库并分别发 `DECK_RESHUFFLED`，提交后继续抽牌 | `src/games/smashup/__tests__/abilities/marvel.test.ts:474-543`：控制者筛选、跨所有者入各自牌库、敌方控制角色留场、附着行动进弃牌堆、洗牌后抽牌及 POD 别名均有断言；漫威/POD 回归 27 项通过，TypeScript 通过 | 修复：原实现和旧测试都把角色放在牌库顶；原文要求洗入各自所有者牌库，现按控制者筛选并真实洗牌，旧测试预期已替换。 |
| 卡牌 | shield | shield_superior_firepower | 强大的火力 | Superior Firepower | action | 1 | 补审完成 | 原文：`Destroy a base artifact or a character of power 3 or less.`；来源：[Smash Up: Marvel 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地：`public/locales/en/game-smashup.json:8159-8162` | `src/games/smashup/abilities/marvel.ts:284-377,1159-1183`：列出基地神器或当前力量 ≤3 随从，响应时重新校验并走保护感知摧毁 | `src/games/smashup/__tests__/abilities/marvel.test.ts:230-292`：力量 2 与边界 3 合法、力量 5 不可选；可摧毁由他人拥有的基地神器；POD 别名合同存在 `:96-110` | 未发现缺口；包含力量 3 边界并保留合法保护检查。 |
| 卡牌 | shield | shield_troop_drop | 空投部队 | Troop Drop | action | 2 | 补审完成 | 原文：`Play an extra character of power 3 or less.`；来源：[Smash Up: Marvel 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地：`public/locales/en/game-smashup.json:8164-8167` | `src/games/smashup/abilities/marvel.ts:1136,1705`：授予全局额外角色额度并设 `powerMax: 3` | `src/games/smashup/__tests__/abilities/marvel.test.ts:114-183`：事件断言力量上限 3 且不限制基地；POD 能力别名存在 `:96-110` | 未发现缺口；力量上限正确，未增加原文没有的基地限制。 |
| 卡牌 | shield | shield_together | 并肩作战 | Together | action | 1 | 补审完成 | 原文：`Each character you currently have in play gains +1 power until the end of the turn.`；来源：[Smash Up: Marvel 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地：`public/locales/en/game-smashup.json:8169-8172` | `src/games/smashup/abilities/marvel.ts:1186-1209,1706`：结算时扫描所有基地上由玩家控制的角色，分别添加回合内临时 +1 | `src/games/smashup/__tests__/abilities/marvel.test.ts:347-376`：给三名己方角色加力，敌方角色不受影响；POD 能力别名存在 `:96-110` | 未发现缺口；即时在场对象和控制权边界均符合原文。 |
| 卡牌 | spider_verse | spider_verse_spider_man | 蜘蛛侠 | Spider-Man | minion | 1 | 补审完成 | 原文：`Ongoing: After you play a card with a special ability, this character gains +1 power until the end of the turn.`；规则核对：[Marvel 规则书 p.11-12](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)（Special 卡即使未发动也触发；每次触发都结算）；本地英文卡文 `public/locales/en/game-smashup.json:8175-8178` | `src/games/smashup/abilities/marvel.ts:1705-1720,1791-1800`：检查打出的角色/行动卡是否带 Special 或响应时机，仅响应其控制者并给该蜘蛛侠 +1 临时力量 | `src/games/smashup/__tests__/abilities/marvel.test.ts:958-1036`：己方 Special 行动和普通打出的 Miles 各触发 +1；普通行动和对手 Special 行动不触发 | 未发现缺口；行动与角色两条触发入口均覆盖，力量持续到回合结束。 |
| 卡牌 | spider_verse | spider_verse_ghost_spider | 幽灵蜘蛛侠 | Ghost-Spider | minion | 2 | 补审完成 | 原文：`Look at the top three cards of your deck, draw one of them, then return the rest to the top and/or bottom of your deck in any order.`；规则核对：[Marvel 规则书 p.10](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地英文卡文 `public/locales/en/game-smashup.json:8179-8182` | `src/games/smashup/abilities/marvel.ts:1445-1480,1529-1531`：查看并公开牌库顶最多三张，由玩家选一张抽取，再将余牌逐张安排到牌库顶/底 | `src/games/smashup/__tests__/abilities/marvel.test.ts:754-842`：从三张牌选 `deck-b` 抽入手牌，将 `deck-c` 放回顶、`deck-a` 放底，最终牌库顺序与选择一致 | 未发现缺口；选择、抽牌和余牌顶/底顺序都写入最终牌库状态。 |
| 卡牌 | spider_verse | spider_verse_miles_morales | 迈尔斯·莫拉莱斯 | Miles Morales | minion | 3 | 补审完成 | 原文：`Special: Before a base scores, if you have a character there, you may play this character there and give it -1 power until the end of the turn.`；规则核对：[Marvel 规则书 p.11](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)（已有角色才可向同一计分基地打出）；本地英文卡文 `public/locales/en/game-smashup.json:8183-8186` | `src/games/smashup/domain/types.ts:141-145`、`utils.ts:262-288,307-322`、`commands.ts:495-525` 与 `Board.tsx:2004-2013,3443`：静态资格进入候选基地、UI 和 PLAY_MINION 命令校验；`marvel.ts:1508-1527` 在成功打出后加 -1 | `src/games/smashup/__tests__/abilities/spider-verse-search-special.test.ts:298-360`：基础版和 POD 都在只有敌方角色时无候选且命令被拒；已有己控角色时可打出并得到 -1 | Finding 修复：此前只检查计分时机，缺少“基地已有你控制的角色”资格，候选界面与命令均可能放行；现由同一候选校验拒绝非法基地。 |
| 卡牌 | spider_verse | spider_verse_spider_man_2099 | 蜘蛛侠2099 | Spider-Man 2099 | minion | 4 | 补审完成 | 原文：`Ongoing: This character cannot be destroyed by other players' cards.`；本地英文卡文 `public/locales/en/game-smashup.json:8187-8190`；官方“other players”按你以外玩家解释见 [Marvel 规则书 p.8](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf) | `src/games/smashup/abilities/marvel.ts:1801-1804` 注册 destroy protection：目标是 2099 且来源玩家不是当前控制者时拒绝摧毁 | `src/games/smashup/__tests__/abilities/marvel.test.ts:575-726`：`isMinionProtected` 对对手摧毁返回 true，对控制者摧毁返回 false；力量修正与其他蜘蛛宇宙效果并行 | 未发现缺口；保护范围按控制者区分，所有者与控制者不混用。 |
| 卡牌 | spider_verse | spider_verse_great_responsibility | …责任越大 | ...Comes Great Responsibility | action | 1 | 补审完成 | 原文：`Play an extra character. Special: Before a base where you have a character scores, you may play it. Play an extra character here; it gets -1 power until the end of the turn.`；规则核对：[Marvel 规则书 p.11](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)（发动 Special 不同时执行 On-play）；本地英文卡文 `public/locales/en/game-smashup.json:8191-8195` | `data/factions/spider_verse.ts:56-69` 暴露计分前手牌 Special；`marvel.ts:1493-1505,1775-1779` 校验基地有己控角色并授予指定基地额外随从，队列最终加 -1 | `src/games/smashup/__tests__/abilities/spider-verse-search-special.test.ts:219-297`：非法基地命令拒绝；合法 Special 走“选额外角色→选基地→打出”，最后该角色入场并获得 -1 | Finding 修复：标准行动卡缺手牌 Special 激活元数据，且资格条件未被命令校验；现修好入口、资格、额外打出和最终力量。 |
| 卡牌 | spider_verse | spider_verse_spider_reflexes | 蜘蛛反应 | Spider Reflexes | action | 1 | 补审完成 | 原文：`Look at the top three cards of your deck, draw one of them, then put the rest on the top and/or bottom of your deck in any order. You may play an extra spell.`；本地英文卡文 `public/locales/en/game-smashup.json:8196-8200` | `src/games/smashup/abilities/marvel.ts:1445-1489`：复用三张牌选择/余牌排序流程，并发出额外行动额度事件 | `src/games/smashup/__tests__/abilities/marvel.test.ts:754-813`：选择并抽取一张，余牌可分置顶/底；最终 `LIMIT_MODIFIED` 增加行动额度 | 未发现缺口；抽牌、重排和额外行动额度均有直接断言。 |
| 卡牌 | spider_verse | spider_verse_spider_sense | 蜘蛛感应 | Spider-Sense | action | 1 | 补审完成 | 原文：`Draw two cards. Special: You may play this after a base where you have a character scores.`；计分顺序见 [Marvel 规则书 p.7](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地英文卡文 `public/locales/en/game-smashup.json:8201-8205` | `data/factions/spider_verse.ts:83-95` 声明 afterScoring 手牌入口；`marvel.ts:1441,1782-1786` 抽 2 并校验该计分基地有己控角色 | `src/games/smashup/__tests__/abilities/spider-verse-search-special.test.ts:362-423`：基础版/POD 均在无己控角色时拒绝，合法响应抽 2 并把行动牌放入弃牌堆；常规 On-play 抽 2 由 `marvel.test.ts:575-620` 覆盖 | Finding 修复：Special 缺少手牌激活元数据及“该基地有己控角色”使用校验；计分后响应现可用且非法基地不能发动。 |
| 卡牌 | spider_verse | spider_verse_bond | 蜘蛛侠-平行宇宙 | Spider-Verse Bond | action | 1 | 补审完成 | 原文：`Character attachment. Ongoing: This character gains +1 power for each of your other characters here.`；本地英文卡文 `public/locales/en/game-smashup.json:8206-8210` | `src/games/smashup/abilities/ongoing_modifiers.ts:847-859`：按附件控制者统计同基地其他己方角色，每个增加 +1 | `src/games/smashup/__tests__/abilities/marvel.test.ts:727-752`：受附角色基础力量 2 在有一名其他己控角色时为 3；不同基地角色不计入 | 未发现缺口；修正依附着行动控制者和同基地范围计算。 |
| 卡牌 | spider_verse | spider_verse_view_from_above | 高处不胜寒 | The View From Above | action | 2 | 补审完成 | 原文：`Say "character" or "spell". Reveal cards from the top of your deck until you reveal a card of that type, then draw it. Shuffle the rest back into your deck.`；裁定：[Marvel 规则书 p.11](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)（开搜前空牌库才洗弃牌堆；搜索途中耗尽即停止）；本地英文卡文 `public/locales/en/game-smashup.json:8211-8215` | `src/games/smashup/abilities/marvel.ts:1080-1120,1533-1540` 和 `domain/abilityHelpers.ts`：开搜前可先洗弃牌堆，未命中与未翻牌混洗；搜索中不把弃牌堆再并入 | `src/games/smashup/__tests__/abilities/spider-verse-search-special.test.ts:91-168`：覆盖命中后混洗全体剩余牌、空牌库先洗弃牌堆、搜索见底停止且弃牌堆不进入本次搜索 | Finding 修复：原实现漏洗未翻牌/未命中牌；开局空牌库洗牌未提交状态会造成重复；现按规则洗回并只洗一次。 |
| 卡牌 | spider_verse | spider_verse_webbed_up | 束缚 | Webbed Up | action | 1 | 补审完成 | 原文：`Character attachment. Ongoing: This character gets -2 power and then its ability is canceled.`；[Marvel 规则书 p.11](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf) 澄清它不取消同一角色上的其他修正牌能力；本地英文卡文 `public/locales/en/game-smashup.json:8216-8220` | `src/games/smashup/abilities/ongoing_modifiers.ts:861-868` 给目标 -2；`marvel.ts:1734-1750,1790` 只压制附着该牌的角色能力 | `src/games/smashup/__tests__/abilities/marvel.test.ts:727-752`：目标力量减 2 且能力受抑制；未附着角色及同基地其他角色保持未压制 | 未发现缺口；力量和能力压制命中目标且不扩散到邻近角色。 |
| 卡牌 | spider_verse | spider_verse_with_great_power | 能力越大… | With Great Power... | action | 2 | 补审完成 | 原文：`A character gains +3 power until the end of the turn. Special: Before a base scores, you may play this card. A character here gains +2 power instead of +3.`；规则核对：[Marvel 规则书 p.11](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)（Special 不执行 On-play）；本地英文卡文 `public/locales/en/game-smashup.json:8221-8225` | `data/factions/spider_verse.ts:134-146` 声明计分前手牌 Special 入口；`marvel.ts:1416-1438,1788-1789` 普通+3、计分前+2，并将特殊目标限制在当前计分基地 | `src/games/smashup/__tests__/abilities/marvel.test.ts:575-726`：普通模式 +3、Special 模式只列计分基地角色并加 +2；现有真实牌桌脚本 `e2e/smashup/smashup-marvel-wave-one-four-factions.e2e.ts:399-513` 覆盖计分前 UI 选择链 | Finding 修复：此前标准行动卡的响应时机字段没有注册手牌 Special 入口；现在响应候选可用且目标与数值符合卡文。 |
| 卡牌 | spider_verse | spider_verse_friendly_neighborhood_hero | 你的好邻居英雄 | Your Friendly Neighborhood Hero | action | 1 | 补审完成 | 原文：`Special: After a base scores, put one of your characters there on top of its owner's deck.`；[Marvel 规则书 p.12](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf) 明确“your”指控制角色、“there”指刚计分的基地并回真正所有者牌库；本地英文卡文 `public/locales/en/game-smashup.json:8226-8230` | `data/factions/spider_verse.ts:148-159` 声明 afterScoring；`marvel.ts:1028-1074,1501-1506,1639-1651,1771-1774` 生成选择窗、按控制者过滤、按拥有者置顶并重验目标 | `src/games/smashup/__tests__/abilities/spider-verse-search-special.test.ts:169-217`：玩家可选计分基地上己控但由对手拥有的角色，最终进入该对手牌库顶；`marvel.test.ts:474-574` 覆盖交互选择 | Finding 修复：旧实现直接取首个角色且缺少明确 `there`；现提供玩家选择、严格限定计分基地和控制者，并按角色真正所有者置顶。 |
| 卡牌 | ultimates | ultimates_captain_marvel | 惊奇队长 | Captain Marvel | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | ultimates | ultimates_spectrum | 光谱 | Spectrum | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | ultimates | ultimates_america_chavez | 美国小姐 | America Chavez | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | ultimates | ultimates_blue_marvel | 蓝奇 | Blue Marvel | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | ultimates | ultimates_aid_from_allies | 盟国的援助 | Aid from Allies | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ultimates | ultimates_coordinated_attack | 协同攻击 | Coordinated Attack | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ultimates | ultimates_cosmic_knowledge | 宇宙知识 | Cosmic Knowledge | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ultimates | ultimates_first_to_arrive | 最先到达 | First to Arrive | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | ultimates | ultimates_heroic_landing | 英雄登场 | Heroic Landing | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ultimates | ultimates_lift_and_carry | 搬运 | Lift and Carry | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ultimates | ultimates_power_and_speed | 力量与速度 | Power and Speed | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | ultimates | ultimates_scramble | 争夺 | Scramble | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | hydra | hydra_red_skull | 红骷髅 | Red Skull | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | hydra | hydra_baron_strucker | 斯特拉克男爵 | Baron Strucker | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | hydra | hydra_madame_hydra | 蝰蛇 | Madame Hydra | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | hydra | hydra_arnim_zola | 阿尼姆·佐拉 | Arnim Zola | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | hydra | hydra_hydra_agent | 九头蛇特工 | Hydra Agent | minion | 6 | 待补审 |  |  |  |  |
| 卡牌 | hydra | hydra_fanatical_devotion | 狂热的献身 | Fanatical Devotion | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | hydra | hydra_hail_hydra | 九头蛇万岁! | Hail Hydra! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | hydra | hydra_hour_of_destiny | 命运之时 | Hour of Destiny | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | hydra | hydra_reactivate_agents | 再次激活 | Reactivate Agents | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | hydra | hydra_secret_reserves | 秘密储备 | Secret Reserves | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | hydra | hydra_two_more_shall_take_its_place | 取而代之 | Two More Shall Take Its Place | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | kree | kree_supreme_intelligence | 至高智慧 | Supreme Intelligence | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | kree | kree_minn_erva | 敏-尔瓦博士 | Minn-Erva | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | kree | kree_ronan_the_accuser | 指控者罗南 | Ronan the Accuser | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | kree | kree_kree_sentry | 克里人哨兵 | Kree Sentry | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | kree | kree_battle_rage | 战斗怒吼 | Battle Rage | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | kree | kree_call_for_backup | 呼叫支援 | Call for Backup | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kree | kree_it_begins | 开始了 | It Begins | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kree | kree_prepare_to_engage | 准备作战 | Prepare to Engage | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kree | kree_proven_methods | 成熟的方法 | Proven Methods | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kree | kree_relentless_attack | 无情攻击 | Relentless Attack | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kree | kree_righteous_fury | 正义之怒 | Righteous Fury | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | kree | kree_speed_up | 加速 | Speed Up | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil | masters_of_evil_baron_zemo | 泽莫男爵 | Baron Zemo | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil | masters_of_evil_ulysses_klaw | 克劳 | Ulysses Klaw | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil | masters_of_evil_black_mamba | 黑曼巴 | Black Mamba | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil | masters_of_evil_absorbing_man | 吸收人 | Absorbing Man | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil | masters_of_evil_a_portent_of_doom | 厄运之兆 | A Portent of Doom | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil | masters_of_evil_acceptable_losses | 可接受的损失 | Acceptable Losses | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil | masters_of_evil_ball_and_chain | 链球 | Ball and Chain | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil | masters_of_evil_convergence | 汇聚 | Convergence | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil | masters_of_evil_gain_the_upper_hand | 取得优势 | Gain the Upper Hand | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil | masters_of_evil_indestructible_form | 坚不可摧的形态 | Indestructible Form | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil | masters_of_evil_sonic_shockwave | 音速冲击波 | Sonic Shockwave | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil | masters_of_evil_world_domination | 统治世界 | World Domination | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six | sinister_six_doctor_octopus | 章鱼博士 | Doctor Octopus | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six | sinister_six_mysterio | 神秘客 | Mysterio | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six | sinister_six_green_goblin | 绿魔 | Green Goblin | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six | sinister_six_vulture | 秃鹫 | Vulture | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six | sinister_six_electro | 电王 | Electro | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six | sinister_six_sandman | 沙人 | Sandman | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six | sinister_six_ambush | 伏击 | Ambush | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six | sinister_six_cover_the_exits | 隐藏出口 | Cover the Exits | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six | sinister_six_incite_panic | 煽动恐慌 | Incite Panic | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six | sinister_six_move_the_goods | 移动货物 | Move the Goods | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six | sinister_six_my_master_plan | 我的总计划 | My Master Plan | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six | sinister_six_pressure_from_all_sides | 四面楚歌 | Pressure from All Sides | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six | sinister_six_reroute_the_power | 改变力量 | Reroute the Power | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six | sinister_six_witness_our_superiority | 见证我们的优势 | Witness Our Superiority | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | avengers_pod | avengers_black_widow_pod | 黑寡妇 | Black Widow | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | avengers_pod | avengers_captain_america_pod | 美国队长 | Captain America | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | avengers_pod | avengers_hawkeye_pod | 鹰眼 | Hawkeye | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | avengers_pod | avengers_hulk_pod | 浩克 | Hulk | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | avengers_pod | avengers_iron_man_pod | 钢铁侠 | Iron Man | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | avengers_pod | avengers_thor_pod | 索尔 | Thor | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | avengers_pod | avengers_assemble_pod | 复仇者集结 | Avengers Assemble | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | avengers_pod | avengers_caps_shield_pod | 美队的盾牌 | Cap's Shield | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | avengers_pod | avengers_hawkeyes_arrows_pod | 鹰眼箭 | Hawkeye's Arrows | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | avengers_pod | avengers_hulk_smash_pod | 浩克冲击 | Hulk Smash | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | avengers_pod | avengers_jarvis_pod | J.A.R.V.I.S. | J.A.R.V.I.S. | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | avengers_pod | avengers_mjolnir_pod | 雷神锤 | Mjolnir | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | avengers_pod | avengers_modular_tech_pod | 模块化技术 | Modular Tech | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | avengers_pod | avengers_repulsor_boots_pod | 斥力靴 | Repulsor Boots | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | avengers_pod | avengers_strategize_pod | 战略部署 | Strategize | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | avengers_pod | avengers_tactical_advantage_pod | 战术优势 | Tactical Advantage | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | avengers_pod | avengers_thunder_and_lightning_pod | 雷霆闪电 | Thunder and Lightning | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | avengers_pod | avengers_widows_bite_pod | 蜘蛛之吻 | Widow's Bite | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | shield_pod | shield_nick_fury_pod | 尼克-弗瑞 | Nick Fury | minion | 1 | 补审完成 | 原文：`You may play an extra character here.`；来源：[Smash Up: Marvel POD 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地 POD 卡文：`public/locales/en/game-smashup.json:10262-10265` | `src/games/smashup/domain/variantBindings.ts:125` 声明能力共享；`src/games/smashup/domain/abilityRegistry.ts:338-355` 将基础能力定义注册为 `_pod` 别名 | 基础能力行为 `src/games/smashup/__tests__/abilities/marvel.test.ts:114-183`；POD 共享能力合同 `:96-110`；12 张 POD 卡的图集/索引/静态资源合同 `src/games/smashup/__tests__/marvelPodResourceContract.test.ts:40-46` | 未发现缺口；POD 原文与基础版一致，生成别名指向同一已验证能力。 |
| 卡牌 | shield_pod | shield_maria_hill_pod | 玛丽亚·希尔 | Maria Hill | minion | 2 | 补审完成 | 原文：`Ongoing: After you play another character here, this character gains +1 power until the end of the turn.`；来源：[Smash Up: Marvel POD 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地 POD 卡文：`public/locales/en/game-smashup.json:10266-10269` | `src/games/smashup/domain/variantBindings.ts:125` 声明共享；生成的 POD 触发别名调用 `src/games/smashup/abilities/marvel.ts:1595-1606,1707-1711` | `src/games/smashup/__tests__/abilities/marvel.test.ts:347-473`：基础版多次己方触发、对手不触发，另验证 Maria Hill POD 运行时触发；POD 资源合同 `src/games/smashup/__tests__/marvelPodResourceContract.test.ts:40-46` | 未发现缺口；POD 触发沿用基础卡效果，并在运行时回归中实际加到 POD Maria Hill。 |
| 卡牌 | shield_pod | shield_phil_coulson_pod | 菲尔·科尔森 | Phil Coulson | minion | 3 | 补审完成 | 原文：`You may play an extra character of power 2 or less here.`；来源：[Smash Up: Marvel POD 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地 POD 卡文：`public/locales/en/game-smashup.json:10270-10273` | `src/games/smashup/domain/variantBindings.ts:125`、`src/games/smashup/domain/abilityRegistry.ts:338-355`：共享基础卡额度能力 | 基础能力边界 `src/games/smashup/__tests__/abilities/marvel.test.ts:114-183`；POD 合同 `:96-110`；资源合同 `src/games/smashup/__tests__/marvelPodResourceContract.test.ts:40-46` | 未发现缺口；POD 文本、卡面/数量与基础版能力别名一致。 |
| 卡牌 | shield_pod | shield_agent_pod | 神盾局探员 | S.H.I.E.L.D. Agent | minion | 4 | 补审完成 | 原文：`Ongoing: If another of your characters is here, this character gains +1 power.`；来源：[Smash Up: Marvel POD 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地 POD 卡文：`public/locales/en/game-smashup.json:10274-10277` | `src/games/smashup/domain/variantBindings.ts:125` 声明力量修正共享；`src/games/smashup/abilities/ongoing_modifiers.ts:840-846` 用运行时家族 ID 匹配基础/POD 卡 | `src/games/smashup/__tests__/abilities/marvel.test.ts:347-473`：POD Agent 与 POD 同伴共基地实际得到 +1；所有者与控制者交叉用例验证按控制关系；资源合同 `src/games/smashup/__tests__/marvelPodResourceContract.test.ts:40-46` | 未发现缺口；POD 身份可匹配共享持续力量修正。 |
| 卡牌 | shield_pod | shield_entry_point_pod | 进入点 | Entry Point | action | 2 | 补审完成 | 原文：`Play an extra character.`；来源：[Smash Up: Marvel POD 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地 POD 卡文：`public/locales/en/game-smashup.json:10278-10282` | `src/games/smashup/domain/variantBindings.ts:125`、`src/games/smashup/domain/abilityRegistry.ts:338-355`：共享基础卡额外角色能力 | 基础能力 `src/games/smashup/__tests__/abilities/marvel.test.ts:114-183`；POD 合同 `:96-110`；POD 图集/静态资源 `src/games/smashup/__tests__/marvelPodResourceContract.test.ts:40-46` | 未发现缺口；POD 能力保持无基地/力量限制。 |
| 卡牌 | shield_pod | shield_mission_debriefing_pod | 任务汇报 | Mission Debriefing | action | 1 | 补审完成 | 原文：`Choose a base. Draw a card for each of your characters there.`；来源：[Smash Up: Marvel POD 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地 POD 卡文：`public/locales/en/game-smashup.json:10283-10287` | `src/games/smashup/domain/variantBindings.ts:125`、`src/games/smashup/domain/abilityRegistry.ts:338-355`：共享基础卡抽牌逻辑 | 基础效果按控制者计数 `src/games/smashup/__tests__/abilities/marvel.test.ts:294-345`；POD 能力合同 `:96-110`；资源合同 `src/games/smashup/__tests__/marvelPodResourceContract.test.ts:40-46` | 未发现缺口；POD 抽牌数继承基础卡按目标基地控制角色计数。 |
| 卡牌 | shield_pod | shield_proving_ground_pod | 试验场 | Proving Ground | action | 1 | 补审完成 | 原文：`Base artifact. Talent: Play a character of power 3 or less here as an extra character.`；来源：[Smash Up: Marvel POD 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地 POD 卡文：`public/locales/en/game-smashup.json:10288-10292` | `src/games/smashup/domain/variantBindings.ts:125`、`src/games/smashup/domain/abilityRegistry.ts:338-355`：共享基础卡基地天赋额度 | 基础效果 `src/games/smashup/__tests__/abilities/marvel.test.ts:114-183`；POD 能力合同 `:96-110`；资源合同 `src/games/smashup/__tests__/marvelPodResourceContract.test.ts:40-46` | 未发现缺口；POD 天赋继承基地限制和 ≤3 力量上限。 |
| 卡牌 | shield_pod | shield_reassignment_pod | 调任 | Reassignment | action | 1 | 补审完成 | 原文：`Choose a base. Move up to two of your characters from other bases to here.`；来源：[Smash Up: Marvel POD 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地 POD 卡文：`public/locales/en/game-smashup.json:10293-10297` | `src/games/smashup/domain/variantBindings.ts:125`、`src/games/smashup/domain/abilityRegistry.ts:338-355`：共享基础卡选择和移动实现 | 基础版两名角色移动 `src/games/smashup/__tests__/abilities/marvel.test.ts:186-228`；POD 合同 `:96-110`；资源合同 `src/games/smashup/__tests__/marvelPodResourceContract.test.ts:40-46` | 未发现缺口；POD 保留至多两名、仅其他基地己方角色的限制。 |
| 卡牌 | shield_pod | shield_rescue_mission_pod | 救援任务 | Rescue Mission | action | 1 | 补审完成 | 原文：`Special: After a base scores, shuffle all of your characters there into their owners' decks, then draw a card.`；来源：[Smash Up: Marvel POD 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地 POD 卡文：`public/locales/en/game-smashup.json:10298-10302` | `src/games/smashup/domain/variantBindings.ts:125`、`src/games/smashup/domain/abilityRegistry.ts:338-355`：POD 使用修复后的共享 Rescue Mission 消费逻辑 | `src/games/smashup/__tests__/abilities/marvel.test.ts:474-543`：POD 变体实际发出按所有者洗牌事件；POD 资源合同 `src/games/smashup/__tests__/marvelPodResourceContract.test.ts:40-46` | 修复同基础版；POD 不再把角色置顶，角色分归属洗牌后继续抽牌。 |
| 卡牌 | shield_pod | shield_superior_firepower_pod | 强大的火力 | Superior Firepower | action | 1 | 补审完成 | 原文：`Destroy a base artifact or a character of power 3 or less.`；来源：[Smash Up: Marvel POD 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地 POD 卡文：`public/locales/en/game-smashup.json:10303-10307` | `src/games/smashup/domain/variantBindings.ts:125`、`src/games/smashup/domain/abilityRegistry.ts:338-355`：共享基础卡合法目标筛选与摧毁校验 | 基础版力量 2/3/5 和基地神器用例 `src/games/smashup/__tests__/abilities/marvel.test.ts:230-292`；POD 合同 `:96-110`；资源合同 `src/games/smashup/__tests__/marvelPodResourceContract.test.ts:40-46` | 未发现缺口；POD 沿用力量 3 边界和基地神器目标。 |
| 卡牌 | shield_pod | shield_troop_drop_pod | 空投部队 | Troop Drop | action | 2 | 补审完成 | 原文：`Play an extra character of power 3 or less.`；来源：[Smash Up: Marvel POD 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地 POD 卡文：`public/locales/en/game-smashup.json:10308-10312` | `src/games/smashup/domain/variantBindings.ts:125`、`src/games/smashup/domain/abilityRegistry.ts:338-355`：共享基础卡全局额度能力 | 基础版额度 `src/games/smashup/__tests__/abilities/marvel.test.ts:114-183`；POD 合同 `:96-110`；资源合同 `src/games/smashup/__tests__/marvelPodResourceContract.test.ts:40-46` | 未发现缺口；POD 额度力量上限为 3 且无基地限制。 |
| 卡牌 | shield_pod | shield_together_pod | 并肩作战 | Together | action | 1 | 补审完成 | 原文：`Each character you currently have in play gains +1 power until the end of the turn.`；来源：[Smash Up: Marvel POD 规则书](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf)；本地 POD 卡文：`public/locales/en/game-smashup.json:10313-10317` | `src/games/smashup/domain/variantBindings.ts:125`、`src/games/smashup/domain/abilityRegistry.ts:338-355`：共享基础卡当前角色临时加力 | 基础版控制者角色结果 `src/games/smashup/__tests__/abilities/marvel.test.ts:347-376`；POD 合同 `:96-110`；资源合同 `src/games/smashup/__tests__/marvelPodResourceContract.test.ts:40-46` | 未发现缺口；POD 只增强结算时玩家控制的在场角色。 |
| 卡牌 | spider_verse_pod | spider_verse_spider_man_pod | 蜘蛛侠 | Spider-Man | minion | 1 | 补审完成 | 原文：`Ongoing: After you play a card with a special ability, this character gains +1 power until the end of the turn.`；本地英文 POD 卡文 `public/locales/en/game-smashup.json:10319-10322`；规则核对：[Marvel 规则书 p.11-12](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf) | POD profile `variantBindings.ts:126` 对 ability/trigger 表面沿用主版；`abilities/index.ts:253-257` 注册自动 POD 别名，最终仍消费 `marvel.ts:1705-1720,1791-1800` | 主版语义用例 `marvel.test.ts:958-1036` 覆盖行动与特殊角色两种触发；POD 独立身份和槽位由 `marvelPodResourceContract.test.ts:151-170` 验证 | 未发现 POD 差异；卡文、数量与主版相同，无 family override，引用共享触发实现。 |
| 卡牌 | spider_verse_pod | spider_verse_ghost_spider_pod | 幽灵蜘蛛侠 | Ghost-Spider | minion | 2 | 补审完成 | 原文：`Look at the top three cards of your deck, draw one of them, then return the rest to the top and/or bottom of your deck in any order.`；本地英文 POD 卡文 `public/locales/en/game-smashup.json:10323-10326` | Spider-Verse POD profile `variantBindings.ts:126` 的 ability/interaction surface 共享；别名注册见 `abilities/index.ts:253-257`，消费同一 `marvel.ts:1445-1480,1529-1531` | 主版选择/抽取/顶底排序最终状态 `marvel.test.ts:754-842`；POD 数据身份/图集槽 `marvelPodResourceContract.test.ts:151-170` | 未发现 POD 差异；卡面规则与计数和主版一致，运行规则由同一共享能力入口消费。 |
| 卡牌 | spider_verse_pod | spider_verse_miles_morales_pod | 迈尔斯·莫拉莱斯 | Miles Morales | minion | 3 | 补审完成 | 原文：`Special: Before a base scores, if you have a character there, you may play this character there and give it -1 power until the end of the turn.`；本地英文 POD 卡文 `public/locales/en/game-smashup.json:10327-10330`；官方资格裁定：[Marvel 规则书 p.11](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf) | POD 静态定义 `data/factions/spider_verse_pod.ts:10` 带己控角色资格；候选与命令共用 `domain/utils.ts:262-288,307-322`、`commands.ts:495-525`；能力由 `marvel.ts:1508-1527` 别名执行 | `spider-verse-search-special.test.ts:298-360` 对基础版与 POD 都真实运行 PLAY_MINION：敌方角色单独在场时拒绝，有己控角色时打出并加 -1 | Finding 修复：此前只校验响应时机；POD 同步补上己控角色资格并由 UI 候选/命令一致过滤。 |
| 卡牌 | spider_verse_pod | spider_verse_spider_man_2099_pod | 蜘蛛侠2099 | Spider-Man 2099 | minion | 4 | 补审完成 | 原文：`Ongoing: This character cannot be destroyed by other players' cards.`；本地英文 POD 卡文 `public/locales/en/game-smashup.json:10331-10334` | ability profile `variantBindings.ts:126`、`registerPodAbilityAliases` `abilityRegistry.ts:338-355` 将 destroy protection 接到 `marvel.ts:1801-1804` | 主版控制者/对手保护谓词 `marvel.test.ts:575-726`；POD 独立卡身份及 slot `marvelPodResourceContract.test.ts:151-170` | 未发现 POD 差异；相同规则按控制者区分来源玩家，POD 只替换卡身份和资源槽。 |
| 卡牌 | spider_verse_pod | spider_verse_great_responsibility_pod | …责任越大 | ...Comes Great Responsibility | action | 1 | 补审完成 | 原文：`Play an extra character. Special: Before a base where you have a character scores, you may play it. Play an extra character here; it gets -1 power until the end of the turn.`；本地英文 POD 卡文 `public/locales/en/game-smashup.json:10335-10339`；官方 Special 裁定：[Marvel 规则书 p.11](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf) | `data/factions/spider_verse_pod.ts:12` 注册计分前 hand Special；profile `variantBindings.ts:126` 共享能力，最终执行 `marvel.ts:1493-1505,1775-1779` | 主版完整资格/目标/额外角色链 `spider-verse-search-special.test.ts:219-297`；POD 独立身份/图集槽 `marvelPodResourceContract.test.ts:151-170` | Finding 修复并适用于 POD：计分前 Special 入口和己控角色条件现与主版相同，额外角色最后获得 -1。 |
| 卡牌 | spider_verse_pod | spider_verse_spider_reflexes_pod | 蜘蛛反应 | Spider Reflexes | action | 1 | 补审完成 | 原文：`Look at the top three cards of your deck, draw one of them, then put the rest on the top and/or bottom of your deck in any order. You may play an extra spell.`；本地英文 POD 卡文 `public/locales/en/game-smashup.json:10340-10344` | `variantBindings.ts:126` 共享 ability/interaction；`abilities/index.ts:253-257` 注册 POD 别名，最终消费 `marvel.ts:1445-1489` | 主版抽牌、余牌顶底排序和额外行动额度事件 `marvel.test.ts:754-813`；POD ID/atlas slot `marvelPodResourceContract.test.ts:151-170` | 未发现 POD 差异；POD 卡文与静态额度和主版一致。 |
| 卡牌 | spider_verse_pod | spider_verse_spider_sense_pod | 蜘蛛感应 | Spider-Sense | action | 1 | 补审完成 | 原文：`Draw two cards. Special: You may play this after a base where you have a character scores.`；本地英文 POD 卡文 `public/locales/en/game-smashup.json:10345-10349`；计分窗口顺序见 [Marvel 规则书 p.7](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf) | `data/factions/spider_verse_pod.ts:14` 声明 afterScoring 手牌入口；profile `variantBindings.ts:126` 共享能力，执行/资格检查在 `marvel.ts:1441,1782-1786` | `spider-verse-search-special.test.ts:362-423` 对基础版和 POD 都真实 ACTIVATE_SPECIAL：无己控角色拒绝，合法响应抽 2；POD资源合同 `marvelPodResourceContract.test.ts:151-170` | Finding 修复并适用于 POD：补 hand Special 接入口与计分基地己控角色资格；效果最终抽 2。 |
| 卡牌 | spider_verse_pod | spider_verse_bond_pod | 蜘蛛侠-平行宇宙 | Spider-Verse Bond | action | 1 | 补审完成 | 原文：`Character attachment. Ongoing: This character gains +1 power for each of your other characters here.`；本地英文 POD 卡文 `public/locales/en/game-smashup.json:10350-10354` | `variantBindings.ts:126` 共享 powerModifier；`registerPodPowerModifierAliases` `ongoingModifiers.ts:772-800` 绑定 POD，消费 `ongoing_modifiers.ts:847-859` | 主版同基地他控己方角色加 +1、跨基地不计 `marvel.test.ts:727-752`；POD身份/槽位 `marvelPodResourceContract.test.ts:151-170` | 未发现 POD 差异；仅 POD ID/图集槽不同，力量修正流程和主版共享。 |
| 卡牌 | spider_verse_pod | spider_verse_view_from_above_pod | 高处不胜寒 | The View From Above | action | 2 | 补审完成 | 原文：`Say "character" or "spell". Reveal cards from the top of your deck until you reveal a card of that type, then draw it. Shuffle the rest back into your deck.`；本地英文 POD 卡文 `public/locales/en/game-smashup.json:10355-10359`；规则裁定：[Marvel 规则书 p.11](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf) | POD ability alias 经 `variantBindings.ts:126`、`abilities/index.ts:253-257` 复用 `marvel.ts:1080-1120,1533-1540` 和 `domain/abilityHelpers.ts` | 主版覆盖命中后全余牌混洗、开局空牌库洗弃牌、搜索中耗尽停止 `spider-verse-search-special.test.ts:91-168`；POD数据/图集合同 `marvelPodResourceContract.test.ts:151-170` | Finding 修复并适用于 POD：余牌洗回集合与牌库耗尽裁定已正确，POD 规则未分叉。 |
| 卡牌 | spider_verse_pod | spider_verse_webbed_up_pod | 束缚 | Webbed Up | action | 1 | 补审完成 | 原文：`Character attachment. Ongoing: This character gets -2 power and then its ability is canceled.`；本地英文 POD 卡文 `public/locales/en/game-smashup.json:10360-10364`；官方澄清不取消其他附件能力见 [Marvel 规则书 p.11](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf) | POD profile 的 ongoing/powerModifier surface 共享；`ongoingModifiers.ts:772-800`、`ongoing_modifiers.ts:861-868` 和 `marvel.ts:1734-1750,1790` 执行 | 主版目标减 2 并被压制、邻近/未附着角色不受影响 `marvel.test.ts:727-752`；POD身份/slot `marvelPodResourceContract.test.ts:151-170` | 未发现 POD 差异；目标力量与能力压制共享主版实现。 |
| 卡牌 | spider_verse_pod | spider_verse_with_great_power_pod | 能力越大… | With Great Power... | action | 2 | 补审完成 | 原文：`A character gains +3 power until the end of the turn. Special: Before a base scores, you may play this card. A character here gains +2 power instead of +3.`；本地英文 POD 卡文 `public/locales/en/game-smashup.json:10365-10369`；官方 Special 裁定：[Marvel 规则书 p.11](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf) | POD 静态 `data/factions/spider_verse_pod.ts:18` 注册 hand Special；profile `variantBindings.ts:126` 共享 `marvel.ts:1416-1438,1788-1789` | 主版普通+3、Special+2且只选计分基地角色 `marvel.test.ts:575-726`；真实牌桌脚本 `e2e/smashup/smashup-marvel-wave-one-four-factions.e2e.ts:399-513`；POD身份/slot `marvelPodResourceContract.test.ts:151-170` | Finding 修复并适用于 POD：响应入口接线已注册，目标基地与加力数值和主版一致。 |
| 卡牌 | spider_verse_pod | spider_verse_friendly_neighborhood_hero_pod | 你的好邻居英雄 | Your Friendly Neighborhood Hero | action | 1 | 补审完成 | 原文：`Special: After a base scores, put one of your characters there on top of its owner's deck.`；本地英文 POD 卡文 `public/locales/en/game-smashup.json:10370-10374`；“your/there/owner”核对见 [Marvel 规则书 p.8,12](https://fgbradleys.com/wp-content/uploads/Smash-Up-Marvel-Rulebook.pdf) | POD profile `variantBindings.ts:126` 共享 hand Special 与 prompt；执行消费 `marvel.ts:1028-1074,1501-1506,1639-1651,1771-1774` | 主版交互选择与被控制但由对手拥有的角色回其真正所有者牌库顶 `spider-verse-search-special.test.ts:169-217`；POD身份/slot `marvelPodResourceContract.test.ts:151-170` | Finding 修复并适用于 POD：旧的默认首目标已替换为玩家选目标；限定计分基地/己控角色并归还真实所有者牌库顶。 |
| 卡牌 | ultimates_pod | ultimates_captain_marvel_pod | 惊奇队长 | Captain Marvel | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | ultimates_pod | ultimates_spectrum_pod | 光谱 | Spectrum | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | ultimates_pod | ultimates_america_chavez_pod | 美国小姐 | America Chavez | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | ultimates_pod | ultimates_blue_marvel_pod | 蓝奇 | Blue Marvel | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | ultimates_pod | ultimates_aid_from_allies_pod | 盟国的援助 | Aid from Allies | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ultimates_pod | ultimates_coordinated_attack_pod | 协同攻击 | Coordinated Attack | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ultimates_pod | ultimates_cosmic_knowledge_pod | 宇宙知识 | Cosmic Knowledge | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ultimates_pod | ultimates_first_to_arrive_pod | 最先到达 | First to Arrive | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | ultimates_pod | ultimates_heroic_landing_pod | 英雄登场 | Heroic Landing | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ultimates_pod | ultimates_lift_and_carry_pod | 搬运 | Lift and Carry | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ultimates_pod | ultimates_power_and_speed_pod | 力量与速度 | Power and Speed | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | ultimates_pod | ultimates_scramble_pod | 争夺 | Scramble | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | hydra_pod | hydra_red_skull_pod | 红骷髅 | Red Skull | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | hydra_pod | hydra_baron_strucker_pod | 斯特拉克男爵 | Baron Strucker | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | hydra_pod | hydra_madame_hydra_pod | 蝰蛇 | Madame Hydra | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | hydra_pod | hydra_arnim_zola_pod | 阿尼姆·佐拉 | Arnim Zola | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | hydra_pod | hydra_hydra_agent_pod | 九头蛇特工 | Hydra Agent | minion | 6 | 待补审 |  |  |  |  |
| 卡牌 | hydra_pod | hydra_fanatical_devotion_pod | 狂热的献身 | Fanatical Devotion | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | hydra_pod | hydra_hail_hydra_pod | 九头蛇万岁! | Hail Hydra! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | hydra_pod | hydra_hour_of_destiny_pod | 命运之时 | Hour of Destiny | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | hydra_pod | hydra_reactivate_agents_pod | 再次激活 | Reactivate Agents | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | hydra_pod | hydra_secret_reserves_pod | 秘密储备 | Secret Reserves | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | hydra_pod | hydra_two_more_shall_take_its_place_pod | 取而代之 | Two More Shall Take Its Place | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | kree_pod | kree_supreme_intelligence_pod | 至高智慧 | Supreme Intelligence | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | kree_pod | kree_minn_erva_pod | 敏-尔瓦博士 | Minn-Erva | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | kree_pod | kree_ronan_the_accuser_pod | 指控者罗南 | Ronan the Accuser | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | kree_pod | kree_kree_sentry_pod | 克里人哨兵 | Kree Sentry | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | kree_pod | kree_battle_rage_pod | 战斗怒吼 | Battle Rage | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | kree_pod | kree_call_for_backup_pod | 呼叫支援 | Call for Backup | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kree_pod | kree_it_begins_pod | 开始了 | It Begins | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kree_pod | kree_prepare_to_engage_pod | 准备作战 | Prepare to Engage | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kree_pod | kree_proven_methods_pod | 成熟的方法 | Proven Methods | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kree_pod | kree_relentless_attack_pod | 无情攻击 | Relentless Attack | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kree_pod | kree_righteous_fury_pod | 正义之怒 | Righteous Fury | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | kree_pod | kree_speed_up_pod | 加速 | Speed Up | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil_pod | masters_of_evil_baron_zemo_pod | 泽莫男爵 | Baron Zemo | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil_pod | masters_of_evil_ulysses_klaw_pod | 克劳 | Ulysses Klaw | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil_pod | masters_of_evil_black_mamba_pod | 黑曼巴 | Black Mamba | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil_pod | masters_of_evil_absorbing_man_pod | 吸收人 | Absorbing Man | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil_pod | masters_of_evil_a_portent_of_doom_pod | 厄运之兆 | A Portent of Doom | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil_pod | masters_of_evil_acceptable_losses_pod | 可接受的损失 | Acceptable Losses | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil_pod | masters_of_evil_ball_and_chain_pod | 链球 | Ball and Chain | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil_pod | masters_of_evil_convergence_pod | 汇聚 | Convergence | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil_pod | masters_of_evil_gain_the_upper_hand_pod | 取得优势 | Gain the Upper Hand | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil_pod | masters_of_evil_indestructible_form_pod | 坚不可摧的形态 | Indestructible Form | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil_pod | masters_of_evil_sonic_shockwave_pod | 音速冲击波 | Sonic Shockwave | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | masters_of_evil_pod | masters_of_evil_world_domination_pod | 统治世界 | World Domination | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six_pod | sinister_six_doctor_octopus_pod | 章鱼博士 | Doctor Octopus | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six_pod | sinister_six_mysterio_pod | 神秘客 | Mysterio | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six_pod | sinister_six_green_goblin_pod | 绿魔 | Green Goblin | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six_pod | sinister_six_vulture_pod | 秃鹫 | Vulture | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six_pod | sinister_six_electro_pod | 电王 | Electro | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six_pod | sinister_six_sandman_pod | 沙人 | Sandman | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six_pod | sinister_six_ambush_pod | 伏击 | Ambush | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six_pod | sinister_six_cover_the_exits_pod | 隐藏出口 | Cover the Exits | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six_pod | sinister_six_incite_panic_pod | 煽动恐慌 | Incite Panic | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six_pod | sinister_six_move_the_goods_pod | 移动货物 | Move the Goods | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six_pod | sinister_six_my_master_plan_pod | 我的总计划 | My Master Plan | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six_pod | sinister_six_pressure_from_all_sides_pod | 四面楚歌 | Pressure from All Sides | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six_pod | sinister_six_reroute_the_power_pod | 改变力量 | Reroute the Power | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | sinister_six_pod | sinister_six_witness_our_superiority_pod | 见证我们的优势 | Witness Our Superiority | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | aladdin | aladdin_carpet | 魔毯 | Carpet | minion | 1 | 补审完成 | 原文：`Talent: Move this character and up to two of your other characters here to another base.`；本地英文卡文 `public/locales/en/game-smashup.json:10852-10854` | `src/games/smashup/abilities/aladdin.ts:462-494`：选择目的基地和至多两个己方同行角色 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:468-520`：实际选择目的地与同行角色，未选角色留在原基地 | 未发现缺口；移动目标和数量受原文约束。 |
| 卡牌 | aladdin | aladdin_palace_guard | 王宫守卫 | Palace Guard | minion | 4 | 补审完成 | 原文：`Talent: Discard an action to place a +1 power counter on each of your Palace Guards here.`；本地英文卡文 `public/locales/en/game-smashup.json:10856-10858` | `src/games/smashup/abilities/aladdin.ts:274-314,427-432`：选择弃掉的行动，再为此处己方每个王宫守卫加指示物 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:569-611`：费用弃入弃牌堆，两名己方王宫守卫均得到指示物 | 未发现缺口；作用范围是此处己方所有王宫守卫。 |
| 卡牌 | aladdin | aladdin_abu | 阿布 | Abu | minion | 1 | 补审完成 | 原文：`Place an action from your discard pile on top of your deck.`；本地英文卡文 `public/locales/en/game-smashup.json:10860-10862` | `src/games/smashup/abilities/aladdin.ts:434-447`：从弃牌堆选行动并置于牌库顶 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:612-650`：选择第二张行动牌置顶，第一张仍留在弃牌堆 | 未发现缺口；目标选择和牌库顶位置均符合原文。 |
| 卡牌 | aladdin | aladdin_genie | 灯神 | Genie | minion | 1 | 补审完成 | 原文：`Talent: Search your deck and/or discard pile for a copy of Wish, reveal it, and place it into your hand. Shuffle your deck if you searched it.`；本地英文卡文 `public/locales/en/game-smashup.json:10864-10866` | `src/games/smashup/abilities/aladdin.ts:449-460`：从牌库或弃牌堆搜索 Wish；搜索牌库时处理洗牌 | `src/games/smashup/__tests__/abilities/aladdin-supplemental-object-coverage.test.ts:32-70`：可选牌库或弃牌堆副本，牌库 Wish 进手牌，弃牌副本留在弃牌堆 | 未发现缺口；增加直接选择与进入手牌的行为覆盖。 |
| 卡牌 | aladdin | aladdin_rajah | 拉贾 | Rajah | minion | 1 | 补审完成 | 原文：`Talent: Discard an action to give this character +2 power until the end of the turn. Special: Before this base scores, you may use this character’s talent.`；本地英文卡文 `public/locales/en/game-smashup.json:10868-10870` | `src/games/smashup/abilities/aladdin.ts:421-425,1473-1475`：天赋与计分前 Special 共用弃行动费用和 +2 临时力量效果 | `src/games/smashup/__tests__/abilities/aladdin-supplemental-object-coverage.test.ts:107-144`：选择弃掉行动后 Rajah 获得 +2；同时断言 Special 注册 | 未发现缺口；计分前入口复用同一天赋效果。 |
| 卡牌 | aladdin | aladdin_jasmine | 茉莉公主 | Jasmine | minion | 1 | 补审完成 | 原文：`Talent: Discard an action to play an extra action.`；本地英文卡文 `public/locales/en/game-smashup.json:10872-10874` | `src/games/smashup/abilities/aladdin.ts:417-419`：选择弃掉行动并授予额外行动额度 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:521-568`：从两张行动中选择费用并获得额外行动额度 | 未发现缺口；费用与额外行动均有直接断言。 |
| 卡牌 | aladdin | aladdin_aladdin | 阿拉丁 | Aladdin | minion | 1 | 补审完成 | 原文：`Search your deck and/or discard pile for The Lamp, reveal it, and draw it. Shuffle your deck if you searched it. Talent: Reveal cards from your deck until you reveal an action. Draw it and shuffle the rest into your deck.`；本地英文卡文 `public/locales/en/game-smashup.json:10876-10878` | `src/games/smashup/abilities/aladdin.ts:388-415`、`src/games/smashup/domain/disney_shared.ts`：入场搜神灯；天赋仅在开始翻牌前牌库为空时洗弃牌，中途耗尽停止 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:217-329`：选择牌库/弃牌堆神灯；覆盖开始前牌库为空与翻牌中耗尽两种情况 | Finding：通用翻牌逻辑原会在过程中再次洗入弃牌。现限制为开始翻牌前可洗一次，耗尽后停止，符合 Disney 裁定。 |
| 卡牌 | aladdin | aladdin_a_friend_like_me | 我的朋友喜欢我 | A Friend Like Me | action | 2 | 补审完成 | 原文：`Reveal the top four cards of your deck. Draw all actions and shuffle the rest into your deck.`；本地英文卡文 `public/locales/en/game-smashup.json:10880-10882` | `src/games/smashup/abilities/aladdin.ts:694-704`、`src/games/smashup/abilities/disney_shared.ts`：翻开四张，只抽其中行动，其余牌洗回 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:330-360`：第四张以下行动不抽，前四张行动抽取且其余牌洗回 | 未发现缺口；翻牌数量、抽取类型和余牌处理均有断言。 |
| 卡牌 | aladdin | aladdin_cave_of_wonders | 奇迹之洞 | Cave of Wonders | action | 1 | 补审完成 | 原文：`Place an action from your discard pile into your hand.`；本地英文卡文 `public/locales/en/game-smashup.json:10884-10886` | `src/games/smashup/abilities/aladdin.ts:803-810`：从弃牌堆选择行动回手 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:651-685`：选择指定弃牌行动入手；无交互目标时不擅自拿牌 | 未发现缺口；目标与返回区域符合原文。 |
| 卡牌 | aladdin | aladdin_jafar | 贾方 | Jafar | action | 1 | 补审完成 | 原文：`Each other player discards an action from their hand or reveals their hand to show it has no actions. You may play one of the discarded actions or an action from your hand as an extra action.`；本地英文卡文 `public/locales/en/game-smashup.json:10888-10890` | `src/games/smashup/abilities/aladdin.ts:870-1018`：逐名对手处理弃牌或展示，再由贾方控制者选弃掉的行动或己方手牌行动 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:385-467`：两名对手分别处理，发动者选定第二名玩家弃掉的行动获得指定额外行动 | 未发现缺口；对手选择与出牌者选择分开执行。 |
| 卡牌 | aladdin | aladdin_magic_carpet_ride | 乘坐魔毯 | Magic Carpet Ride | action | 1 | 补审完成 | 原文：`Search your deck, hand, and/or discard pile for Carpet, shuffle your deck if you searched it, and play Carpet as an extra character.`；本地英文卡文 `public/locales/en/game-smashup.json:10892-10894` | `src/games/smashup/abilities/aladdin.ts:1024-1047,1090-1167`：选择来源并为所选 Carpet 建立指定卡额外随从额度 | `src/games/smashup/__tests__/abilities/aladdin-supplemental-object-coverage.test.ts:146-210`：从牌库选 Carpet 后可额外打出，未被选中的阿布不能消耗该机会 | 未发现缺口；仅指定 Carpet 可用这次额外随从机会。 |
| 卡牌 | aladdin | aladdin_street_rat | 街头混混 | Street Rat | action | 1 | 补审完成 | 原文：`Play an action from another player’s discard pile as an extra action.`；本地英文卡文 `public/locales/en/game-smashup.json:10896-10898` | `src/games/smashup/abilities/aladdin.ts:1174-1192`：选择其他玩家弃牌堆行动、转交并授予该卡指定的额外行动 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:686-741`：选择对手弃牌堆第二张行动，所有权和剩余弃牌正确 | 未发现缺口；只提供其他玩家弃牌堆中的指定行动。 |
| 卡牌 | aladdin | aladdin_the_lamp | 神灯 | The Lamp | action | 1 | 补审完成 | 原文：`Search your deck and/or discard pile for Genie, reveal it and draw it. Shuffle your deck if you searched it. Place this card on the bottom of your deck.`；本地英文卡文 `public/locales/en/game-smashup.json:10900-10902` | `src/games/smashup/abilities/aladdin.ts:318-335,1195-1217`：选择并抽取 Genie；无 Genie 时仍把神灯置于真实所有者牌库底 | 正向搜牌 `src/games/smashup/__tests__/abilities/aladdin-supplemental-object-coverage.test.ts:72-105`；无 Genie 和由他人打出按所有者归还 `disney-factions-abilities.test.ts:361-384` | 未发现缺口；正向抽 Genie、牌库底位置及无目标回收都有覆盖。 |
| 卡牌 | aladdin | aladdin_wish | 许愿 | Wish | action | 3 | 补审完成 | 原文：`If you have Genie in play, choose one effect and place this card into the box: Play two extra non-Wish cards; Give a character +5 power until the end of the turn; Draw four cards.`；本地英文卡文 `public/locales/en/game-smashup.json:10904-10906`；Wiki intake contract 第 6 节标记规则文本 locked-via-wiki | `src/games/smashup/abilities/aladdin.ts:1264-1324`、`src/games/smashup/domain/commands.ts:830-835,1210-1217`、`src/games/smashup/domain/reduce.ts:2196-2205,2372-2381,3927-3945`：两张共用额外牌额度，限制排除 Wish，消费随从或行动后同步扣减另一侧额度 | `src/games/smashup/__tests__/abilities/aladdin-wish-extra-card-quota.test.ts:50-205`：两行动、两随从、混搭均限两张；第二张 Wish 与第三张牌被拒；+5 力量、抽四张和移出游戏均验证 | Finding：原实现把两张额外牌拆成一张随从和一张行动，限制组合且能再次打出 Wish。改为共用两张非 Wish 牌额度，并同步修正中英文提示。 |
| 基地 | aladdin | base_agrabah_bazaar | 阿格拉巴集市 | Agrabah Bazaar | base | 1 | 补审完成 | 原文：`On your turn, you may discard an action card to place up to two +1 power counters total on your characters here.`；本地英文基地文本 `public/locales/en/game-smashup.json:11085`；intake contract `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:132-136` 标记 wiki-comparison-only（原图未含基地牌面） | `src/games/smashup/abilities/aladdin.ts:1326-1454,1486-1491`：弃行动后选择此处己方角色、累计至多放两个指示物；注册为每回合一次 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:1516-1568`；`src/games/smashup/__tests__/abilities/active-base-on-your-turn-once-per-turn.test.ts:22-65`：实际 USE_BASE_ABILITY 第二次提交被拒 | Finding：原注册允许“On your turn”能力重复使用；现在本回合第二次命令被共享基地能力校验拒绝。 |
| 基地 | aladdin | base_sultans_palace | 苏丹皇宫 | Sultan’s Palace | base | 1 | 补审完成 | 原文：`After the first time you play a character here each turn, draw a card.`；本地英文基地文本 `public/locales/en/game-smashup.json:11076-11078`；intake contract `:132-137` 标记 wiki-comparison-only；规则澄清见 contract `:149-151`（全局每回合一次且可在其他玩家回合触发） | `src/games/smashup/abilities/aladdin.ts:1457-1494`：汇总所有玩家本回合在此基地打出的角色数，仅首次触发并由打牌玩家抽牌 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:1574-1646`：首次抽一张、同回合后续玩家不抽，并验证其他玩家回合的首次打出 | 未发现缺口；一次限制按基地和回合全局统计，触发玩家抽牌。 |
| 卡牌 | beauty_and_the_beast | beauty_and_the_beast_enchanted_objects | 魔法物品 | Enchanted Objects | minion | 6 | 补审完成 | 原文：`Special: After you discard this card from your hand, you may play it as an extra character. Use only one Enchanted Objects ability per turn.`；intake contract `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:90-106`；本地原文 `public/locales/en/game-smashup.json:10913-10916` | `src/games/smashup/abilities/beauty_and_the_beast.ts:734-754,985-992`：只响应来源 UID 确属本次手牌弃牌且本回合尚未用过的魔法物品 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:1771-1835,2020-2070`；补测 `beauty-and-the-beast-supplemental-object-coverage.test.ts:181-207`；迪士尼文件 48 项、补测文件 8 项通过 | Finding：修复已用后仍入队、结算为空的可选提示；同一回合已使用时在入队条件处过滤。 |
| 卡牌 | beauty_and_the_beast | beauty_and_the_beast_cogsworth | 葛士华 | Cogsworth | minion | 1 | 补审完成 | 原文：`Talent: Discard a card to play an extra action.`；intake contract `:90-106`；本地原文 `public/locales/en/game-smashup.json:10917-10920` | `src/games/smashup/abilities/beauty_and_the_beast.ts:284-291,577-585,922`：先由玩家选择弃牌，提交后授予额外行动额度 | `src/games/smashup/__tests__/abilities/beauty-and-the-beast-supplemental-object-coverage.test.ts:209-262`：选择的手牌 UID 进入弃牌堆并获得 Cogsworth 专属额外行动额度；迪士尼定向测试通过 | 未发现缺口；弃牌费用和额外行动分开确认。 |
| 卡牌 | beauty_and_the_beast | beauty_and_the_beast_lumiere | 卢米亚 | Lumiere | minion | 1 | 补审完成 | 原文：`Talent: Discard a card to play an extra character of power 3 or less here.`；intake contract `:90-106`；本地原文 `public/locales/en/game-smashup.json:10921-10924` | `src/games/smashup/abilities/beauty_and_the_beast.ts:292,587-595,923`：弃牌后发放限于当前基地且力量不高于 3 的额外随从额度 | `src/games/smashup/__tests__/abilities/beauty-and-the-beast-supplemental-object-coverage.test.ts:209-262`：验证额度的 `restrictToBase: 0` 与 `powerMax: 3`；迪士尼定向测试通过 | 未发现缺口；额外角色地点与力量上限均受限。 |
| 卡牌 | beauty_and_the_beast | beauty_and_the_beast_mrs_potts_and_chip | 茶煲太太和阿奇 | Mrs. Potts and Chip | minion | 1 | 补审完成 | 原文：`Talent: Discard a card to draw a card.`；intake contract `:90-106`；本地原文 `public/locales/en/game-smashup.json:10925-10928` | `src/games/smashup/abilities/beauty_and_the_beast.ts:294-295,597-603,924`：提交所选弃牌后抽 1 张 | `src/games/smashup/__tests__/abilities/beauty-and-the-beast-supplemental-object-coverage.test.ts:209-262`：弃牌 UID 与抽到牌 UID 分别断言；迪士尼定向测试通过 | 未发现缺口；卡牌抽牌不受回合手牌上限以外的限制。 |
| 卡牌 | beauty_and_the_beast | beauty_and_the_beast_beast | 野兽 | Beast | minion | 1 | 补审完成 | 原文：`If Belle is here, place a +1 power counter on it and on this card. Talent: Discard a card to place a +1 power counter on this card.`；intake contract `:90-106`；本地原文 `public/locales/en/game-smashup.json:10929-10932` | `src/games/smashup/abilities/beauty_and_the_beast.ts:425-432,537-568,925`：同基地任意控制者的贝儿有效名称或有效 Grimms’ Blessing 名称都满足在场条件；祝福若是唯一贝儿名称，只给野兽产生有效力量指示物事件 | `src/games/smashup/__tests__/abilities/beauty-and-the-beast-supplemental-object-coverage.test.ts:80-179`；原天赋弃牌覆盖 `disney-factions-abilities.test.ts:832-908` | Finding：旧逻辑按 `controller === playerId` 和原始 `defId` 限定同名随从。改为有效名称、POD 同名兼容、Grimms’ Blessing 名称投影及同基地任意控制者。 |
| 卡牌 | beauty_and_the_beast | beauty_and_the_beast_belle | 贝儿 | Belle | minion | 1 | 补审完成 | 原文：`If Beast is here, you may draw up to three cards. Talent: Draw a card, OR discard a card.`；intake contract `:90-106`；本地原文 `public/locales/en/game-smashup.json:10933-10936` | `src/games/smashup/abilities/beauty_and_the_beast.ts:425-478,920`：同基地任意控制者的野兽有效名称或有效 Grimms’ Blessing 名称开启 0 至牌库现量/3 的数量选择 | `src/games/smashup/__tests__/abilities/beauty-and-the-beast-supplemental-object-coverage.test.ts:39-155`；天赋选择原测试 `disney-factions-abilities.test.ts:778-830` | Finding：旧实现无选择地固定摸 3 张。改为可选择 0 到实际可摸上限；并修复对手控制者与 Blessing 名称漏判。 |
| 卡牌 | beauty_and_the_beast | beauty_and_the_beast_be_our_guest | 我们的贵客 | Be Our Guest | action | 1 | 补审完成 | 原文：`Base modifier. Talent: If you have discarded a card from your hand this turn, draw a card.`；intake contract `:90-106`；本地原文 `public/locales/en/game-smashup.json:10937-10940` | `src/games/smashup/abilities/beauty_and_the_beast.ts:595-603,925`：只依据本回合从手牌的实际弃牌计数开放抽牌 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:742-776`；迪士尼定向测试通过 | 未发现缺口；未弃手牌时无抽牌事件，弃过后抽 1 张。 |
| 卡牌 | beauty_and_the_beast | beauty_and_the_beast_break_the_curse | 打破诅咒 | Break the Curse | action | 1 | 补审完成 | 原文：`Choose a base. Each of your characters currently there gains +1 power until the end of the turn. Special: After you discard this card from your hand, you may play it as an extra action.`；intake contract `:90-106`；本地原文 `public/locales/en/game-smashup.json:10941-10944` | `src/games/smashup/abilities/beauty_and_the_beast.ts:614-620,936-948,927-928`：只给选定基地上结算当刻的己方随从增加临时力量；手牌 Special 绑定自身 UID 并立即提供额外行动 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:1846-1932,2020-2070`；迪士尼定向测试通过 | 未发现缺口；回合末牌限窗口产生的力量事件已验证，回合结束清理后不再断言该临时值仍留存。 |
| 卡牌 | beauty_and_the_beast | beauty_and_the_beast_discover_the_library | 发现图书馆 | Discover the Library | action | 2 | 补审完成 | 原文：`Draw two cards, then discard a card. Special: After you discard this card from your hand, you may play it as an extra action.`；intake contract `:90-106`；本地原文 `public/locales/en/game-smashup.json:10945-10948` | `src/games/smashup/abilities/beauty_and_the_beast.ts:622-643,936-948,929-930`：先抽 2 张再让玩家选择弃 1 张；手牌弃掉时可按 UID 作为额外行动打出 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:1935-2014,2020-2070`；迪士尼定向测试通过 | 未发现缺口；费用发生在抽牌之后，牌库空时不会伪造弃牌。 |
| 卡牌 | beauty_and_the_beast | beauty_and_the_beast_ever_a_surprise | 不断的惊喜 | Ever a Surprise | action | 2 | 补审完成 | 原文：`Shuffle up to two characters from your discard pile into your deck. Special: After you discard this card from your hand, you may play it as an extra action.`；intake contract `:90-106`；本地原文 `public/locales/en/game-smashup.json:10949-10952` | `src/games/smashup/abilities/beauty_and_the_beast.ts:656-714,936-948,931-932`：在弃牌堆候选中选择 0 至 2 个角色洗回牌库；手牌弃掉时可 UID 限定为自身的额外行动 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:1331-1370,2020-2070`；迪士尼定向测试通过 | 未发现缺口；非角色排除、空选和数量上限有直接断言。 |
| 卡牌 | beauty_and_the_beast | beauty_and_the_beast_gaston | 加斯顿 | Gaston | action | 1 | 补审完成 | 原文：`Base modifier. Ongoing: This base’s breakpoint is increased by 5. On each player’s turn, that player may discard two cards to destroy this card.`；intake contract `:90-106`；本地原文 `public/locales/en/game-smashup.json:10953-10956` | `src/games/smashup/abilities/ongoing_modifiers.ts:418-424`：爆破点 +5；`beauty_and_the_beast.ts:604-612,926`：弃 2 张后按 UID 销毁该持续行动；`domain/activationMetadata.ts:113-126`、`domain/commands.ts:1431-1444`、`Board.tsx:1910-1932`：让当前回合玩家跨持有者发动，且跳过不消费再次尝试 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:913-955`；补测 `beauty-and-the-beast-supplemental-object-coverage.test.ts:344-405`：非持有者真实 `USE_TALENT`、跳过后重试、弃两张并将牌归还真正所有者 | Finding：旧命令把持续行动卡天赋一律限制给持有者，并把跳过后的 `talentUsed` 当成回合封锁。新增显式 `userScope: currentPlayer` 与 `useLimit: repeatable`；其他持续行动卡仍默认仅持有者且每回合一次。 |
| 卡牌 | beauty_and_the_beast | beauty_and_the_beast_petals_of_the_rose | 玫瑰花瓣 | Petals of the Rose | action | 1 | 补审完成 | 原文：`Base modifier. Ongoing: After you discard one or more cards from your hand, you may look at the top two cards of your deck. Place them on the top and/or bottom of your deck in any order.`；intake contract `:90-106`；本地原文 `public/locales/en/game-smashup.json:10957-10960` | `src/games/smashup/abilities/beauty_and_the_beast.ts:782-869,993-1002`：手牌弃牌后展示至多顶 2 张，允许保留或交换次序 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:1372-1423`；迪士尼定向测试通过 | 未发现缺口；少于两张牌库牌时没有交换选项。 |
| 卡牌 | beauty_and_the_beast | beauty_and_the_beast_this_provincial_town | 遥远的小镇 | This Provincial Town | action | 1 | 补审完成 | 原文：`Play an extra character of power 3 or less. Then you may discard a card to place a +1 power counter on it.`；intake contract `:90-106`；本地原文 `public/locales/en/game-smashup.json:10961-10964` | `src/games/smashup/abilities/beauty_and_the_beast.ts:715-732,933`：授予无基地限制、力量 ≤3 的额外角色；可选弃牌后将 +1 效果排入下一张打出的角色 | `src/games/smashup/__tests__/abilities/beauty-and-the-beast-supplemental-object-coverage.test.ts:264-299`：验证力量限制及可选弃牌后的待执行加指示物事件 | 未发现缺口；额外角色与可选费用顺序/条件分离。 |
| 基地 | beauty_and_the_beast | base_enchanted_castle | 魔法城堡 | Enchanted Castle | base | 1 | 补审完成 | 原文：`After the first time you discard a card from your hand during your turn, place a +1 power counter on one of your characters here.`；intake contract `:132-137` 标记 wiki-comparison-only，裁定 `:149-151`；本地原文 `public/locales/en/game-smashup.json:11085-11088` | `src/games/smashup/abilities/beauty_and_the_beast.ts:161-226,871-903,1005-1011`：仅当前回合第一次手牌弃牌时，强制选择己方角色并标记已用 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:1426-1487,1771-1845,1846-1934,2020-2070`；迪士尼定向测试 48 项通过 | Finding：注册原为 `optional: true`，允许玩家跳过卡面强制放置；改为 mandatory，并让后续可选弃牌特技在城堡选择后继续结算。 |
| 基地 | beauty_and_the_beast | base_gastons_tavern | 加斯顿酒馆 | Gaston’s Tavern | base | 1 | 补审完成 | 原文：`On your turn, you may discard a card to play an extra character of power 3 or less here.`；intake contract `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:132-137` 标记 wiki-comparison-only；本地英文原文 `public/locales/en/game-smashup.json:11097` | `src/games/smashup/abilities/beauty_and_the_beast.ts:905-916,1012-1018`：弃牌后增加限于本基地、力量 ≤3 的额外随从额度；`canUse` 显式同当前回合及手牌检查，注册为每回合一次 | `src/games/smashup/__tests__/abilities/beauty-and-the-beast-supplemental-object-coverage.test.ts:301-342`；`src/games/smashup/__tests__/abilities/active-base-on-your-turn-once-per-turn.test.ts:67-101`：实际 USE_BASE_ABILITY 第二次提交被拒 | Finding：原注册允许“On your turn”能力重复使用；现本回合只能发动一次。 |
| 卡牌 | nightmare_before_christmas | nightmare_before_christmas_jack_skellington | 杰克骷髅王 | Jack Skellington | minion | 1 | 补审完成 | 原文（录入表第 103 行） Place a character modifier from your discard pile into your hand. Ongoing: After you play a character modifier, you may place a +1 power counter on a character, OR you may draw a card. | abilities/nightmare_before_christmas.ts 或同目录持续力量模块 jackOnPlay、jackOnCharacterModifierPlayed | 2026-12-27 D1114、N234 | 拿回所选服装且花环保留，跨基地触发后可抽 1 张。另一分支只加 1 枚指示物，不抽牌，事件保留杰克的实例、定义、基地及控制者。 |
| 卡牌 | nightmare_before_christmas | nightmare_before_christmas_halloween_town_folks | 万圣节镇的人们 | Halloween Town Folks | minion | 4 | 补审中 | 原文（录入表第 104 行） Reveal the top three cards of your deck. If there are any character modifiers, draw one. Place the rest on the top and/or bottom of your deck in any order. | abilities/nightmare_before_christmas.ts 或同目录持续力量模块 halloweenTownFolks、_place、_order_top/bottom | 2026-12-27 N132、168 | 从前三张中只拿所选修正，其余分顶底或按指定顺序放在顶端，中间牌序不变。网页选择未复验。 |
| 卡牌 | nightmare_before_christmas | nightmare_before_christmas_lock_shock_and_barrel | 锁、震与桶 | Lock, Shock & Barrel | minion | 1 | 补审中 | 原文（录入表第 105 行） Special: Before this base scores, you may play a character modifier on a character here as an extra action. | abilities/nightmare_before_christmas.ts 或同目录持续力量模块 lockShockBarrelSpecial、_play_modifier，domain/reduce.ts 的 ACTION_PLAYED 消费 | 2026-12-27 N355 | 经即时行动选牌和宿主选择后，花环只附着在计分基地，其他基地的宿主不可选，手牌清空且通常行动剩余次数不变。真实计分前窗口待复验。 |
| 卡牌 | nightmare_before_christmas | nightmare_before_christmas_the_mayor_of_halloween_town | 万圣节镇的市长 | The Mayor of Halloween Town | minion | 1 | 补审完成 | 原文（录入表第 106 行） Ongoing: If you control a character modifier here, your characters here have +1 power. | abilities/nightmare_before_christmas.ts 或同目录持续力量模块 ongoing_modifiers.ts:362 | 2026-12-27 D975 | 同基地控制修正时，己方市长由 2 到 3，零叠加自身能力由 1 到 5。 |
| 卡牌 | nightmare_before_christmas | nightmare_before_christmas_dr_finkelstein | 芬克尔斯坦博士 | Dr. Finkelstein | minion | 1 | 补审完成 | 原文（录入表第 107 行） Talent: Move a character modifier from one character to another. | abilities/nightmare_before_christmas.ts 或同目录持续力量模块 drFinkelsteinTalent、_move_modifier | 2026-12-27 N204、nightmare-before-christmas-ghostly-presents.test.ts | 普通修正跨基地移动后，原宿主清空且新宿主保留同一 UID。把幽灵礼物移给己方时通过 buildValidatedOngoingDetachEvents 解除附着，归原拥有者弃牌堆，只发一份力量上限 3 的额外随从额度。 |
| 卡牌 | nightmare_before_christmas | nightmare_before_christmas_sally | 莎莉 | Sally | minion | 1 | 补审中 | 原文（录入表第 108 行） Talent: Play a character modifier as an extra action. | abilities/nightmare_before_christmas.ts 或同目录持续力量模块 sallyTalent、_play_modifier，domain/reduce.ts 的 ACTION_PLAYED 消费 | 2026-12-27 D1114、N488 | 通过 USE_TALENT 选花环并执行 PLAY_ACTION。普通额度用完时不能改打服装，花环附着后也不能再打。普通额度尚在时，仍能额外打出服装一次。修复后待网页复验。 |
| 卡牌 | nightmare_before_christmas | nightmare_before_christmas_zero | 幽灵犬 | Zero | minion | 1 | 补审中 | 原文（录入表第 109 行） Ongoing: This character has +3 power if you control any character modifiers here. Special: After this base scores, return this character to your hand instead of the discard pile and you may play it on another base as an extra character. | abilities/nightmare_before_christmas.ts 或同目录持续力量模块 ongoing_modifiers.ts:374、zeroAfterScoring | 2026-12-27 D975、1019、N39 | 条件满足时自身 +3，计分后本人回手，验证原基地不合法而另一基地合法。额外打出操作未走网页。 |
| 卡牌 | nightmare_before_christmas | nightmare_before_christmas_christmas_will_be_ours | 圣诞节将属于我们！ | Christmas Will Be Ours! | action | 1 | 补审中 | 原文（录入表第 110 行） Look at another player’s hand. You may play an action there or in your hand as an extra action. If it is owned by another player, return it to their hand at the end of the turn no matter where it is (except the box). | abilities/nightmare_before_christmas.ts 或同目录持续力量模块 christmasWillBeOurs、回合末借牌归还 | 2026-12-27 D113、173 | 选人前无手牌展示事件，选人后仅查看者事件投影保留牌面。可选对方牌、自己牌或跳过，复核牌库、存放区和移出游戏的例外。双方网页私密性待复验。 |
| 卡牌 | nightmare_before_christmas | nightmare_before_christmas_ghostly_presents | 幽灵礼物 | Ghostly Presents | action | 2 | 补审完成 | 原文：`Character modifier. Ongoing: If you control this character, immediately destroy this card and play an extra character of power 3 or less. Otherwise, its controller cannot play characters of power 3 or less here.`；卡面合同：`evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:111` | 原先仅有 onPlay 分支 `src/games/smashup/abilities/nightmare_before_christmas.ts:411-431`；新增 `play_minion` 注册与检查 `src/games/smashup/abilities/nightmare_before_christmas.ts:72-79,647`，由 `src/games/smashup/domain/ongoingEffects.ts:2099` 的真实操作限制入口消费 | `src/games/smashup/__tests__/abilities/nightmare-before-christmas-ghostly-presents.test.ts:24-88`：2/2 通过；覆盖控制者受限分支、受限卡离场及力量 3 或以下额外角色出牌；真实浏览器 E2E 通过：e2e/smashup/smashup-supplemental-card-effects.e2e.ts:165；截图：test-results/evidence-screenshots/smashup/smashup-supplemental-card-effects.e2e/幽灵礼物附着在对手角色后，真实手牌入口禁止该角色控制者在此打出力量三或以下随从/_runs/e2e-1795440108035-ffehsc/幽灵礼物-低力量随从被真实牌桌规则拒绝.jpg| Finding：此前遗漏 Ongoing 的 Otherwise 分支。现仅封锁该角色控制者在该基地打出力量≤3的随从；更高战力、其他玩家及其他基地不受限。 |
| 卡牌 | nightmare_before_christmas | nightmare_before_christmas_jack_o_lantern_in_the_box | 盒子里的杰克南瓜灯 | Jack-O’lantern-in-the-Box | action | 1 | 补审完成 | 原文：`Character modifier. Ongoing: If you control this character, draw an additional card before the end of your turn; otherwise, this character’s controller may not add additional cards to their hand during their turn.`；卡面录入：`evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:112`；AEG 迪士尼规则书官方释义转录：[The Nightmare Before Christmas](https://smashup.fandom.com/wiki/The_Nightmare_Before_Christmas) 的 Jack-O’-Lantern-in-the-Box clarification：额外牌在 Draw 2 Cards phase 抽；限制期间能力尝试加入手牌的牌改入弃牌堆 | 注册：`src/games/smashup/abilities/nightmare_before_christmas.ts:56,638-639`；阶段抽牌：`src/games/smashup/domain/index.ts:3022-3030`；手牌增加限制与事件消费：`src/games/smashup/domain/ongoingEffects.ts:1184-1295`；弃牌去向归约：`src/games/smashup/domain/reduce.ts:929-972,2617-2698,2822-2945,3233-3370,5297-5448` | 2026-12-27 J44、107、129、147、163，专项 7/7，能力和持续注册复查通过 | 自控时抽牌阶段得到三张，受限时保留基础两张，额外抽牌、回手、回收和宝藏不会进入受限手牌。 |
| 卡牌 | nightmare_before_christmas | nightmare_before_christmas_monster_garland | 怪物花环 | Monster Garland | action | 2 | 补审完成 | 原文（录入表第 113 行） Character modifier. Ongoing: If you control this character, it has +3 power; otherwise, it has -2 power. | abilities/nightmare_before_christmas.ts 或同目录持续力量模块 ongoing_modifiers.ts:381 | 2026-12-27 D960 | 两张分别附着己方和敌方，己方叠加市长和服装后为 10，敌方由 2 降到 0。 |
| 卡牌 | nightmare_before_christmas | nightmare_before_christmas_oogie_boogie | 乌基布基 | Oogie Boogie | action | 1 | 补审完成 | 原文（录入表第 114 行） Character modifier. You may move this character to another base. Ongoing: This character has 0 power and its abilities are cancelled. Destroy this card if another character here has power 5 or more. | abilities/nightmare_before_christmas.ts 或同目录持续力量模块 oogieBoogie、destroyOogieBoogie、registerCardAbilitySuppression | 2026-12-27 D975、1062、N97、530 | 不移动时宿主仍在原基地、力量为 0 且能力失效。移动到有力量 7 随从的基地后，附着自毁一次，宿主能力恢复且力量回到 4。力量 5 边界与原力量叠加另验。 |
| 卡牌 | nightmare_before_christmas | nightmare_before_christmas_sandy_claws_costume | 圣诞老人服装 | Sandy Claws Costume | action | 1 | 补审中 | 原文（录入表第 115 行） Character modifier. Ongoing: This character has +1 power for each character modifier you control. Special: After this base scores, return this character to its owner’s hand and place this card on the bottom of your deck. | abilities/nightmare_before_christmas.ts 或同目录持续力量模块 ongoing_modifiers.ts:390、sandyClawsAfterScoring | 2026-12-27 D975、N393 | 随从回其拥有者手中，服装到控制者牌库底，不进拥有者弃牌堆。计分窗口跨端未复验。 |
| 卡牌 | nightmare_before_christmas | nightmare_before_christmas_winter_surprise | 冬季惊喜 | Winter Surprise | action | 1 | 补审中 | 原文（录入表第 116 行） Play a character modifier from your discard pile as an extra action. Shuffle this card into your deck. | abilities/nightmare_before_christmas.ts 或同目录持续力量模块 winterSurprise、_play_modifier，domain/reduce.ts 的 ACTION_PLAYED 消费 | 2026-12-27 N435、488 | 实打后从弃牌堆取出花环，附着成功且不能再打另一张。冬季惊喜只洗回一次，借用时洗入出牌者牌库并保留原拥有者。修复后待网页复验。 |
| 卡牌 | nightmare_before_christmas | nightmare_before_christmas_zombie_duck_toy | 玩具僵尸鸭 | Zombie Duck Toy | action | 1 | 补审完成 | 原文（录入表第 117 行） Character modifier. Special: When this base scores, if you control this character, you gain 1 VP more; otherwise, its controller gains 1 VP less. | abilities/nightmare_before_christmas.ts 或同目录持续力量模块 zombieDuckToyVp | 2026-12-27 N473 | 基准 2 VP 分别按自控、异控修正为 3 和 1。 |
| 基地 | nightmare_before_christmas | base_halloween_town | 万圣节镇 | Halloween Town | base | 1 | 补审中 | 原文（录入表第 140 行） After this base scores, each player may shuffle any number of their modifiers on characters here into their owner’s decks. | abilities/nightmare_before_christmas.ts 或同目录持续力量模块 halloweenTownAfterScoring、_modifiers | 2026-12-27 N269 | 两人依次选修正牌，各自送回真实拥有者牌库。网页交接未复验。 |
| 基地 | nightmare_before_christmas | base_spiral_hill | 螺旋山丘 | Spiral Hill | base | 1 | 补审中 | 原文（录入表第 141 行） After this base scores, each player with a character here may return a character modifier from here or their discard pile to their hand. | abilities/nightmare_before_christmas.ts 或同目录持续力量模块 spiralHillAfterScoring | 2026-12-27 N317 | 两名有角色的玩家分别拿回弃牌堆和场上修正牌，第三人未收到牌。网页交接未复验。 |
| 卡牌 | wreck_it_ralph | wreck_it_ralph_sugar_rush_racer | 甜蜜冲刺车手 | Sugar Rush Racer | minion | 4 | 补审完成 | 原文：`Ongoing: After you play a base modifier, you may move this character to or from that base to give it +1 power until the end of the turn.`；卡面合同 `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:118`；本地英文原文 `public/locales/en/game-smashup.json:11031-11034` | `src/games/smashup/abilities/wreck_it_ralph.ts:346-405,1425-1435,2019-2024`：每张车手都对基地修正牌触发；可移向修正基地或从该基地移出，接受后获得当回合 +1 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:1730-1771`；`src/games/smashup/__tests__/abilities/wreck-it-ralph-supplemental-object-coverage.test.ts:322-357`：覆盖移出与移入并验证临时力量 | Finding：旧测试只覆盖移出方向；补齐移到刚打出基地修正牌所在基地的路径。官方规则书说明该触发对同时在场的每张车手分别生效。 |
| 卡牌 | wreck_it_ralph | wreck_it_ralph_sergeant_calhoun | 卡尔霍恩军士 | Sergeant Calhoun | minion | 3 | 补审完成 | 原文：`Talent: If you have a base modifier here, your other characters currently here gain +1 power until the end of the turn.`；卡面合同 `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:119`；本地英文原文 `public/locales/en/game-smashup.json:11035-11038` | `src/games/smashup/abilities/wreck_it_ralph.ts:1414-1424,2008`：要求当前玩家控制此处至少一张基地修正牌，只强化其余己方现有角色 | `src/games/smashup/__tests__/abilities/wreck-it-ralph-supplemental-object-coverage.test.ts:359-409`：仅有对手控制修正牌时无效果；己方修正牌存在时只强化己方其他角色 | Finding：原实现把任意基地修正牌误当作 “you have”；改为按实际控制者筛选。规则书释义确认只强化结算时已在基地上的角色。 |
| 卡牌 | wreck_it_ralph | wreck_it_ralph_vanellope_von_schweetz | 云妮洛普 | Vanellope Von Schweetz | minion | 1 | 补审完成 | 原文：`Talent: Move this character to another base and place a +1 power counter on it.`；卡面合同 `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:120`；本地英文原文 `public/locales/en/game-smashup.json:11039-11042` | `src/games/smashup/abilities/wreck_it_ralph.ts:829-860,1388-1412,2007`：选其他基地后移动自身，并在新基地放置永久指示物 | `src/games/smashup/__tests__/abilities/wreck-it-ralph-supplemental-object-coverage.test.ts:411-439`：完成真实提示选择、移动和指示物断言 | 未发现实现缺口；移动和永久力量指示物均落在所选目标基地。 |
| 卡牌 | wreck_it_ralph | wreck_it_ralph_fix_it_felix_jr | 快手阿修 | Fix-It Felix Jr. | minion | 1 | 补审完成 | 原文：`Place a base modifier from your discard pile into your hand. Talent: Place a base modifier here on top of its owner’s deck.`；卡面合同 `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:121`；本地英文原文 `public/locales/en/game-smashup.json:11043-11046` | `src/games/smashup/abilities/wreck_it_ralph.ts:803-828,1353-1386,2005-2006`：进场效果由玩家选择弃牌堆中的基地修正牌；天赋按牌主放入其牌库顶 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:2114-2155`；`src/games/smashup/__tests__/abilities/wreck-it-ralph-supplemental-object-coverage.test.ts:441-477`：覆盖弃牌堆选择和把对手拥有的修正牌放入对手牌库顶 | 未发现实现缺口；两个效果均按选择执行，天赋保留牌主归属。 |
| 卡牌 | wreck_it_ralph | wreck_it_ralph_wreck_it_ralph | 破坏王拉尔夫 | Wreck-It Ralph | minion | 1 | 补审完成 | 原文：`Talent: Play a base modifier here as an extra action, OR destroy a base modifier here.`；卡面合同 `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:122`；本地英文原文 `public/locales/en/game-smashup.json:11047-11050` | `src/games/smashup/abilities/wreck_it_ralph.ts:257-290,1309-1351,2004`；共享额外行动校验 `src/games/smashup/domain/commands.ts:1213-1235` | `src/games/smashup/__tests__/abilities/wreck-it-ralph-supplemental-object-coverage.test.ts:479-554`：验证两个分支、指定基地修正可使用本次额度、无关行动被拒绝 | Finding：拉尔夫发放“指定卡牌 + 指定基地”额外行动后，共享校验曾允许无关手牌行动消耗该额度；现按未消耗指定额度数扣减普通行动上限，只接受被选卡牌。 |
| 卡牌 | wreck_it_ralph | wreck_it_ralph_cy_bug_infestation | Cy-Bug 灾变 | Cy-Bug Infestation | action | 1 | 补审完成 | 原文：`Base modifier. Talent: Destroy this card and this base. Starting with the player to your left, each player chooses a base and moves all their cards here to there. Replace the base normally.`；卡面合同 `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:124`；本地英文 `public/locales/en/game-smashup.json:11051-11053` | `src/games/smashup/abilities/wreck_it_ralph.ts:679-718,1437-1502,2009`：摧毁该修正与基地，按顺序逐玩家选目的地并移动其牌，再正常替换基地；牌库空时先将旧基地与弃牌堆洗成新基地牌库 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:2157-2230`；`src/games/smashup/__tests__/abilities/wreck-it-ralph-supplemental-object-coverage.test.ts:911-935`：真实天赋结算与空基地牌库重洗通过 | Finding：补上基地牌库耗尽时将刚移出的基地并入弃牌后洗牌的正常替换流程；玩家顺序按卡文“左侧玩家开始”。 |
| 卡牌 | wreck_it_ralph | wreck_it_ralph_escape_pod | 逃生舱 | Escape Pod | action | 2 | 补审完成 | 原文：`Move up to two of your cards from one base to another base. Special: You may play this before a base scores; move one of your cards from the scoring base instead of two.`；卡面合同 `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:125`；本地英文 `public/locales/en/game-smashup.json:11055-11057` | `src/games/smashup/abilities/wreck_it_ralph.ts:875-930,1504-1528,2010-2011`：普通效果从同一来源基地移动至多两张己方牌；计分前特技固定从计分基地移动至多一张 | `src/games/smashup/__tests__/abilities/wreck-it-ralph-supplemental-object-coverage.test.ts:36-229`：覆盖角色及基地修正牌、普通效果与计分前特技的来源和数量 | Finding：原实现只提供角色移动；按原文“your cards”补入己方控制的基地修正牌，并保留原持有者、控制者与持续状态。 |
| 卡牌 | wreck_it_ralph | wreck_it_ralph_i_m_gonna_wreck_it | 我要破坏它！ | I’m Gonna Wreck It! | action | 2 | 补审完成 | 原文：`Base modifier. Ongoing: This base’s breakpoint is reduced by 3. Talent: This base’s abilities are cancelled until the start of your next turn.`；卡面合同 `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:126`；本地英文 `public/locales/en/game-smashup.json:11059-11061` | `src/games/smashup/abilities/wreck_it_ralph.ts:1529-1543,2012`：附着后持续降低基地爆破点 3；发动天赋后取消该基地能力至其控制者下回合开始 | `src/games/smashup/__tests__/abilities/wreck-it-ralph-supplemental-object-coverage.test.ts:588-611`：验证爆破点持续修正和天赋的回合边界 | 未发现缺口；持续降低 3 点并于下回合开始解除能力取消均与卡面时限一致。 |
| 卡牌 | wreck_it_ralph | wreck_it_ralph_kart_bakery | 卡丁车面包房 | Kart Bakery | action | 1 | 补审完成 | 原文：`Base modifier. Talent: If you have a character here, draw a card.`；卡面合同 `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:127`；本地英文 `public/locales/en/game-smashup.json:11063-11065` | `src/games/smashup/abilities/wreck_it_ralph.ts:1544-1548,2013`：仅当发动者在该基地有角色时抽一张 | `src/games/smashup/__tests__/abilities/wreck-it-ralph-supplemental-object-coverage.test.ts:556-586`：验证己方角色条件、抽牌以及不满足条件时不抽 | 未发现缺口；角色条件按发动者控制关系检查。 |
| 卡牌 | wreck_it_ralph | wreck_it_ralph_king_candy | 糖果国王 | King Candy | action | 1 | 补审完成 | 原文：`Base modifier. Talent: You may move this card to another base. Choose a character at this card’s base. Until the start of your next turn, the abilities of character modifiers on it are cancelled and power counters on it do not add to its power.`；卡面合同 `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:128`；本地英文 `public/locales/en/game-smashup.json:11067-11069` | `src/games/smashup/abilities/wreck_it_ralph.ts:1091-1215,1549-1566,2014,2043`：移动可跳过；无论是否移动，都在修正牌所在基地选角色并暂停其角色修正与力量指示物至回合边界 | `src/games/smashup/__tests__/abilities/wreck-it-ralph-supplemental-object-coverage.test.ts:867-909`：验证留在原基地仍可选择该基地角色并应用抑制 | Finding：原提示将移动当成必需前置；现按“may move”允许留在原处继续选择该基地角色。 |
| 卡牌 | wreck_it_ralph | wreck_it_ralph_mints_eruption | 薄荷喷发 | Mints Eruption | action | 1 | 补审完成 | 原文：`Choose a base. Swap it with a base in the discard pile. All cards from the original base remain.`；卡面合同 `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:128`；本地英文 `public/locales/en/game-smashup.json:11071-11073` | `src/games/smashup/abilities/wreck_it_ralph.ts:1283-1320,1567-1587,2015`：选择当前基地和弃牌堆基地后替换基地定义，保留原基地上的角色与修正牌 | `src/games/smashup/__tests__/abilities/wreck-it-ralph-supplemental-object-coverage.test.ts:937-970`：选择弃牌基地后确认原基地角色与持续牌仍留在位置上 | 未发现缺口；仅替换基地，原位置的牌保持不变。 |
| 卡牌 | wreck_it_ralph | wreck_it_ralph_research_lab_beacon | 研究实验室信标 | Research Lab Beacon | action | 1 | 补审完成 | 原文：`Base modifier. Ongoing: If there are four or more characters here, destroy this card. Talent: Name a faction. Move all characters of that faction to here.`；卡面合同 `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:129`；本地英文 `public/locales/en/game-smashup.json:11075-11077` | `src/games/smashup/abilities/wreck_it_ralph.ts:1217-1282,1589-1678,2042`：选择派系并移动所有该派系角色（不区分控制者）；任意角色进入后重查四人阈值，达到即销毁信标 | `src/games/smashup/__tests__/abilities/wreck-it-ralph-supplemental-object-coverage.test.ts:613-710`：覆盖对手角色、移动/打出导致第四个角色到达，以及附着时已达阈值 | Finding：原阈值只在修正牌附着时检查；补入角色打出和移动后的阈值检查，任一来源使角色数达到 4 即销毁。 |
| 卡牌 | wreck_it_ralph | wreck_it_ralph_sugar_rush | 甜蜜冲刺 | Sugar Rush | action | 1 | 补审完成 | 原文：`Base modifier. Talent: Move up to two of your characters from here to another base or from another base to here. They each gain +1 power until the end of the turn.`；卡面合同 `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:130`；本地英文 `public/locales/en/game-smashup.json:11079-11081` | `src/games/smashup/abilities/wreck_it_ralph.ts:1679-1710,2017`：按玩家选择的方向移动至多两名己方角色，并各获得回合结束的 +1 力量 | `src/games/smashup/__tests__/abilities/wreck-it-ralph-supplemental-object-coverage.test.ts:231-320`：覆盖向外与向内两种方向、两角色上限和临时力量 | Finding：旧实现仅支持角色离开修正牌所在基地；现也支持从其他基地移入该基地。 |
| 基地 | wreck_it_ralph | base_the_dump | 垃圾场 | The Dump | base | 1 | 补审完成 | 原文：`When a base modifier on another base goes to the discard pile, move it to here instead. After this base scores, each player may return one of their base modifiers here to its owner’s hand.`；intake contract `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:142` 标注 wiki-comparison-only（原图未含基地牌面）；本地英文 `public/locales/en/game-smashup.json:11107-11109` | `src/games/smashup/abilities/wreck_it_ralph.ts:491-512,1647-1787,1819-1918,2059-2063`：其他基地修正牌被弃时改移到此处；结算后逐玩家选择是否将自有修正牌还给其所有者 | `src/games/smashup/__tests__/abilities/wreck-it-ralph-supplemental-object-coverage.test.ts:712-865`：覆盖摧毁/主动弃置/基地清场替换时拦截，以及结算后当前玩家先开始的独立选择 | Finding：补齐基地清空替换事件路径并修正多玩家选择顺序为当前玩家开始；替代弃牌后仍保留修正牌原所有者。 |
| 基地 | wreck_it_ralph | base_the_power_strip | 电源插排 | The Power Strip | base | 1 | 补审完成 | 原文：`On your turn, you may move one of your characters to or from this base.`；intake contract `evidence/smashup/smashup-disney-aladdin-beauty-nightmare-ralph-intake-contract-2026-07-25.md:143` 标注 wiki-comparison-only（原图未含基地牌面）；本地英文 `public/locales/en/game-smashup.json:11112-11113` | `src/games/smashup/abilities/wreck_it_ralph.ts:1920-2003,2064-2070`：允许己方角色移入或移出，并注册为每回合一次 | `src/games/smashup/__tests__/abilities/disney-factions-abilities.test.ts:2084-2112`；`src/games/smashup/__tests__/abilities/wreck-it-ralph-supplemental-object-coverage.test.ts:973-1029`；`src/games/smashup/__tests__/abilities/active-base-on-your-turn-once-per-turn.test.ts:103-139`：两个移动方向可用，第二次同回合命令被拒 | Finding：原实现仅允许移出；补齐移入。同步规则书“On your turn”每回合一次，修复重复发动。 |
| 卡牌 | big_hero_6 | big_hero_6_microbot_swarm | 微型机器群 | Microbot Swarm | minion | 4 | 补审完成 | 原文：`Place a Microbot Swarm from your discard pile into your hand. Talent: Place a +1 power counter on this card.`；英文卡面文本 `public/locales/en/game-smashup.json:11115-11117`；[Disney Edition rulebook](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `disney_four_factions.ts:2003-2019`：onPlay 从弃牌堆选择一张同名牌回手，talent 放置标记 | `disney-four-factions.test.ts:65-130`；补审测试文件同套件 | 未发现实现缺口；弃牌回收由玩家选择，天赋放置一个标记。 |
| 卡牌 | big_hero_6 | big_hero_6_baymax | 大白 | Baymax | minion | 1 | 补审完成 | 原文：`Ongoing: Your other characters here are not affected by other players' cards. Special: After this base scores, if this character has a power counter, move another of your characters from here to another base.`；文本 `public/locales/en/game-smashup.json:11119-11121`；[规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `disney_four_factions.ts:2275-2298,2958-2965,3177`：同控制者保护、计分后选择另一己方角色及目标基地 | `big-hero-6-supplemental-object-coverage.test.ts:54` | 未发现缺口；验证其他玩家效果不能影响同控制者角色，Baymax 有标记时可移走另一个己方角色。 |
| 卡牌 | big_hero_6 | big_hero_6_fred_frederickson_iv | 弗雷德IV世 | Fred Frederickson IV | minion | 1 | 补审完成 | 原文：`Talent: Draw a card. Then if this character has any power counters, you may give another character here -2 power until the start of your next turn.`；文本 `public/locales/en/game-smashup.json:11123-11125`；[规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `disney_four_factions.ts:2022-2036`：抽 1 张，存在标记时允许选择基地上另一个角色施加临时 -2 力量 | `big-hero-6-supplemental-object-coverage.test.ts:88` | 未发现缺口；验证对手角色也可被选择并正确降低力量。 |
| 卡牌 | big_hero_6 | big_hero_6_go_go_tomago | 神行御姐 | Go Go Tomago | minion | 1 | 补审完成 | 原文：`Talent: Move this character to another base. If this character has a power counter, you may also move another of your characters from here to the same base.`；文本 `public/locales/en/game-smashup.json:11127-11129`；[规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `disney_four_factions.ts:1038-1096,2039-2054`：先选目的地；有标记时可再选原基地己方角色同行并强制使用同一目的地 | `big-hero-6-supplemental-object-coverage.test.ts:116` | Finding：旧实现只移动神行御姐。补上可选同行角色交互；测试确认同行者与本体落在同一基地。 |
| 卡牌 | big_hero_6 | big_hero_6_hiro_hamada | 小宏 | Hiro Hamada | minion | 1 | 补审完成 | 原文：`Talent: Place a +1 power counter on one of your characters here, or move any number of power counters from one of your characters to another.`；文本 `public/locales/en/game-smashup.json:11131-11133`；[规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `disney_four_factions.ts:1097-1148,1707-1724,1421-1435,1770-1776`：选择来源、转移数量及不同的己方接收角色；允许转 0 至现有数量 | `big-hero-6-supplemental-object-coverage.test.ts:136` | Finding：旧实现自动转移来源角色的全部标记。新增逐数量选择；直接验证从 3 枚中仅转 2 枚。 |
| 卡牌 | big_hero_6 | big_hero_6_honey_lemon | 哈妮柠檬 | Honey Lemon | minion | 1 | 补审完成 | 原文：`Talent: Destroy a base action or character upgrade here. If this character has any power counters, you may play an extra action instead.`；文本 `public/locales/en/game-smashup.json:11135-11137`；[规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `disney_four_factions.ts:2083-2117,1700-1705`：摧毁基地行动/角色装备；有标记可选额外行动 | `big-hero-6-supplemental-object-coverage.test.ts:261` | 未发现缺口；覆盖摧毁基地行动与标记分支的额外行动额度。 |
| 卡牌 | big_hero_6 | big_hero_6_wasabi | 芥末无疆 | Wasabi | minion | 1 | 补审完成 | 原文：`Talent: This character gains +1 power until the end of the turn, or gains +1 power for each +1 power counter on it, up to +5.`；文本 `public/locales/en/game-smashup.json:11139-11141`；[规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `disney_four_factions.ts:2120-2144,3291-3297,1778-1802`：玩家选择固定 +1 或按标记数量动态增加且封顶 +5；本回合元数据标记使数值随标记改变 | `big-hero-6-supplemental-object-coverage.test.ts:136` | Finding：旧实现只执行按标记数量加成，未提供固定 +1 分支且数值不随标记变化。两分支和 +5 上限均有断言。 |
| 卡牌 | big_hero_6 | big_hero_6_control_mask | 控制面具 | Control Mask | action | 1 | 补审完成 | 原文：`Play on a character that is not Microbot Swarm. Search your deck for a Microbot Swarm, reveal it, place it into your hand, and shuffle. Talent: Play a Microbot Swarm as an extra character, or move any number of Microbot Swarms between here and another base.`；文本 `public/locales/en/game-smashup.json:11143-11145`；[规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `big_hero_6.ts:20`、`playLegality.ts:360-435`、`disney_four_factions.ts:2147-2179,1160-1218`：排除机器群作为附着目标；可选基地、可选微型机器群及各自移动方向 | `disney-four-factions.test.ts:183`；`big-hero-6-supplemental-object-coverage.test.ts:174` | Finding：原出牌未排除 Microbot Swarm，天赋移动自动选第一个其它基地并移动该基地所有机器群。现由玩家选择基地与任意数量/方向；测试覆盖非法目标、进出基地和保留未选牌。 |
| 卡牌 | big_hero_6 | big_hero_6_control_the_swarm | 控制机器群 | Control the Swarm | action | 1 | 补审完成 | 原文：`Place a +1 power counter on each of your characters without power counters, or move any number of power counters among your characters.`；文本 `public/locales/en/game-smashup.json:11147-11149`；[规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `disney_four_factions.ts:2181-2212,1715-1768,1097-1148`：两种效果可选；标记转移可重复，逐次选择来源、数量和接收者 | `big-hero-6-supplemental-object-coverage.test.ts:219` | Finding：旧实现只在无可加标记角色时才允许转移，且不能重复多次选择转移。现提供模式选择、全体无标记角色加标记及多组转移。 |
| 卡牌 | big_hero_6 | big_hero_6_microbot_maker | 微型机器制造者 | Microbot Maker | action | 1 | 补审完成 | 原文：`Play on a base. Place a +1 power counter on each of your characters here. Talent: Place a +1 power counter on one of your characters here.`；文本 `public/locales/en/game-smashup.json:11151-11153`；[规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `disney_four_factions.ts:2215-2230`：打出时给基地上己方角色各放一枚；天赋选择一个己方角色放一枚 | `big-hero-6-supplemental-object-coverage.test.ts:219` | 未发现缺口；逐一验证打出效果排除对手角色，天赋目标可选。 |
| 卡牌 | big_hero_6 | big_hero_6_new_student | 新来的学生 | New Student | action | 1 | 补审完成 | 原文：`Play a character of power 3 or less as an extra character, then place a +1 power counter on it.`；文本 `public/locales/en/game-smashup.json:11155-11157`；[规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `disney_four_factions.ts:2232-2239`：授予力量不超过 3 的额外随从额度，并把一枚标记绑定到这次额外打出的角色 | `disney-four-factions.test.ts:65-129` | 未发现缺口；验证随从额度限制和出场标记效果队列。 |
| 卡牌 | big_hero_6 | big_hero_6_team_effort | 团队的努力 | Team Effort | action | 1 | 补审完成 | 原文：`Choose a base. Draw a card for each of your characters there with a power counter.`；文本 `public/locales/en/game-smashup.json:11159-11161`；[规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `disney_four_factions.ts:2241-2252`：选择基地并按己方带标记角色数量抽牌 | `disney-four-factions.test.ts:65-180` | 未发现缺口；测试基地选择后按符合条件的角色数量抽牌。 |
| 卡牌 | big_hero_6 | big_hero_6_upgrades | 升级 | Upgrades | action | 2 | 补审完成 | 原文：`Place two +1 power counters on one of your characters. Play an extra action.`；文本 `public/locales/en/game-smashup.json:11163-11165`；[规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `disney_four_factions.ts:2254-2257`：给予额外行动并在玩家选择的己方角色放置两枚标记 | `disney-four-factions.test.ts:65-180,223-284` | 未发现缺口；直接出牌链验证额外行动额度、选择目标及实际抽牌反馈。 |
| 卡牌 | big_hero_6 | big_hero_6_version_2_0 | 版本2.0 | Version 2.0 | action | 2 | 补审完成 | 原文：`Choose a base. Each of your characters there with a power counter gains +2 power until the end of the turn.`；文本 `public/locales/en/game-smashup.json:11167-11169`；[规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `disney_four_factions.ts:2259-2273`：仅在指定基地结算时筛选己方带标记角色并施加回合临时 +2 | `big-hero-6-supplemental-object-coverage.test.ts:261` | 未发现缺口；验证无标记角色和对手角色不受效果影响。 |
| 卡牌 | big_hero_6 | big_hero_6_yokai | 幽灵 | Yokai | action | 1 | 补审完成 | 原文：`Play on a base. Ongoing: Characters here without power counters have -1 power. Special: After this base scores, you may move one +1 power counter from each of your characters here to another character.`；文本 `public/locales/en/game-smashup.json:11171-11173`；[规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `disney_four_factions.ts:1438-1468,2300-2323,3286-3290`：计分后从基地上每个己方带标记角色各转移一枚；每一来源可独立选择任意其他角色 | `big-hero-6-supplemental-object-coverage.test.ts:301` | Finding：旧实现要求所有标记接收同一己方角色。现允许逐来源选择同一或不同的任意角色，包含对手角色；每来源仅移动一枚。 |
| 基地 | big_hero_6 | base_sfit_robotics_lab | 旧京山理工机器人实验室 | SFIT Robotics Lab | base | 1 | 补审完成 | 原文：`After one of your characters here gains a power counter, draw a card.`；文本 `public/locales/en/game-smashup.json:11355-11357`；[规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `baseAbilities.ts:92-98`、`baseAbilityQueue.ts:326-414`、`reducer.ts:2667-2687`、`disney_four_factions.ts:3223-3231`：只监听增加标记，抽牌归受影响角色控制者 | `big-hero-6-supplemental-object-coverage.test.ts:324` | Finding：旧实现对所有随从影响事件抽牌且归事件发起者。现在仅新增力量标记时由受影响角色控制者抽牌；覆盖新增、移除与对手发动事件。 |
| 基地 | big_hero_6 | base_krei_tech | 克雷科技 | Krei Tech | base | 1 | 补审完成 | 原文：`Each character here with a power counter has +1 power.`；文本 `public/locales/en/game-smashup.json:11359-11361`；[规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `disney_four_factions.ts:3304-3307`：基地修正只作用于本基地上有力量标记的角色 | `big-hero-6-supplemental-object-coverage.test.ts:324` | 未发现缺口；有效力量对有标记角色 +1、无标记角色不变。 |
| 卡牌 | frozen | frozen_snowgie | 迷你雪人 | Snowgie | minion | 4 | 补审完成 | 原文：`If you have a character here with power 5 or more, place a +1 power counter on it.`；中文卡图 slot 15（`evidence/smashup/smashup-disney-four-factions-preapproval-2026-07-25.md:25-27`）；本地英文 `public/locales/en/game-smashup.json:11177`；[Disney 版规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `src/games/smashup/abilities/disney_four_factions.ts:2303-2315`：筛选同基地己方力量 5+ 角色并放置永久标记 | `src/games/smashup/__tests__/abilities/frozen-card-semantics.test.ts:52-90`：力量 5+ 可选，力量不足、敌方角色排除，最终标记数为 1 | 未发现缺口；卡面条件和 +1 力量标记结果一致。 |
| 卡牌 | frozen | frozen_marshmallow | 棉花糖 | Marshmallow | minion | 1 | 补审完成 | 原文：`Ongoing: If Elsa is here, this character has +2 power.`；中文卡图 slot 16（`evidence/smashup/smashup-disney-four-factions-preapproval-2026-07-25.md:25-27`）；本地英文 `public/locales/en/game-smashup.json:11181`；[Disney 版规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `src/games/smashup/abilities/disney_four_factions.ts:3205-3213`：同基地控制者有 Elsa 时加 2 | `src/games/smashup/__tests__/abilities/frozen-card-semantics.test.ts:52-90`：己方 Elsa 生效，敌方 Elsa、异基地和敌方 Marshmallow 不加力 | 未发现缺口；“your”按控制者判定。 |
| 卡牌 | frozen | frozen_olaf | 雪宝 | Olaf | minion | 1 | 补审完成 | 原文：`Talent: Look at the top two cards of your deck. You may place any number of them into your discard pile. Put the rest back on top of your deck in any order.`；中文卡图 slot 17（`evidence/smashup/smashup-disney-four-factions-preapproval-2026-07-25.md:25-27`）；本地英文 `public/locales/en/game-smashup.json:11185`；[Disney 版规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `src/games/smashup/abilities/disney_four_factions.ts:2317-2334,585-598,833-850,1549-1591`：看两张、任选弃置并选择保留顺序 | `src/games/smashup/__tests__/abilities/frozen-card-semantics.test.ts:92-191`：弃置、保留和两种顶牌顺序均验证最终牌库 | Finding：排序交互曾继承前一步的多选配置，顺序选项被解析成数组并忽略。现排序按钮强制单选且不显示跳过项。 |
| 卡牌 | frozen | frozen_sven | 斯文 | Sven | minion | 1 | 补审完成 | 原文：`Talent: Move one of your characters to this base, OR search your deck and/or discard pile for Kristoff, reveal it, and draw it. Shuffle your deck if you searched it.`；中文卡图 slot 18（`evidence/smashup/smashup-disney-four-factions-preapproval-2026-07-25.md:25-27`）；本地英文 `public/locales/en/game-smashup.json:11189`；[Disney 版规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `src/games/smashup/abilities/disney_four_factions.ts:2336-2386,1600-1650`：选择移动己方角色到此基地，或搜索牌库/弃牌堆取回 Kristoff | `src/games/smashup/__tests__/abilities/frozen-card-semantics.test.ts:192-229`：两个分支、候选控制者、移动基地和搜索结果均断言 | 未发现缺口；搜索牌库会公开所选角色、将其加入手牌并重排剩余牌库。 |
| 卡牌 | frozen | frozen_anna | 安娜 | Anna | minion | 1 | 补审完成 | 原文：`Search your deck and/or discard pile for Elsa or Kristoff, reveal it, and draw it. Shuffle your deck if you searched it. Ongoing: Your other characters here cannot be destroyed by other players' cards.`；中文卡图 slot 19（`evidence/smashup/smashup-disney-four-factions-preapproval-2026-07-25.md:25-27`）；本地英文 `public/locales/en/game-smashup.json:11193`；[Disney 版规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `src/games/smashup/abilities/disney_four_factions.ts:2389-2391,2950-2959`：搜索指定牌并保护此处其他己方角色免于被其他玩家牌摧毁 | `src/games/smashup/__tests__/abilities/frozen-card-semantics.test.ts:230-272`：弃牌堆搜索回手、同基地其他角色受保护、Anna 自身不受此项保护 | 未发现缺口；搜索候选和保护对象与原文一致。 |
| 卡牌 | frozen | frozen_kristoff | 克里斯托弗 | Kristoff | minion | 1 | 补审完成 | 原文：`Ongoing: If Anna and/or Sven is here, this character has +2 power. Talent: Search your deck and/or discard pile for Anna or Sven, reveal it, and draw it. Shuffle your deck if you searched it.`；中文卡图 slot 20（`evidence/smashup/smashup-disney-four-factions-preapproval-2026-07-25.md:25-27`）；本地英文 `public/locales/en/game-smashup.json:11197`；[Disney 版规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `src/games/smashup/abilities/disney_four_factions.ts:2393-2395,3216-3224`：搜索 Anna/Sven 并按 Anna/Sven 同基地动态加 2 | `src/games/smashup/__tests__/abilities/frozen-card-semantics.test.ts:230-331`：牌库公开搜索与洗牌、弃牌堆搜索、不加 Elsa 条件与 Anna/Sven 加力均断言 | Finding：实现和英中录入曾把 Sven 错写成 Elsa，并把 talent 错写成额外出牌/回收 Marshmallow。现已按卡面与规则书改正。 |
| 卡牌 | frozen | frozen_elsa | 艾莎 | Elsa | minion | 1 | 补审完成 | 原文：`Talent: Play Olaf or a Snowgie from your hand or discard pile as an extra character, OR place Marshmallow from your discard pile into your hand.`；中文卡图 slot 21（`evidence/smashup/smashup-disney-four-factions-preapproval-2026-07-25.md:25-27`）；本地英文 `public/locales/en/game-smashup.json:11201`；[Disney 版规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `src/games/smashup/abilities/disney_four_factions.ts:2397-2417,1650-1680`：额外打出 Olaf/Snowgie 或回收 Marshmallow | `src/games/smashup/__tests__/abilities/frozen-card-semantics.test.ts:273-331`：两分支、合法候选及回手结果断言 | Finding：英中录入曾把 Elsa talent 错写为压低基地上敌方角色力量；实现本身符合卡面，现已修正文案并覆盖回收分支。 |
| 卡牌 | frozen | frozen_act_of_true_love | 真爱的行为 | Act of True Love | action | 1 | 补审完成 | 原文：`Destroy one of your characters. Choose another character from your discard pile and play it as an extra character.`；中文卡图 slot 22（`evidence/smashup/smashup-disney-four-factions-preapproval-2026-07-25.md:25-27`）；本地英文 `public/locales/en/game-smashup.json:11205`；[Disney 版规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `src/games/smashup/abilities/disney_four_factions.ts:2420-2428,630-671`：先摧毁所选己方角色，再从弃牌堆选另一角色获取立即额外出牌 | `src/games/smashup/__tests__/abilities/frozen-card-semantics.test.ts:332-385`：摧毁事件、排除来源角色及额外出牌候选均断言 | 未发现缺口；效果顺序和“另一个角色”限制一致。 |
| 卡牌 | frozen | frozen_big_summer_blowout | 夏天大盛宴 | Big Summer Blowout | action | 1 | 补审完成 | 原文：`Discard a card. Place a character from your discard pile into your hand.`；中文卡图 slot 23（`evidence/smashup/smashup-disney-four-factions-preapproval-2026-07-25.md:25-27`）；本地英文 `public/locales/en/game-smashup.json:11209`；[Disney 版规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `src/games/smashup/abilities/disney_four_factions.ts:2430-2444,665-694`：先弃一张手牌，再选弃牌堆角色回手 | `src/games/smashup/__tests__/abilities/frozen-card-semantics.test.ts:332-385`：弃牌成本和角色回手结果断言 | 未发现缺口；支付弃牌后再选择回收角色。 |
| 卡牌 | frozen | frozen_do_you_want_to_build_a_snowman | 你想和我堆个雪人吗？ | Do You Want to Build a Snowman? | action | 1 | 补审完成 | 原文：`Play Marshmallow, Olaf, or a Snowgie from your discard pile as an extra character.`；中文卡图 slot 24（`evidence/smashup/smashup-disney-four-factions-preapproval-2026-07-25.md:25-27`）；本地英文 `public/locales/en/game-smashup.json:11213`；[Disney 版规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `src/games/smashup/abilities/disney_four_factions.ts:2446-2466,701-735`：限定弃牌堆三种 Frozen 角色并绑定指定卡的立即额外出牌 | `src/games/smashup/__tests__/abilities/frozen-card-semantics.test.ts:332-385`：三种候选筛选并核验额外出牌 UID | 未发现缺口；候选区域、角色种类和额外出牌语义均一致。 |
| 卡牌 | frozen | frozen_frozen_port | 冻结的港口 | Frozen Port | action | 1 | 补审完成 | 原文：`Base modifier. Ongoing: If another player can play a character at another base, they cannot play their first character of each turn here.`；中文卡图 slot 25（`evidence/smashup/smashup-disney-four-factions-preapproval-2026-07-25.md:25-27`）；本地英文 `public/locales/en/game-smashup.json:11217`；[Disney 版规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `src/games/smashup/abilities/disney_four_factions.ts:2964-2976,3125`；静态声明 `src/games/smashup/data/factions/frozen.ts:22`：限制其他玩家首个角色的目标基地 | `src/games/smashup/__tests__/abilities/frozen-card-semantics.test.ts:458-528`：他人首次打出被拦、其他基地和持有者可打、已在其他基地打出角色后可打入此处 | Finding：卡面无 talent；实现和英文 locale 曾错误增加牌库顶天赋。已移除假能力及激活入口，保留 ongoing 限制。 |
| 卡牌 | frozen | frozen_hans_westergaard | 汉斯·韦斯特加德 | Hans Westergaard | action | 1 | 补审完成 | 原文：`Each player reveals a character from their hand, or reveals that they have no characters. Shuffle all revealed characters into their owners' decks.`；中文卡图 slot 26（`evidence/smashup/smashup-disney-four-factions-preapproval-2026-07-25.md:25-27`）；本地英文 `public/locales/en/game-smashup.json:11221`；[Disney 版规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `src/games/smashup/abilities/disney_four_factions.ts:2468-2488,868-918`：逐玩家公开角色或无角色，并把已展示角色洗回各自牌库 | `src/games/smashup/__tests__/abilities/frozen-card-semantics.test.ts:386-457`：多人选择分别洗回；无角色分支公开空手牌结果且不洗牌 | 未发现缺口；逐玩家展示与牌主归属洗牌一致。 |
| 卡牌 | frozen | frozen_let_it_go | 放手吧 | Let It Go | action | 2 | 补审完成 | 原文：`Look at the top three cards of your deck. Draw one, then place the rest into your discard pile and/or back on top of your deck in any order.`；中文卡图 slot 27（`evidence/smashup/smashup-disney-four-factions-preapproval-2026-07-25.md:25-27`）；本地英文 `public/locales/en/game-smashup.json:11225`；[Disney 版规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `src/games/smashup/abilities/disney_four_factions.ts:2490-2506,740-850`：抽一张，其余可分别弃置或留顶并排序 | `src/games/smashup/__tests__/abilities/frozen-card-semantics.test.ts:92-205`：抽牌、余牌弃置/留顶和多张排序均核验最终状态 | Finding：排序步骤继承多选和跳过配置，选定顺序会被忽略；现排序阶段改为强制单选且无多余跳过按钮。 |
| 卡牌 | frozen | frozen_lock_the_gates | 锁上大门 | Lock the Gates | action | 1 | 补审完成 | 原文：`Base modifier. Ongoing: Your characters here cannot be destroyed by other players' cards. Talent: Look at the top card of your deck. Discard it or put it back on top of your deck.`；中文卡图 slot 28（`evidence/smashup/smashup-disney-four-factions-preapproval-2026-07-25.md:25-27`）；本地英文 `public/locales/en/game-smashup.json:11229`；[Disney 版规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `src/games/smashup/abilities/disney_four_factions.ts:2937-2943,3001-3017`：保护控制者角色免于他人摧毁，并提供弃置或保留顶牌天赋 | `src/games/smashup/__tests__/abilities/frozen-card-semantics.test.ts:458-528`：只保护己方免摧毁，弃置和保留牌库顶分支均完成 | Finding：英文类别原文曾误写 `Base talent`；已统一改为 `Base modifier`，效果无其他缺口。 |
| 卡牌 | frozen | frozen_reindeers_are_better_than_people | 驯鹿的心地比人好 | Reindeers Are Better Than People | action | 2 | 补审完成 | 原文：`Search your deck and/or discard pile for a character. Shuffle your deck if you searched it. If that card has power 3 or less, play it as an extra character; otherwise, discard it.`；中文卡图 slot 29（`evidence/smashup/smashup-disney-four-factions-preapproval-2026-07-25.md:25-27`）；本地英文 `public/locales/en/game-smashup.json:11233`；[Disney 版规则书](https://www.rulespal.com/smash-up-disney-edition/rulebook) | `src/games/smashup/abilities/disney_four_factions.ts:2508-2525,1336-1400`：搜索牌库或弃牌堆；力量≤3绑定立即额外出牌，否则从牌库搜索时弃置并洗牌 | `src/games/smashup/__tests__/abilities/frozen-card-semantics.test.ts:361-403`：牌库低/高力量和弃牌堆低力量分支断言 | 未发现缺口；力量 3 边界、牌库重洗和弃置结果符合原文。 |
| 基地 | frozen | base_ice_palace | 冰宫 | Ice Palace | base | 1 | 补审完成 | 原文：`Breakpoint 22 - VPs: 4, 2, 1. Characters here cannot be destroyed or moved by other players' cards.`；中文基地图 slot 8（`evidence/smashup/2026-09-19-frozen-reaudit.md:27-30`）；本地英文 `public/locales/en/game-smashup.json:11365` | `src/games/smashup/data/factions/frozen.ts:30`；`src/games/smashup/abilities/disney_four_factions.ts:2945-2950`：静态阈值/VP 与角色摧毁、移动保护 | `src/games/smashup/__tests__/abilities/frozen-card-semantics.test.ts:458-528`：阈值 22、VP 4/2/1，保护只阻止其他玩家的摧毁/移动 | 未发现缺口；基地数值和牌面保护范围一致。 |
| 基地 | frozen | base_arendelle | 阿伦黛尔 | Arendelle | base | 1 | 补审完成 | 原文：`Breakpoint 20 - VPs: 3, 2, 1. After you play a character here, you may look at the top two cards of your deck, draw one, and place the other into your discard pile.`；中文基地图 slot 9（`evidence/smashup/2026-09-19-frozen-reaudit.md:27-30`）；本地英文 `public/locales/en/game-smashup.json:11369` | `src/games/smashup/data/factions/frozen.ts:31`；`src/games/smashup/abilities/disney_four_factions.ts:2978-2999`：基地数值及己方角色打入后的可选顶二抽一弃一触发 | `src/games/smashup/__tests__/abilities/frozen-card-semantics.test.ts:529-550`：触发玩家从两张顶牌中抽取一张，另一张进入弃牌堆 | 未发现缺口；触发对象、选择权和牌库去向符合原文。 |
| 卡牌 | lion_king | lion_king_lion_cub | 幼狮 | Lion Cub | minion | 4 | 补审完成 | 原文（卡图 slot 30）：“特殊：当此牌从基地进入弃牌堆时，从你的牌库搜寻一张力量 4 或更低的角色，将其展示并置入手牌。然后洗牌。” | `disney_four_factions.ts:2191,3327-3336` | `lion-king-supplemental-object-coverage.test.ts:80`：离场触发、力量门槛、展示入手、洗牌 | 通过；特殊效果在从基地进入弃牌堆时触发。 |
| 卡牌 | lion_king | lion_king_rafiki | 拉飞奇 | Rafiki | minion | 1 | 补审完成 | 原文（卡图 slot 31）：“天赋：将一个力量 2 或更少的角色从你的弃牌堆放到你的手上。” | `disney_four_factions.ts:2775,3318` | `lion-king-supplemental-object-coverage.test.ts:106`：只回收力量 2 或更低角色 | 通过；天赋入口和弃牌筛选符合卡面。 |
| 卡牌 | lion_king | lion_king_timon_and_pumbaa | 丁满和彭彭 | Timon and Pumbaa | minion | 1 | 补审完成 | 原文（卡图 slot 32）：“天赋：将你弃牌堆中的一张牌置于牌库底。如果这张牌是哈库拉·马塔塔，则改为将它置入手牌。” | `disney_four_factions.ts:2779,3319,1347-1371` | `lion-king-supplemental-object-coverage.test.ts:106`：普通牌入牌库底、哈库拉·马塔塔回手 | 通过；牌种分支和最终牌区符合卡面。 |
| 卡牌 | lion_king | lion_king_zazu | 沙祖 | Zazu | minion | 1 | 补审完成 | 原文（卡图 slot 33）：“天赋：你在这里的另一个角色获得 +2 力量直到回合结束；或者，如果木法沙在你的弃牌堆，你可以抽一张牌。” | `disney_four_factions.ts:2797,3320` | `lion-king-supplemental-object-coverage.test.ts:145`：无木法沙时选角色，有木法沙时可加力或抽牌 | 通过；两个条件分支都能完成。 |
| 卡牌 | lion_king | lion_king_nala | 娜娜 | Nala | minion | 1 | 补审完成 | 原文（卡图 slot 34）：“持续：如果幼狮在你的弃牌堆，这个角色获得 +2 力量。” | `disney_four_factions.ts:3550` | `lion-king-supplemental-object-coverage.test.ts:196`：有无幼狮弃牌时力量变化 | 通过；只按控制者自己的弃牌堆计算。 |
| 卡牌 | lion_king | lion_king_simba | 辛巴 | Simba | minion | 1 | 补审完成 | 原文（卡图 slot 35）：“持续：如果木法沙在你的弃牌堆，这个角色获得 +2 力量。特殊：这个角色从场上进入弃牌堆后，你可以重洗它进你的牌库。” | `disney_four_factions.ts:2822,3321-3349,3557` | `lion-king-supplemental-object-coverage.test.ts:196`：力量条件和离场洗回牌库 | 通过；持续修正与特殊回牌分别核验。 |
| 卡牌 | lion_king | lion_king_mufasa | 木法沙 | Mufasa | minion | 1 | 补审完成 | 原文（卡图 slot 36）：“特殊：这个角色从场上进入弃牌堆后，放置至多四枚 +1 力量指示器到你的一个角色身上。” | `disney_four_factions.ts:2859,3336,3352` | `lion-king-supplemental-object-coverage.test.ts:227`：离场后选择 0–4 枚 | 通过；旧审计误写成“弃牌触发使荣耀石加力”，现已更正，木法沙是给己方角色放标记。 |
| 卡牌 | lion_king | lion_king_circle_of_life | 生命的循环 | Circle of Life | action | 2 | 补审完成 | 原文（卡图 slot 37）：“角色装备。打出到你的角色身上。特殊：这个角色进入弃牌堆后，你可以从你的手上或弃牌堆打出一个力量3或更少的其他角色作为额外角色。” | `disney_four_factions.ts` 及 `extraPlay.ts` | `lion-king-supplemental-object-coverage.test.ts`：真实摧毁、响应、选择弃牌堆其他角色并落基地；排除宿主及超力量角色 | 旧审计只检查触发事件，未覆盖离场后的响应与最终出牌；现按离场快照核对附着关系，提供一次手牌或弃牌堆选择。 |
| 卡牌 | lion_king | lion_king_hakuna_matata | 哈库拉·马塔塔 | Hakuna Matata | action | 1 | 补审完成 | 原文（卡图 slot 38）：“抽 2 张牌。如果丁满和彭彭在你的弃牌堆，你可以将其置入手牌。” | `disney_four_factions.ts:2878,3322` | `lion-king-supplemental-object-coverage.test.ts:176`：抽 2 张及可选回收 | 通过；抽牌与回收分支均验证。 |
| 卡牌 | lion_king | lion_king_he_lives_in_you | 他活在你心中 | He Lives In You | action | 1 | 补审完成 | 原文（卡图 slot 39）：“基地神器。持续：你在这里的每个角色获得 +1 力量。如果木法沙在你的弃牌堆，每个角色获得 +2 力量代替。” | `disney_four_factions.ts:3564-3573` | `lion-king-supplemental-object-coverage.test.ts:406`：全体己方角色 +1/+2 | 通过；额外力量由此牌提供，不属于荣耀石。 |
| 卡牌 | lion_king | lion_king_hyenas_den | 鬣狗巢穴 | Hyena's Den | action | 1 | 补审完成 | 原文（卡图 slot 40）：“基地神器。天赋：一个你在这里的角色获得 +2 力量直到回合结束。特殊：这个基地计分后，如果木法沙在你的弃牌堆，你可以移动这张牌到另一个基地。” | `disney_four_factions.ts:3353-3387` | `lion-king-supplemental-object-coverage.test.ts:406`：己方临时加力和计分后移动 | 通过；天赋目标和移动基地分支均核验。 |
| 卡牌 | lion_king | lion_king_just_cant_wait_to_be_king | 迫不及待想成为国王 | Just Can't Wait to Be King | action | 1 | 补审完成 | 原文（卡图 slot 41）：“在你的一个角色上放置两枚 +1 力量标记。如果木法沙在你的弃牌堆，改为放置四枚。” | `disney_four_factions.ts:2890,3323` | `lion-king-supplemental-object-coverage.test.ts:250`：按木法沙弃牌条件放置两枚或四枚 | 通过；增量和条件分支符合卡面。 |
| 卡牌 | lion_king | lion_king_scar | 刀疤 | Scar | action | 1 | 补审完成 | 原文（卡图 slot 42）：“摧毁另一位玩家一个力量 5 或更低的角色，或者摧毁一个你的角色来抽取等同它力量的牌。” | `disney_four_factions.ts:2894,3324` | `lion-king-supplemental-object-coverage.test.ts:267`：敌方力量门槛和己方牺牲抽牌 | 通过；按目标力量和控制者区分两种效果。 |
| 卡牌 | lion_king | lion_king_the_hyenas | 鬣狗 | The Hyenas | action | 1 | 补审完成 | 原文（卡图 slot 43）：“摧毁一个力量 3 或更低的角色。如果木法沙在你的弃牌堆，抽 1 张牌，然后你可以打出一个额外行动。” | `disney_four_factions.ts:2908,3325` | `lion-king-supplemental-object-coverage.test.ts:292`：先摧毁，再抽牌并授予可跳过的额外行动 | 通过；结算次序和额外行动入口核验。 |
| 卡牌 | lion_king | lion_king_wildebeest_stampede | 牛羚踩踏 | Wildebeest Stampede | action | 2 | 补审完成 | 原文（卡图 slot 44）：“摧毁你的一个角色。从你的牌库搜寻一个角色，展示它，洗牌，然后将其作为额外角色打出。” | `disney_four_factions.ts:2918,3326` | `lion-king-supplemental-object-coverage.test.ts:321`：牺牲、公开搜索、洗牌和同基地额外打出 | 通过；牌库角色公开且在牺牲角色所在基地打出。 |
| 基地 | lion_king | base_jungle_paradise | 丛林乐园 | Jungle Paradise | base | 1 | 补审完成 | 原文（基地卡图 slot 6）：“Breakpoint 22；VP：4/3/1。每回合一次，你打出一个角色到这里后，如果你弃牌堆中有力量 4 或更高的角色，你可以在它身上放置一枚 +1 力量标记。” | `lion_king.ts`；`disney_four_factions.ts:3429-3434` | `lion-king-supplemental-object-coverage.test.ts:370`：阈值、名次奖励、弃牌门槛和每回合限制 | 通过；只给刚打出的己方角色放标记。 |
| 基地 | lion_king | base_pride_rock | 荣耀石 | Pride Rock | base | 1 | 补审完成 | 原文（基地卡图 slot 7）：“Breakpoint 19；VP：3/2/1。这个基地计分后，赢家可以将自己在这里的一个角色，或自己弃牌堆中的一个角色，放入手牌。” | `lion_king.ts`；`disney_four_factions.ts:3436-3482` | `lion-king-supplemental-object-coverage.test.ts:441`；`smashup-lion-king-supplemental-audit.e2e.ts:166`：真实计分后仅赢家回收角色 | 通过；旧审计把荣耀石写成“额外力量”是错误结论；加力效果属于 He Lives in You。 |
| 卡牌 | mulan | mulan_cri_kee | 克里基 | Cri-Kee | minion | 1 | 补审完成 | 原文（卡图 slot 45）：“如果你有另一个角色在这里，你可以额外打出一个力量 3 或更少的角色。” | `mulan.ts`；`disney_four_factions.ts:2935,3389` | `mulan-supplemental-object-coverage.test.ts:170`：有己方角色时给力量 3 上限额度，无己方角色时不授予 | 通过；前置条件和力量门槛符合卡面。 |
| 卡牌 | mulan | mulan_mushu | 木须 | Mushu | minion | 3 | 补审完成 | 原文（卡图 slot 46）：“你可以放置一枚 +1 力量指示器在这里的另一个角色身上。” | `disney_four_factions.ts:2941,3390` | `mulan-supplemental-object-coverage.test.ts:86`：显示跳过项，能选同基地对手角色 | 修复缺口：原实现把卡面“可以”做成强制选择，已增加可跳过分支。 |
| 卡牌 | mulan | mulan_chien_po | 金宝 | Chien Po | minion | 1 | 补审完成 | 原文（卡图 slot 47）：“直到你下一个回合开始，这张牌所在基地的你的角色不能被其他玩家的牌影响。持续：每回合一次，你在这个角色身上放置一枚 +1 力量指示器后，抽一张牌。” | `disney_four_factions.ts:3079-3137,3391,3484-3491` | `mulan-supplemental-object-coverage.test.ts:106`：当前己方角色保护至下回合；只在金宝自身获标记后抽牌 | 修复缺口：补上打出时的有期限保护，并把持续抽牌限定到这张金宝自身。 |
| 卡牌 | mulan | mulan_ling | 宁 | Ling | minion | 1 | 补审完成 | 原文（卡图 slot 48）：“你可以在这里打出一个力量 2 或更少的角色。持续：每回合一次，你在这个角色身上放置一枚 +1 力量指示器后，抽一张牌。” | `disney_four_factions.ts:2953,3079-3096,3392,3484-3491` | `mulan-supplemental-object-coverage.test.ts:170`：额外额度限制在此基地且力量不高于 2 | 通过；额外出牌限制及自身标记触发抽牌范围符合卡面。 |
| 卡牌 | mulan | mulan_yao | 尧 | Yao | minion | 1 | 补审完成 | 原文（卡图 slot 49）：“你可以摧毁这里一个力量 2 或更少的角色。持续：每回合一次，你在这个角色身上放置一枚 +1 力量指示器后，抽一张牌。” | `disney_four_factions.ts:2957,3079-3096,3393,3484-3491` | `mulan-supplemental-object-coverage.test.ts:258`：只显示此处力量 2 或更低目标并可跳过 | 通过；目标基地、力量限制和持续抽牌主体符合卡面。 |
| 卡牌 | mulan | mulan_li_shang | 李翔 | Li Shang | minion | 2 | 补审完成 | 原文（卡图 slot 50）：“天赋：放置一枚 +1 力量指示器在这里的另一个角色身上。” | `mulan.ts`；`disney_four_factions.ts:2968,3394` | `mulan-supplemental-object-coverage.test.ts:68`：作为天赋激活，可选择己方或对手另一角色 | 修复缺口：旧入口错误注册为打出能力且只允许己方目标；现改为天赋并接受任意另一角色。 |
| 卡牌 | mulan | mulan_mulan | 木兰 | Mulan | minion | 1 | 补审完成 | 原文（卡图 slot 51）：“天赋：如果本回合你在这个角色身上放置过一枚 +1 力量指示器，你可以打出一个额外行动，或抽一张牌。” | `disney_four_factions.ts:2977,3098-3117,3161-3164,3395` | `mulan-supplemental-object-coverage.test.ts:198`；`smashup-disney-four-factions-baymax-frozen-lion-mulan.e2e.ts:226`：页面显示二选一并完成抽牌分支 | 通过；只在本回合由己方放置标记后开放天赋。 |
| 卡牌 | mulan | mulan_avalanche | 雪崩 | Avalanche | action | 1 | 补审完成 | 原文（卡图 slot 52）：“选择一个基地。丢弃一张牌，将那里所有力量 3 或更低的角色洗入其拥有者的牌库。” | `disney_four_factions.ts:1317-1362,2993-3010,3396`；中英文卡面 `game-smashup.json:11280,11323` | `mulan-supplemental-object-coverage.test.ts:391`；`smashup-mulan-avalanche-supplemental-audit.e2e.ts:16`：真实出牌、弃牌、按角色拥有者洗牌和保留力量 4 角色 | 修复缺口：原实现摧毁进弃牌堆且中英文卡面同样写错；现使用受保护效果校验并按各自拥有者洗入牌库。 |
| 卡牌 | mulan | mulan_be_a_man | 成为一个男人 | Be a Man | action | 1 | 补审完成 | 原文（卡图 slot 53）：“基地神器。天赋：放置一枚 +1 力量指示器到你在这里的至多两个角色身上。” | `disney_four_factions.ts:3012-3023,3397` | `mulan-supplemental-object-coverage.test.ts:370`：可跳过且只出现此处己方两名角色 | 修复缺口：原交互不允许零选择；现支持“至多两个”包含零个。 |
| 卡牌 | mulan | mulan_call_up_new_recruits | 招收新兵 | Call Up New Recruits | action | 1 | 补审完成 | 原文（卡图 slot 54）：“打出一个力量 4 或更少的角色，或抽两张牌。” | `disney_four_factions.ts:3025-3039,3398,2034-2065` | `mulan-supplemental-object-coverage.test.ts:231`：两种模式及抽两张结果 | 通过；额外角色力量上限和抽牌数量正确。 |
| 卡牌 | mulan | mulan_dragon_cannon | 飞龙巨炮 | Dragon Cannon | action | 2 | 补审完成 | 原文（卡图 slot 55）：“摧毁一个力量 3 或更少的角色。” | `disney_four_factions.ts:3041-3049,3399` | `mulan-supplemental-object-coverage.test.ts:231`：力量 3 目标可选并摧毁，力量 4 目标不出现 | 通过；全场力量筛选正确。 |
| 卡牌 | mulan | mulan_family_sword | 家族之剑 | Family Sword | action | 1 | 补审完成 | 原文（卡图 slot 56）：“角色装备。持续：这个角色获得 +3 力量。” | `mulan.ts`；`disney_four_factions.ts:3611-3615` | `mulan-supplemental-object-coverage.test.ts:276`：装备后有效力量 +3 | 通过；力量修正绑定受装备角色。 |
| 卡牌 | mulan | mulan_group_training | 集体训练 | Group Training | action | 1 | 补审完成 | 原文（卡图 slot 57）：“放置一枚 +1 力量指示器到每个你的角色身上。” | `disney_four_factions.ts:3051-3057,3400` | `mulan-supplemental-object-coverage.test.ts:276`：跨基地给己方每名角色各放一枚，不影响对手 | 通过；全场己方范围正确。 |
| 卡牌 | mulan | mulan_prepare_to_fight | 准备战斗 | Prepare to Fight | action | 2 | 补审完成 | 原文（卡图 slot 58）：“放置两枚 +1 力量指示器到你的一个角色身上。抽一张牌。” | `disney_four_factions.ts:3059-3062,3401` | `mulan-supplemental-object-coverage.test.ts:294`：己方目标获得两枚且抽一张 | 通过；标记数量、目标控制者和抽牌数量符合卡面。 |
| 卡牌 | mulan | mulan_shan_yu | 单于 | Shan Yu | action | 1 | 补审完成 | 原文（卡图 slot 59）：“特殊：一个基地计分前，摧毁一个力量不高于你在这里一个角色力量的角色。” | `disney_four_factions.ts:3064-3077,3402` | `mulan-supplemental-object-coverage.test.ts:419`：有己方角色时按其力量限定目标；没有己方角色时不产生目标 | 修复缺口：原实现无己方角色时把敌方力量 0 角色误纳入目标。 |
| 基地 | mulan | base_training_camp | 训练营 | Training Camp | base | 1 | 补审完成 | 原文（基地卡图 slot 4）：“Breakpoint 25；VP：5/3/2。在你的回合开始时，你可以在这里一个你的角色身上放置一枚 +1 力量标记。” | `mulan.ts`；`disney_four_factions.ts:3506-3525` | `mulan-supplemental-object-coverage.test.ts:305`：回合开始可选且只列己方角色 | 修复缺口：旧错误注册为加标记后抽牌；现按回合开始触发可选放置。 |
| 基地 | mulan | base_forbidden_city | 紫禁城 | Forbidden City | base | 1 | 补审完成 | 原文（基地卡图 slot 5）：“Breakpoint 19；VP：3/3/2。每回合你第一次在这里打出一个角色后，你可以打出一个额外行动。” | `mulan.ts`；`disney_four_factions.ts:3528-3534` | `mulan-supplemental-object-coverage.test.ts:330`：首次打出授予可选额外行动，第二次不触发 | 修复缺口：旧实现漏掉额外行动并错误添加保护效果。 |
| 卡牌 | aliens | alien_supreme_overlord | 外星霸主 | Supreme Overlord | minion | 1 | 补审完成 | 原文（卡图 slot 24）：“你可以将一个随从返回其拥有者的手上。” | `abilities/aliens.ts:544-612`：列出全场随从并通过返回事件送到各自拥有者手牌。 | `abilities/aliens.test.ts:315`：选择场上目标后生成回手事件；常规定向测试通过。 | 未发现缺口；任意基地目标与拥有者归属符合原文。 |
| 卡牌 | aliens | alien_invader | 侵略者 | Invader | minion | 2 | 补审完成 | 原文（卡图 slot 25）：“获得1VP。” | `abilities/aliens.ts:492,687-700`：随从打出时为打出者授予 1 VP。 | `abilities/aliens.test.ts:133`：打出后产生一项数量为 1、归属打出者的 VP 事件。 | 未发现缺口；效果一次性授予 1 VP。 |
| 卡牌 | aliens | alien_scout | 侦察兵 | Scout | minion | 3 | 补审完成 | 原文（卡图 slot 26）：“特殊：在这个基地计分后，你可以将这个随从放回手牌而非弃牌堆。” | `abilities/aliens.ts:475-479,495,754-790`：只在该 Scout 所在基地计分后建立逐实例回手交互。 | `abilities/aliens.test.ts:679-747`；`afterScoring-chain-propagation.test.ts:119,174,258`：打出时不提前触发；计分链保留 Scout 回手交互并延后清理。 | 未发现缺口；时机为所在基地计分后，特殊回手不提前发生。 |
| 卡牌 | aliens | alien_collector | 收集者 | Collector | minion | 4 | 补审完成 | 原文（卡图 slot 27）：“你可以将这个基地的一个力量为3或以下的随从返回其拥有者的手上。” | `abilities/aliens.ts:488-491,614-685`：只筛选本基地力量≤3 的随从；现行勘误已撤回“非 Collector”限制，故允许目标为 Collector。 | `abilities/aliens.test.ts:152,173,219`；`smashup-base-minion-selection.e2e.ts:2135`：真实页面可选另一张 Collector；力量>3 不可选，选中者进入原拥有者手牌。 | 修复缺口：移除过期的非 Collector 排除条件，并修正跨基地目标泄漏；依据 [AEG 当前 Collector 勘误](https://smashup-rulebook.alderac.com/wiki/Aliens)。 |
| 卡牌 | aliens | alien_invasion | 入侵 | Invasion | action | 1 | 补审完成 | 原文（卡图 slot 28）：“移动一个随从到另一个基地。” | `abilities/aliens.ts:792-883,1075-1089`：两步选择随从和不同目标基地后生成移动事件。 | `alienAuditFixes.test.ts:468-589`；`smashup-base-minion-selection.e2e.ts:2303`：玩家点选随从和基地后，随从确实出现在目标基地。 | 未发现缺口；来源和目标基地选择均按原文结算。 |
| 卡牌 | aliens | alien_disintegrator | 分解者 | Disintegrator | action | 2 | 补审完成 | 原文（卡图 slot 29）：“将一个力量为3或以下的随从放到它的拥有者的牌库底。” | `abilities/aliens.ts:507-510,1111-1194`：限制力量≤3，并以拥有者为牌库底目的地。 | `abilities/aliens.test.ts:364`；审计专项 `alienAuditFixes.test.ts:162`：有效目标生成 `CARD_TO_DECK_BOTTOM` 结算。 | 未发现缺口；力量上限和归属者牌库均符合原文。 |
| 卡牌 | aliens | alien_beam_up | 光束捕捉 | Beam Up | action | 2 | 补审完成 | 原文（卡图 slot 30）：“将一个随从返回其拥有者的手上。” | `abilities/aliens.ts:511-514,1196-1271`：选择任意合法场上随从并按 owner 回手。 | 审计专项 `alienAuditFixes.test.ts:179-199`：直接点选后发出回手事件，目标归还其拥有者。 | 未发现缺口；目标范围和返回归属符合原文。 |
| 卡牌 | aliens | alien_probe | 探究 | Probe | action | 1 | 补审完成 | 原文（卡图 slot 33）：“查看一位玩家的手牌并选择一张随从卡。那个玩家弃掉这张随从。” | `abilities/aliens.ts:519-522,1324-1455`：先选另一位玩家，再展示手牌，仅允许选择随从弃置；中英文现行文案明确“另一位玩家”。 | `abilities/aliens.test.ts:378,426,468,520,557`：单 / 多对手、单张候选、无随从手牌及目标弃牌分支通过。 | 修复文案缺口：把含糊的“一位玩家”明确为“另一位玩家”；效果和手牌归属符合规则。 |
| 卡牌 | aliens | alien_crop_circles | 麦田怪圈 | Crop Circles | action | 1 | 补审完成 | 原文（卡图 slot 31）：“选择一个基地。返回每个在这个基地上的随从到它的拥有者的手上。” | `abilities/aliens.ts:515-518,1273-1322`：选择基地后为其所有随从逐一生成按拥有者归还事件。 | `abilities/aliens.test.ts:605,627`：己方与对手随从都离开目标基地并回到各自拥有者手牌。 | 未发现缺口；目标基地全体随从与各自归属均正确。 |
| 卡牌 | aliens | alien_terraform | 适居化 | Terraforming | action | 1 | 补审完成 | 原文（卡图 slot 34）：“在基地牌库中寻找一个基地。将它与场中的一个基地交换（弃掉那里在上的所有战术），之后将基地牌库洗牌。你可以额外打出一张随从到这个新基地上。” | `abilities/aliens.ts:523-526,966-1110`；`domain/reduce.ts:844-914`：替换时保留基地上的行动、随从、埋葬卡和泰坦；不再分离 / 弃掉基地行动，且保留泰坦状态。卡面冲突按 [AEG Terraforming 勘误与澄清](https://smashup-rulebook.alderac.com/wiki/Aliens) 执行。 | `abilities/aliens.test.ts:248-313`：基地行动、随从、埋葬卡以及泰坦标记 / 天赋 / 元数据 / 位置在替换后保留；`alienAuditFixes.test.ts:256-452` 覆盖三步替换和额外随从分支。 | 修复缺口：删除过期“弃掉战术”实现，并保留被替换基地上的行动与泰坦；符合当前官方裁定。 |
| 卡牌 | aliens | alien_abduction | 绑架 | Abduction | action | 1 | 补审完成 | 原文（卡图 slot 35）：“将一个随从返回其拥有者的手上。打出一张额外的随从。” | `abilities/aliens.ts:527-530,1458-1536`：先按目标 owner 回手，再授予额外随从额度；无合法目标时仍保留额外打出效果。 | 审计专项 `alienAuditFixes.test.ts:454-466`：返回事件和额外随从额度同时产生。 | 未发现缺口；回手与额外打出均执行。 |
| 卡牌 | aliens | alien_jammed_signal | 糟糕的信号 | Jammed Signal | action | 1 | 补审完成 | 原文（卡图 slot 32）：“打出到基地上。持续：所有玩家无视这个基地的能力。” | `abilities/aliens.ts:531-537`：基地上的该行动抑制常规和扩展基地能力；中英文卡面改为当前官方“该基地能力被取消”表述，英文名称统一为单数。 | `abilities/aliens.test.ts:69,98`：常规 `onActionPlayed` 与扩展 `onMinionDestroyed` 基地触发均被抑制。 | 修复文案漂移：同步 [AEG 当前 Jammed Signal 勘误](https://smashup-rulebook.alderac.com/wiki/Aliens)；两类基地能力均被取消。 |
| 基地 | aliens | base_the_homeworld | 家园 | The Homeworld | base | 1 | 补审完成 | 原文（基地卡图 slot 1）：“每当有一个随从打出到这里后，它的拥有者可以额外打出一个力量为2或以下的随从。” | `domain/baseAbilities.ts:1393-1402`：按玩家本回合在此基地已打出的次数，只在首次后授予力量≤2 的额外随从；中英文文案同步“一回合一次”。官方功能勘误见 [AEG 外星人规则](https://smashup-rulebook.alderac.com/wiki/Aliens)。 | `bases/homeworld-base.test.ts:33,84,105,127`：首次触发、同玩家第二次不触发、另一玩家各自可触发、POD 共用能力。 | 修复缺口：原实现未限制次数；现按每位玩家每回合一次执行。 |
| 基地 | aliens | base_the_mothership | 母舰 | The Mothership | base | 1 | 补审完成 | 原文（基地卡图 slot 5）：“在这个基地计分后，冠军可以返回他在这里的一张力量为3或以下的随从到手牌。” | `domain/baseAbilities.ts:1404-1467`：计分后由冠军选择其控制且力量≤3 的随从；“返回”按卡牌拥有者归手牌，见 [AEG Return 术语](https://smashup-rulebook.alderac.com/wiki/Terms_and_Phrases)。中英文卡面已明确 owner。 | `bases/mothership-base.test.ts:25,46,72,94,115,132,148,166`；`afterScoring-chain-propagation.test.ts:119,174`：可选回手、失效目标、冠军控制的对手卡回到原 owner 手牌，计分链继续收口。 | 修复缺口：被控制的对手随从原先会进冠军手牌；现返回原拥有者手牌。 |
| 卡牌 | astroknights | astroknights_block_the_probe | 阻止探解 | Block the Probe | action | 2 | 补审完成 | Choose a minion. It gains +2 power until the end of the turn. Special: You may play this card before a base scores. | simpleAbility:onPlay: abilityRegistry.resolveAbility; simpleAbility:special: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:179` 宇宙武士的阻止探解选择任意随从并给 +2 临时力量 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:201` · 02892836638140a5 |
| 卡牌 | astroknights | astroknights_hidden_base | 隐蔽基地 | Hidden Base | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | astroknights | astroknights_recycle_the_trash | 垃圾回收 | Recycle the Trash | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | astroknights | astroknights_yield_to_rage | 狂怒支配 | Yield to Rage | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | astroknights | astroknights_laser_sword | 激光剑 | Laser Sword | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | astroknights | astroknights_prepare_for_battle | 战斗准备 | Prepare for Battle | action | 1 | 补审完成 | Reveal the top three cards of your deck. Draw two of them and return the other to the top or bottom of your deck. | simpleAbility:onPlay: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:1585` 战斗准备让玩家决定未选牌放在牌库顶或底 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:206` · a049f87a9ed26f2e |
| 卡牌 | astroknights | astroknights_use_the_fours | 使用“似”原力 | Use the Fours | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | astroknights | astroknights_its_a_trap | 这是个陷阱！ | It's a Trap! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | astroknights | astroknights_annoying_alien | 恼人的外星 | Annoying Alien | minion | 1 | 补审完成 | Talent: Name a minion. All minions here with that name get -2 power until the start of your next turn. | simpleAbility:talent: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:1515` 恼人的外星让玩家选随从名称，并在其控制者下回合开始前持续减力 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:209` · 2eff955084b2a71c |
| 卡牌 | astroknights | astroknights_pupoks | 帕伯克人 | Pupoks | minion | 1 | 补审完成 | Talent: Lose 1 VP to reveal the top three cards of your deck and draw them. You may play one of them as an extra card. | simpleAbility:talent: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:1785` 帕伯克人只给三张刚抓的牌中玩家选择的一张额外出牌额度 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:210` · 767de35be5067309 |
| 卡牌 | astroknights | astroknights_alien_guru | 外星人大师 | Alien Guru | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | astroknights | astroknights_walking_carpet | 自主地毯 | Walking Carpet | minion | 1 | 补审完成 | Special: Before this base scores, if you are not winning, you may play an action that directly increases the power of this minion. | simpleAbility:special: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:1879` 自主地毯只在未领先时提供指定其自身为目标的加力行动 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:212` · 4b6541aaf5af6ff4 |
| 卡牌 | astroknights | astroknights_scoundrel | 恶棍 | Scoundrel | minion | 1 | 补审完成 | Talent: Move this minion and another one of your minions here to another base. | simpleAbility:talent: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:291` 宇宙武士的恶棍天赋会选择另一己方随从和目标基地 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:213` · 7022a06b5be57a5a |
| 卡牌 | astroknights | astroknights_ghost_knight | 幽灵武士 | Ghost Knight | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | astroknights | astroknights_mannersbot | 礼仪机器人 | Mannersbot | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | astroknights | astroknights_space_prince | 太空王子 | Space Prince | minion | 1 | 补审完成 | Talent: Play an extra action that directly increases the power of one of your minions. | simpleAbility:talent: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:1849` 太空王子可从手牌选择已知的任意直接加力行动作为额外行动 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:216` · 947e2a4f46c3c1a1 |
| 卡牌 | astroknights | astroknights_space_knight | 太空武士 | Space Knight | minion | 1 | 补审完成 | Talent: Reveal the top three cards of your deck. You may draw one action from the revealed cards. Return the rest in any order. | simpleAbility:talent: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:1617` 太空武士无行动牌可抓时仍允许重排三张剩余牌 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:217` · 207262d4ccb904fe |
| 卡牌 | astroknights | astroknights_astro_robot | 宇航机器人 | Astro Robot | minion | 1 | 待补审 |  |  |  |  |
| 基地 | astroknights | base_no_moon | 非月球 | No-Moon | base | 1 | 补审完成 | Before this base scores, destroy a random other base (replace it normally). | baseNoMoonBeforeScoring → BASE_CLEARED 和 BASE_REPLACED；修复后每轮扫描从同一批次起点开始。 | `abilities/cease-and-desist.test.ts:1279` Cease and Desist 八个基地能力都有对象级消费点 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:257` · 75c5ab4fb39bf94d |
| 基地 | astroknights | base_hive_of_scum_and_villainy | 渣渣和坏蛋的老巢 | Hive of Scum and Villainy | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians | ancient_egyptians_mummy | 木乃伊 | Mummy | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians | ancient_egyptians_pyramid_engineer | 金字塔工程师 | Pyramid Engineer | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians | ancient_egyptians_priest_of_anubis | 阿努比斯祭司 | Priest of Anubis | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians | ancient_egyptians_pharaoh | 法老 | Pharaoh | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians | ancient_egyptians_lost_knowledge | 失落知识 | Lost Knowledge | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians | ancient_egyptians_you_can_take_it_with_you | 随身带走 | You Can Take It With You | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians | ancient_egyptians_plague_of_locusts | 蝗灾 | Plague of Locusts | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians | ancient_egyptians_mummy_strength | 木乃伊之力 | Mummy Strength | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians | ancient_egyptians_tomb_trap | 墓穴陷阱 | Tomb Trap | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians | ancient_egyptians_ancient_curse | 远古诅咒 | Ancient Curse | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians | ancient_egyptians_blessing_of_anubis | 阿努比斯的祝福 | Blessing of Anubis | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians | ancient_egyptians_seal_the_tomb | 封印墓穴 | Seal the Tomb | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians | sphinx | 狮身人面像 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | ancient_egyptians | base_pyramids | 金字塔 | Pyramids | base | 1 | 待补审 |  |  |  |  |
| 基地 | ancient_egyptians | base_star_portal | 星界之门 | Star Portal | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians_pod | ancient_egyptians_mummy_pod | 木乃伊 | Mummy | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians_pod | ancient_egyptians_pyramid_engineer_pod | 金字塔工程师 | Pyramid Engineer | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians_pod | ancient_egyptians_priest_of_anubis_pod | 阿努比斯祭司 | Priest of Anubis | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians_pod | ancient_egyptians_pharaoh_pod | 法老 | Pharaoh | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians_pod | ancient_egyptians_lost_knowledge_pod | 失落知识 | Lost Knowledge | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians_pod | ancient_egyptians_you_can_take_it_with_you_pod | 随身带走 | You Can Take It With You | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians_pod | ancient_egyptians_plague_of_locusts_pod | 蝗灾 | Plague of Locusts | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians_pod | ancient_egyptians_mummy_strength_pod | 木乃伊之力 | Mummy Strength | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians_pod | ancient_egyptians_tomb_trap_pod | 墓穴陷阱 | Tomb Trap | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians_pod | ancient_egyptians_ancient_curse_pod | 远古诅咒 | Ancient Curse | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians_pod | ancient_egyptians_blessing_of_anubis_pod | 阿努比斯的祝福 | Blessing of Anubis | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ancient_egyptians_pod | ancient_egyptians_seal_the_tomb_pod | 封印墓穴 | Seal the Tomb | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | aliens_pod | alien_supreme_overlord_pod | 外星霸主 | Supreme Overlord | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | aliens_pod | alien_invader_pod | 侵略者 | Invader | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | aliens_pod | alien_scout_pod | 侦察兵 | Scout | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | aliens_pod | alien_collector_pod | 收集者 | Collector | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | aliens_pod | alien_invasion_pod | 入侵 | Invasion | action | 1 | 补审完成 | 与主版共用 CARDS1 第 28 格，移动一个随从到另一个基地。两版定义见 data/factions/aliens.ts 和 aliens_pod.ts 第 54 行起。 | domain/playLegality.ts 的 getActionMinionTargetRule 和 abilities/aliens.ts 的 createAlienInvasionProgramContext 过滤保护，alienInvasionDestinationPromptProgram 校验移动。 | alienAuditFixes.test.ts 的入侵两版保护用例和参数化直点移动；标准版网页选基地复用见 2026-12-27-faction-audit.md。 | 原 POD 在受保护随从上提前拒绝出牌，现与主版一样只允许后续选择合法随从。正常选择后移动事件从基地 0 到 1。 |
| 卡牌 | aliens_pod | alien_disintegrator_pod | 分解者 | Disintegrator | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | aliens_pod | alien_beam_up_pod | 光束捕捉 | Beam Up | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | aliens_pod | alien_probe_pod | 探究 | Probe | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | aliens_pod | alien_crop_circles_pod | 麦田怪圈 | Crop Circles | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | aliens_pod | alien_terraform_pod | 适居化 | Terraforming | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | aliens_pod | alien_abduction_pod | 绑架 | Abduction | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | aliens_pod | alien_jammed_signal_pod | 糟糕的信号 | Jammed Signal | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | anansi_tales_pod | anansi_tales_anansi_the_spider_pod | 蜘蛛阿南西 | Anansi the Spider | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | anansi_tales_pod | anansi_tales_osebo_the_leopard_pod | 奥塞波豹 | Osebo the Leopard | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | anansi_tales_pod | anansi_tales_onini_the_python_pod | 奥尼尼巨蟒 | Onini the Python | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | anansi_tales_pod | anansi_tales_akye_the_turtle_pod | 阿克耶海龟 | Akye the Turtle | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | anansi_tales_pod | anansi_tales_mboro_hornet_pod | 马布罗大黄蜂 | Mboro Hornet | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | anansi_tales_pod | anansi_tales_the_perfect_gift_pod | 完美的礼物 | The Perfect Gift | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | anansi_tales_pod | anansi_tales_pot_of_beans_pod | 一锅豆子 | Pot of Beans | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | anansi_tales_pod | anansi_tales_collecting_stories_pod | 收集故事 | Collecting Stories | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | anansi_tales_pod | anansi_tales_ear_of_corn_pod | 玉米穗 | Ear of Corn | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | anansi_tales_pod | anansi_tales_pot_of_wisdom_pod | 智慧之锅 | Pot of Wisdom | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | anansi_tales_pod | anansi_tales_trading_stories_pod | 交易故事 | Trading Stories | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | anansi_tales_pod | anansi_tales_let_it_be_full_and_eat_pod | 让它吃饱 | Let it be Full and Eat | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | anansi_tales_pod | anansi_tales_feather_gifts_pod | 羽毛礼物 | Feather Gifts | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | cowboys | cowboys_deputy | 副警长 | Deputy | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | cowboys | cowboys_gunfighter | 枪手 | Gunfighter | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | cowboys | cowboys_pinkerton | 平克顿 | Pinkerton | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | cowboys | cowboys_sheriff | 警长 | Sheriff | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | cowboys | cowboys_form_a_posse | 召集帮手 | Form a Posse | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | cowboys | cowboys_quick_draw | 拔枪术 | Quick Draw | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | cowboys | cowboys_gold_in_them_thar_hills | 那山里有金子 | Gold in Them Thar Hills | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | cowboys | cowboys_stagecoach | 驿站马车 | Stagecoach | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | cowboys | cowboys_run_em_off | 赶走他们 | Run 'Em Off | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | cowboys | cowboys_high_noon | 正午决斗 | High Noon | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | cowboys | cowboys_dynamite_surprise | 炸药惊喜 | Dynamite Surprise | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | cowboys | cowboys_gold_strike | 淘到金了 | Gold Strike | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | cowboys | pecos_bill | Pecos Bill |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | cowboys | base_saloon | 酒馆 | Saloon | base | 1 | 待补审 |  |  |  |  |
| 基地 | cowboys | base_so_so_corral | 小镇 | So-So Corral | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | cowboys_pod | cowboys_deputy_pod | 副警长 | Deputy | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | cowboys_pod | cowboys_gunfighter_pod | 枪手 | Gunfighter | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | cowboys_pod | cowboys_pinkerton_pod | 平克顿 | Pinkerton | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | cowboys_pod | cowboys_sheriff_pod | 警长 | Sheriff | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | cowboys_pod | cowboys_form_a_posse_pod | 召集帮手 | Form a Posse | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | cowboys_pod | cowboys_quick_draw_pod | 快拔枪 | Quick Draw | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | cowboys_pod | cowboys_gold_in_them_thar_hills_pod | 那山里有金子 | Gold in Them Thar Hills | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | cowboys_pod | cowboys_stagecoach_pod | 驿站马车 | Stagecoach | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | cowboys_pod | cowboys_run_em_off_pod | 赶走他们 | Run 'Em Off | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | cowboys_pod | cowboys_high_noon_pod | 正午决斗 | High Noon | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | cowboys_pod | cowboys_dynamite_surprise_pod | 炸药惊喜 | Dynamite Surprise | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | cowboys_pod | cowboys_gold_strike_pod | 淘到金了 | Gold Strike | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | changerbots | changerbots_matrix_of_bossiness | 跋扈模块 | Matrix of Bossiness | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | changerbots | changerbots_change_into_a_gun | 重组形态 | Change Into A Gun | action | 2 | 补审完成 | 原文：`Play on one of your minions to destroy a minion of power 4 or less there. Ongoing: This minion has -2 power. Destroy this card at the start of your turn.`；来源：[AEG Changerbots](https://smashup-rulebook.alderac.com/wiki/Changerbots)，本地原文 `public/locales/en/game-smashup.json:8975` / `public/locales/zh-CN/game-smashup.json:8932` | `src/games/smashup/abilities/cease_and_desist.ts:2004-2050` 执行打出与消灭选择，`:2518` 注册持续 -2，`:2030-2047,2624` 在控制者回合开始消灭附着牌 | `src/games/smashup/__tests__/abilities/cease-and-desist.test.ts:565-643`；27/27 通过；力量修正跨过对手回合保持，控制者回合开始后附着牌进弃牌堆且力量恢复；真实浏览器 E2E 通过：e2e/smashup/smashup-cease-and-desist-four-factions.e2e.ts:288；截图：test-results/evidence-screenshots/smashup/smashup-cease-and-desist-four-factions.e2e/重组形态从真实手牌附着并消灭目标，持续减力到控制者下回合开始自毁/_runs/e2e-1795439610391-3azpf6/重组形态-控制者回合开始自毁并恢复力量.jpg| Finding：旧实现把 -2 做成回合末到期的临时修正且未销毁本牌。已改为持续修正并在控制者回合开始时消灭；没有把对手回合开始误作触发时机。 |
| 卡牌 | changerbots | changerbots_passengers | 乘客 | Passengers | action | 1 | 补审完成 | Play on a minion. Ongoing: This minion has the ability: “Talent: If this minion moved this turn, move another one of your minions from the previous base to here.” | simpleAbility:talent: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:1119` 百变机兵的持续装备修正、保护与乘客移动链都有对象级合同 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:246` · 89a9d143ddae32b5 |
| 卡牌 | changerbots | changerbots_the_touch | 触动 | The Touch | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | changerbots | changerbots_flighterizer | 飞行组件 | Flighterizer | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | changerbots | changerbots_change_up_and_roll_on | 变形，出发！ | Change Up and Roll On | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | changerbots | changerbots_cesium_armor | 铯装甲 | Cesium Armor | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | changerbots | changerbots_form_mergacon | 合体形态 | Form Mergacon | action | 1 | 补审完成 | Choose a base. Each of your minions there gains +1 power until the end of the turn. | simpleAbility:onPlay: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:984` 百变机兵的合体形态给目标基地己方随从各 +1 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:251` · 54168f9629ab8733 |
| 卡牌 | changerbots | changerbots_leader_two | 李德徒 | Leader Two | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | changerbots | changerbots_solarshout | 破空 | Solarshout | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | changerbots | changerbots_huffie | 飞撕 | Huffie | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | changerbots | changerbots_bruiser | 创世 | Bruiser | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | changerbots | changerbots_mergacon | 合体机器人 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | changerbots | base_unicrave | 宇宙大王 | Unicrave | base | 1 | 补审完成 | Before this base scores, replace it with the top card of the base deck. Keep all cards on it, discard this card, and keep scoring. | baseAbility:beforeScoring: baseAbilityQueue/collectBaseAbilityTriggers | `abilities/cease-and-desist.test.ts:1279` Cease and Desist 八个基地能力都有对象级消费点 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:259` · c66bc640677253db |
| 基地 | changerbots | base_changing_room | 改造室 | Changing Room | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs | dino_king_rex | 雷克斯王 | King Rex | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs | dino_laser_triceratops | 激光三角龙 | Laseratops | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs | dino_armor_stego | 装甲剑龙 | Armor Stego | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs | dino_war_raptor | 战斗迅猛龙 | War Raptor | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs | dino_wildlife_preserve | 野生保护区 | Wildlife Preserve | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs | dino_natural_selection | 物竞天择 | Natural Selection | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs | dino_survival_of_the_fittest | 适者生存 | Survival of the Fittest | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs | dino_upgrade | 升级 | Upgrade | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs | dino_howl | 嚎叫 | Howl | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs | dino_rampage | 狂暴 | Rampage | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs | dino_augmentation | 增强 | Augmentation | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs | dino_tooth_and_claw | 全副武装 | Tooth and Claw... and Guns | action | 1 | 补审中 | Play on a minion. Ongoing: If an ability would affect this minion, destroy this card and that ability does not affect this minion. | abilities/dinosaurs.ts 的消耗型保护和拦截器，domain/abilityHelpers.ts 的批量结算 | audit-d31-dino-tooth-and-claw.test.ts，直接选择、延迟消灭、批量回手、两次攻击与己方消灭 | 直接点选被拒且不付牌和额度，已进入结算的对方效果消耗一张盾。现有己方消灭不拦截，docs/audit/smashup/phase2-protection-paths.md 第 84 行限定对手，英文字面未限定。保留规则分歧。 |
| 卡牌 | dinosaurs | dinosaurs_fort_titanosaurus | Fort Titanosaurus |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | dinosaurs | base_the_jungle | 绿洲丛林 | Jungle Oasis | base | 1 | 待补审 |  |  |  |  |
| 基地 | dinosaurs | base_tar_pits | 焦油坑 | Tar Pits | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs_pod | dino_king_rex_pod | 雷克斯王 | King Rex | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs_pod | dino_laser_triceratops_pod | 激光三角龙 | Laseratops | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs_pod | dino_armor_stego_pod | 装甲剑龙 | Armor Stego | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs_pod | dino_war_raptor_pod | 狂战迅猛龙 | War Raptor | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs_pod | dino_wildlife_preserve_pod | 野外禁猎 | Wildlife Preserve | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs_pod | dino_natural_selection_pod | 物竞天择 | Natural Selection | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs_pod | dino_survival_of_the_fittest_pod | 适者生存 | Survival of the Fittest | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs_pod | dino_upgrade_pod | 升级 | Upgrade | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs_pod | dino_howl_pod | 嚎叫 | Howl | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs_pod | dino_rampage_pod | 狂暴 | Rampage | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs_pod | dino_augmentation_pod | 增幅 | Augmentation | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | dinosaurs_pod | dino_tooth_and_claw_pod | 尖牙，利爪...快枪 | Tooth and Claw...and Guns | action | 1 | 补审完成 | Play on a minion. Ongoing: This minion is not affected by other players' cards. | abilities/dinosaurs.ts 的 dinoToothAndClawPodChecker 按来源控制者保护，独立于原版消耗拦截器 | audit-d31-dino-tooth-and-claw.test.ts 的 POD 版简单保护 | 对方延迟消灭结算后，宿主仍在基地且 POD 附着仍在。仅覆盖领域保护，不沿用原版自毁。 |
| 卡牌 | explorers | explorers_lost_city | 失落之城 | Lost City | action | 2 | 补审完成 | Special: After a base scores, reveal the top two cards of the base deck. Choose one to replace the scored base and discard the other. Play a minion on the new base as an extra minion. | `registerAbility(... special)`；afterScoring base reveal choice + extra limit | `abilities/what-were-we-thinking.test.ts:1717` 失落之城选择展示基地置顶并弃掉另一张，同时授予新基地额外随从额度 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:129` · a2525705df4eccb5 |
| 卡牌 | explorers | explorers_you_call_this_archaeology | 你管这叫考古？ | You Call This Archaeology? | action | 1 | 补审完成 | Move one of your minions. Special: You may play this before or after a base scores. | `registerAbility(... onPlay/special)`；two-stage own-minion move prompt | `abilities/what-were-we-thinking.test.ts:1752` 你管这叫考古？通过两段 prompt 移动一个己方随从 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:130` · e2a5a81c082cb2b8 |
| 卡牌 | explorers | explorers_fortune_and_glory | 财富与荣耀 | Fortune and Glory | action | 2 | 补审完成 | Choose a base. You may move up to two minions from there to another base. | `registerAbility(... onPlay)`；source/destination/minion selection, empty selection path | `abilities/what-were-we-thinking.test.ts:1791` 财富与荣耀把来源基地至多两个随从移到目标基地 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:131` · 443873deda32f819 |
| 卡牌 | explorers | explorers_forgotten_horrors | 被遗忘的恐怖 | Forgotten Horrors | action | 1 | 补审完成 | Play on a base. Ongoing: After you play a minion here or play a card that moves your minions to here, draw a card and transfer this action to another base. | `registerTrigger(onMinionPlayed/onMinionMoved)`；draw then move attached action prompt | `abilities/what-were-we-thinking.test.ts:1872` 被遗忘的恐怖在己方随从进入本基地后抓牌并转移到另一个基地 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:132` · 1af8d3df63d42d1d |
| 卡牌 | explorers | explorers_it_belongs_in_a_museum | 它该进博物馆 | It Belongs in a Museum | action | 1 | 补审完成 | Choose two minions on different bases. Move each one to the other’s base. | `registerAbility(... onPlay)`；two-minion swap prompt, final base membership | `abilities/what-were-we-thinking.test.ts:2011` 它该进博物馆交换两个不同基地的随从 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:133` · 0f876ee582bb793b |
| 卡牌 | explorers | explorers_x_never_marks_the_spot | X 从不标记地点 | X Never Marks the Spot | action | 1 | 补审完成 | Move each of your minions. | `registerAbility(... onPlay)`；`SC-real-entry-e2e` representative object, each-own-minion move prompt | `abilities/what-were-we-thinking.test.ts:2040` X 从不标记地点为每个己方随从选择目标基地并移动 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:134` · f9434b7e70306335 |
| 卡牌 | explorers | explorers_i_said_no_camels | 我说了不要骆驼！ | I Said No Camels! | action | 1 | 补审完成 | Choose a base. Place a +1 power counter on each of your minions there OR draw a card for each of your minions there. | `registerAbility(... onPlay)`；counter/draw branch choice; enemy not affected | `abilities/what-were-we-thinking.test.ts:2074` 我说了不要骆驼！给所选基地每个己方随从各 1 个 +1 指示物 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:135` · 247c82f66ee4ff63 |
| 卡牌 | explorers | explorers_dr_livingstone_i_presume | 利文斯通医生，想必是你？ | Dr Livingstone, I Presume? | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | explorers | explorers_idaho_smith | 爱达荷·史密斯 | Idaho Smith | minion | 1 | 补审完成 | You may play the top base of the base deck, and move this minion and any number of your other minions from here to there. | `registerAbility(... onPlay)`；reveal new base, move self and optional own minion | `abilities/what-were-we-thinking.test.ts:1675` 爱达荷·史密斯打出基地牌库顶基地，并把自己和所选己方随从移过去 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:125` · 4dffa0f0974844db |
| 卡牌 | explorers | explorers_guide | 向导 | Guide | minion | 2 | 补审完成 | Ongoing: After the first time each of your minions moves in a turn it gains +1 power until the end of the turn. | `registerTrigger(onMinionMoved)`；first own move temp power, second move no event | `abilities/what-were-we-thinking.test.ts:1832` 向导只在本回合第一次己方随从移动后给该随从临时 +1 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:126` · 6e484b9d3d028612 |
| 卡牌 | explorers | explorers_crypt_looter | 古墓掠夺者 | Crypt Looter | minion | 3 | 补审完成 | Special: After a new base comes into play, you may play this minion on it as an extra minion. | `registerTrigger(onBaseRevealed)`；base-reveal extra self minion limit | `abilities/what-were-we-thinking.test.ts:1912` 古墓掠夺者在新基地进场时授予仅限自身的额外随从额度 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:127` · 4aa4a07ace4c42da |
| 卡牌 | explorers | explorers_glory_hound | 逐名猎犬 | Glory Hound | minion | 4 | 补审完成 | Look at the top two cards of the base deck. Place one on the bottom of the deck and the other on the top. | `registerAbility(... onPlay)`；base deck top/bottom choice final order | `abilities/what-were-we-thinking.test.ts:1990` 逐名猎犬把一张展示基地留顶并把另一张置底 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:128` · e330c55c81ab6687 |
| 卡牌 | explorers | explorers_very_large_boulder | 硕大圆石 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | explorers | base_ancient_temple | 古代神庙 | Ancient Temple | base | 1 | 补审完成 | At the start of your turn, if you have only one minion here, that minion gains +5 power until the end of the turn. | `registerBaseAbility(onTurnStart)`；solo own minion +5 temp power | `abilities/what-were-we-thinking.test.ts:2182` 古代神庙和黄金城在回合开始分别结算临时战力与 VP | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:137` · 22c2f23d8b50dee9 |
| 基地 | explorers | base_city_of_gold | 黄金城 | City of Gold | base | 1 | 补审完成 | At the start of your turn, if you have a minion here, gain 1 VP. | `registerBaseAbility(onTurnStart)`；own minion present -> VP finalState | `abilities/what-were-we-thinking.test.ts:2182` 古代神庙和黄金城在回合开始分别结算临时战力与 VP | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:138` · fd45fc12ac37e46a |
| 卡牌 | explorers_pod | explorers_lost_city_pod | 失落之城 | Lost City | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | explorers_pod | explorers_forgotten_horrors_pod | 被遗忘的恐怖 | Forgotten Horrors | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | explorers_pod | explorers_fortune_and_glory_pod | 财富与荣耀 | Fortune and Glory | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | explorers_pod | explorers_it_belongs_in_a_museum_pod | 它该进博物馆 | It Belongs in a Museum | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | explorers_pod | explorers_i_said_no_camels_pod | 我说了不要骆驼！ | I Said No Camels! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | explorers_pod | explorers_x_never_marks_the_spot_pod | X 从不标记地点 | X Never Marks the Spot | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | explorers_pod | explorers_dr_livingstone_i_presume_pod | 利文斯通医生，想必是你？ | Dr Livingstone, I Presume? | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | explorers_pod | explorers_you_call_this_archaeology_pod | 你管这叫考古？ | You Call This Archaeology? | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | explorers_pod | explorers_glory_hound_pod | 逐名猎犬 | Glory Hound | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | explorers_pod | explorers_crypt_looter_pod | 古墓掠夺者 | Crypt Looter | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | explorers_pod | explorers_guide_pod | 向导 | Guide | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | explorers_pod | explorers_idaho_smith_pod | 爱达荷·史密斯 | Idaho Smith | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | fairies | fairies_titania | Titania | Titania | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | fairies | fairies_glymmer | Glymmer | Glymmer | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | fairies | fairies_puck | Puck | Puck | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | fairies | fairies_tinx | tinx | Tinx | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | fairies | fairies_playful_tricks | 有趣的把戏 | Playful Tricks | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | fairies | fairies_ladybug | 甲虫夫人 | Ladybug | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | fairies | fairies_magic_ward | 魔法守护 | Magic Ward | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | fairies | fairies_leaf_armor | 叶之甲 | Leaf Armor | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | fairies | fairies_magic_acorns | 魔法橡子 | Magic Acorns | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | fairies | fairies_daisy_chain | 雏菊花环 | Daisy Chain | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | fairies | fairies_enchantment | 结果 | Enchantment | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | fairies | fairies_fairy_ballet | 精灵芭蕾 | Fairy Ballet | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | fairies | fairies_spirit_of_the_forest | 丛林之灵 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | fairies | base_enchanted_glade | 迷人峡谷 | Enchanted Glen | base | 1 | 待补审 |  |  |  |  |
| 基地 | fairies | base_fairy_ring | 仙灵圈 | Fairy Circle | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | fairies_pod | fairies_tinx_pod | tinx | Tinx | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | fairies_pod | fairies_puck_pod | Puck | Puck | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | fairies_pod | fairies_glymmer_pod | Glymmer | Glymmer | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | fairies_pod | fairies_titania_pod | Titania | Titania | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | fairies_pod | fairies_enchantment_pod | 结果 | Enchantment | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | fairies_pod | fairies_fairy_ballet_pod | 精灵芭蕾 | Fairy Ballet | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | fairies_pod | fairies_playful_tricks_pod | 有趣的把戏 | Playful Tricks | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | fairies_pod | fairies_leaf_armor_pod | 叶之甲 | Leaf Armor | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | fairies_pod | fairies_magic_ward_pod | 魔法守护 | Magic Ward | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | fairies_pod | fairies_magic_acorns_pod | 魔法橡子 | Magic Acorns | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | fairies_pod | fairies_daisy_chain_pod | 雏菊花环 | Daisy Chain | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | fairies_pod | fairies_ladybug_pod | 甲虫夫人 | Ladybug | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dragons | dragons_great_wyrm | 巨龙 | Great Wyrm | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | dragons | dragons_wyvern | 飞龙 | Wyvern | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | dragons | dragons_imperial_dragon | 帝国龙 | Imperial Dragon | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | dragons | dragons_hatchling | 幼龙 | Hatchling | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | dragons | dragons_dangerous_ground | 险地 | Dangerous Ground | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dragons | dragons_ruins | 废墟 | Ruins | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | dragons | dragons_burn_it_down | 烧毁它 | Burn it Down | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dragons | dragons_raze | 夷平 | Raze | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dragons | dragons_bring_down_the_walls | 推倒城墙 | Bring Down the Walls | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | dragons | dragons_dragon_lands | 龙之领地 | Dragon Lands | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dragons | dragons_intimidating_presence | 威压 | Intimidating Presence | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dragons | dragons_flank_attack | 侧翼攻击 | Flank Attack | action | 1 | 待补审 |  |  |  |  |
| 基地 | dragons | base_wyrms_desolation | 龙之荒芜 | Wyrm's Desolation | base | 1 | 补审完成 | base/shayu 第 1 格（从 0 开始）这里每个随从的力量都减 1。 | `ongoing_modifiers.ts:791` | `abilities/dragons.test.ts:948` 龙之荒芜会让该基地上的所有随从持续 -1 力量 | 已补双语规则文字，领域测试通过。 |
| 基地 | dragons | base_dragons_lair | 龙穴 | Dragon's Lair | base | 1 | 补审完成 | base/shayu 第 4 格（从 0 开始）计分后，冠军抽 3 张牌。 | `baseAbilities.ts:941` | `abilities/dragons.test.ts:918` 龙穴会在基地计分后让冠军摸 3 张牌 | 已补双语规则文字，领域测试通过。 |
| 卡牌 | dragons_pod | dragons_burn_it_down_pod | 烧毁它 | Burn it Down | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dragons_pod | dragons_ruins_pod | 废墟 | Ruins | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | dragons_pod | dragons_raze_pod | 夷平 | Raze | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dragons_pod | dragons_dangerous_ground_pod | 险地 | Dangerous Ground | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dragons_pod | dragons_flank_attack_pod | 侧翼攻击 | Flank Attack | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dragons_pod | dragons_intimidating_presence_pod | 威压 | Intimidating Presence | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dragons_pod | dragons_dragon_lands_pod | 龙之领地 | Dragon Lands | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | dragons_pod | dragons_bring_down_the_walls_pod | 推倒城墙 | Bring Down the Walls | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | dragons_pod | dragons_hatchling_pod | 幼龙 | Hatchling | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | dragons_pod | dragons_imperial_dragon_pod | 帝国龙 | Imperial Dragon | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | dragons_pod | dragons_wyvern_pod | 飞龙 | Wyvern | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | dragons_pod | dragons_great_wyrm_pod | 巨龙 | Great Wyrm | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | geeks | geeks_felicia_day | 菲丽希亚 | Felicia Day | minion | 1 | 补审完成 | Move all minions here simultaneously. | `geeksFeliciaDayProgram`、move events、move triggers；目标基地随从集合正确，移动触发只按移动源发生 | `abilities/geeks.test.ts:110` 菲丽希亚会把其他基地上的所有随从同时移动到自己这里 | 历史复用 `smashup-geeks-full-audit-2026-08-19.md:91` · ad7f55ca2425a93b |
| 卡牌 | geeks | geeks_wil_wheaton | 维尔 | Wil Wheaton | minion | 1 | 补审完成 | Special: When an opponent plays an action, you may play this minion. Discard that action without resolving its effects. | reaction 入口、action counter、onPlay；维尔入场，目标行动不结算 | `abilities/geeks.test.ts:1064` 维尔会在对手打出行动时作为手牌 special 打到你选的基地，并让该行动无效 | 历史复用 `smashup-geeks-full-audit-2026-08-19.md:92` · b1c06e513ea0688f |
| 卡牌 | geeks | geeks_game_guru | 游戏专家 | Game Guru | minion | 3 | 补审完成 | Ongoing: This minion is not affected by other players' non-action cards. | ongoing protection / affect filter；能力影响被挡，行动牌影响保留 | `abilities/geeks.test.ts:1377` 游戏专家只会阻止其他玩家的能力影响，不会阻止其他玩家的行动牌影响 | 历史复用 `smashup-geeks-full-audit-2026-08-19.md:93` · 6df286d6abdb9af1 |
| 卡牌 | geeks | geeks_fan | 粉丝 | Fan | minion | 4 | 补审完成 | Special: On your turn, you may discard this card from your hand to draw a card. | hand special metadata、`ACTIVATE_SPECIAL`；hand 获得抽牌，discard 增加粉丝，额度不变 | `abilities/geeks.test.ts:84` 粉丝可在你的回合从手牌弃掉并摸 1 张牌 | 历史复用 `smashup-geeks-full-audit-2026-08-19.md:94` · cc2ae4e573c8af43 |
| 卡牌 | geeks | geeks_cosplay | 角色扮演 | Cosplay | action | 1 | 补审完成 | Special: After you gain VP, you may play this card. If you do, gain 1 VP. | `geeksCosplayTrigger`、runtime prompt；打出时 VP +1 并弃牌；跳过时仍在手牌 | `abilities/geeks.test.ts:1415` 角色扮演在你获得 VP 后会给出可选打出提示，打出后额外获得 1 VP 并进入弃牌堆 | 历史复用 `smashup-geeks-full-audit-2026-08-19.md:95` · 5a9317d408ed1db8 |
| 卡牌 | geeks | geeks_force_of_wil | 维尔的力量 | Force of Wil | action | 1 | 补审完成 | Special: Cancel the just-played action card. | action counter stack；被反制行动不结算；嵌套反制后原行动继续 | `abilities/geeks.test.ts:945` 维尔的力量会在对手打出标准行动时作为 special 使其无效 | 历史复用 `smashup-geeks-full-audit-2026-08-19.md:96` · 05333798f83c2293 |
| 卡牌 | geeks | geeks_rules_lawyer | 规则咬定者 | Rules Lawyer | action | 2 | 补审完成 | Move an ongoing action to another legal target. | target prompts、ongoing detach / attach；持续行动离开原目标并在新目标生效 | `abilities/geeks.test.ts:1281` 规则咬定者可以把基地上的持续行动移到另一基地，并保留原控制者语义 | 历史复用 `smashup-geeks-full-audit-2026-08-19.md:97` · de2456fa614093ec |
| 卡牌 | geeks | geeks_banned_list | 禁卡表 | Banned List | action | 2 | 补审完成 | Name a card. Each other player must discard all cards with that name from their hand. | `geeksBannedListProgram`、card name options、deck-bottom events；目标玩家同名手牌到底牌；空手玩家跳过 | `abilities/geeks.test.ts:225` 禁卡表会先命名再看手牌，并把该玩家手里的所有同名牌放到底牌 | 历史复用 `smashup-geeks-full-audit-2026-08-19.md:98` · 54f89adea7b4126f |
| 卡牌 | geeks | geeks_griefer | 嘲讽 | Griefer | action | 1 | 补审完成 | Choose another player. That player chooses to discard 1 card or let you destroy one of their minions. | `geeksGrieferProgram`、per-opponent prompt；对手按自己身份消灭 / 弃牌 / 跳过 | `abilities/geeks.test.ts:1710` 嘲讽会按顺序处理多个对手，并分别执行所选效果 | 历史复用 `smashup-geeks-full-audit-2026-08-19.md:99` · 5efa965dee34c991 |
| 卡牌 | geeks | geeks_mulligan | 妙力一击 | Mulligan | action | 1 | 补审完成 | Look at cards from the top of your deck. You may put all of them into your hand, or leave them as they are. | `geeksMulliganProgram`、deck inspection；选中顶牌入手，原手牌按规则洗回 | `abilities/geeks.test.ts:1853` Mulligan 选择全部加入手牌时，会拿走顶五张并把其余手牌洗回牌库 | 历史复用 `smashup-geeks-full-audit-2026-08-19.md:100` · 03b410607b033ed1 |
| 卡牌 | geeks | geeks_control_minion | 控制仆从 | Control Minion | action | 1 | 补审完成 | Choose a minion just played by another player. You control it until the end of the turn. | `geeksControlMinionProgram`、turn-end restoration；controller 临时变更，回合结束恢复 | `abilities/geeks.test.ts:869` 控制仆从正常打出后会取得目标随从控制权，并在回合结束恢复 | 历史复用 `smashup-geeks-full-audit-2026-08-19.md:101` · 516ef355726fb875 |
| 卡牌 | geeks | geeks_non_infinite_loop | 无限循环 | Non-Infinite Loop | action | 1 | 补审完成 | Play an action from the discard pile as an extra action. After it resolves, you may return it to your hand. | `executeGeeksNonInfiniteLoopPlay`、`appendResolvedActionAbility` afterAction continuation；当前交互先是被重放行动 prompt；完成后才是回手 prompt；选择回手后行动回手 | `abilities/geeks.test.ts:484` 无限循环可额外打出无目标标准行动，并在结算后再选择是否收入手牌 | 历史复用 `smashup-geeks-full-audit-2026-08-19.md:102` · dbb1fd5bed4a3d88 |
| 卡牌 | geeks | geeks_min_maxing | 平衡 | Min-Maxing | action | 1 | 补审完成 | Look at another player's hand. You may choose an action from it and play it as an extra action. | `geeksMinMaxingProgram`、opponent hand reveal、external action play；对手行动被借打，附着目标正确，结算后归拥有者弃牌 | `abilities/geeks.test.ts:344` 平衡可以查看对手手牌后选择跳过，跳过后不会转移或打出任何牌 | 历史复用 `smashup-geeks-full-audit-2026-08-19.md:103` · 9c4c1d7ddda09e4f |
| 基地 | geeks | base_tabletop | 桌游桌 | TableTop | base | 1 | 补审完成 | After this base scores, the winner draws three cards, then discards two cards. | `registerBaseAbility('base_tabletop','afterScoring')`、interaction handler；hand / discard 数量正确，低手牌分支自动收口 | `abilities/geeks.test.ts:1559` 桌游桌在计分后会让冠军抽 3 张牌，再从更新后的手牌中选择 2 张弃掉 | 历史复用 `smashup-geeks-full-audit-2026-08-19.md:104` · 790f17fc9f7f6dfe |
| 基地 | geeks | base_the_con | 展会 | The Con | base | 1 | 补审完成 | After a minion is played here, each other minion here of the same faction gains +1 power until the end of the turn. | `registerBaseAbility('base_the_con','onMinionPlayed')`、temp power events；只有其它同派系随从获得临时力量 | `abilities/geeks.test.ts:1522` 展会会让这里其他同派系随从本回合 +1 力量，不影响不同派系和刚打出的随从 | 历史复用 `smashup-geeks-full-audit-2026-08-19.md:105` · 187e8ed4ad3d3280 |
| 卡牌 | kung_fu_fighters | kung_fu_fighters_fast_as_lightning | 快如闪电 | Fast as Lightning | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | kung_fu_fighters | kung_fu_fighters_dragon_warrior | 神龙武者 | Dragon Warrior | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | kung_fu_fighters | kung_fu_fighters_cricket | 蟋蟀 | Cricket | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | kung_fu_fighters | kung_fu_fighters_oh_hoh_hoh_hoah | 哦-厚-厚-厚-厚 | Oh-hoh-hoh-hoah | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kung_fu_fighters | kung_fu_fighters_everybody_knew_their_part | 各尽其责 | Everybody Knew Their Part | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kung_fu_fighters | kung_fu_fighters_everybody_was_kung_fu_fighting | 人人都是功夫高手 | Everybody was Kung Fu Fighting | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kung_fu_fighters | kung_fu_fighters_expert_timing | 掌握时机 | Expert Timing | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kung_fu_fighters | kung_fu_fighters_ancient_chinese_art | 古老的中国艺术 | Ancient Chinese Art | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | kung_fu_fighters | kung_fu_fighters_a_little_bit_frightening | 有些胆寒 | A Little Bit Frightening | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kung_fu_fighters | kung_fu_fighters_drunken_master | 醉酒宗师 | Drunken Master | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | kung_fu_fighters | kung_fu_fighters_lady_whirlwind | 旋风女侠 | Lady Whirlwind | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | kung_fu_fighters | kung_fu_fighters_lets_get_it_on | 让我们躁起来 | Let's Get It On | action | 1 | 待补审 |  |  |  |  |
| 基地 | kung_fu_fighters | base_ancient_dojo | 古道场 | Ancient Dojo | base | 1 | 待补审 |  |  |  |  |
| 基地 | kung_fu_fighters | base_tournament_site | 比武擂台 | Tournament Site | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes | vigilantes_shrug_it_off | 不屑一顾 | Shrug it Off | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes | vigilantes_scared_straight | 直面恐惧 | Scared Straight | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes | vigilantes_who_loves_ya_baby | 谁爱你，小老弟？ | Who Loves Ya, Baby? | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes | vigilantes_a_whole_lot_meaner | 凶恶百倍 | A Whole Lot Meaner | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes | vigilantes_death_wisher | 猛龙怪客 | Death Wisher | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes | vigilantes_tough_it_out | 咬紧牙关 | Tough It Out | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes | vigilantes_the_revenge | 复仇 | The Revenge | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes | vigilantes_brojak | 神探布洛杰克 | Brojak | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes | vigilantes_stoneford | 破萝飞龙 | Stoneford | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes | vigilantes_jacky_bill | 杰基比尔 | Jacky Bill | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes | vigilantes_make_my_day | 一天的快乐 | Make My Day | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes | vigilantes_street_justice | 街头正义 | Street Justice | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes | vigilantes_shift | 铁杆神探 | Shift | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes | vigilantes_dusty_henry | 瞌睡的亨利 | Dusty Henry | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes | vigilantes_knocked_into_next_week | 打到穿越 | Knocked into Next Week | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes | vigilantes_feeling_lucky | 觉得运气不错？ | Feeling Lucky? | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes | vigilantes_lets_finish_this | 做个了断吧 | Let's Finish This | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes | vigilantes_foxy_green | 狐狸翠 | Foxy Green | minion | 1 | 待补审 |  |  |  |  |
| 基地 | vigilantes | base_hideout | 藏身处 | Hideout | base | 1 | 待补审 |  |  |  |  |
| 基地 | vigilantes | base_the_mean_streets | 险恶街区 | The Mean Streets | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes_pod | vigilantes_make_my_day_pod | 一天的快乐 | Make My Day | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes_pod | vigilantes_tough_it_out_pod | 咬紧牙关 | Tough It Out | action | 1 | 补审中 | Play on a minion. Ongoing: This minion has -3 power and can't be destroyed. At the start of any player's turn, you may destroy this action to give this minion +3 power until the end of your turn. | abilities/zhongguo.ts 的 -3、消灭保护与按实例 onTurnStart，domain/reduce.ts 的控制者回合结束回退 | abilities/zhongguo-new-factions.test.ts 的咬紧牙关 POD 用例 | 宿主基础 5 降至 2，拒绝保留。发动则行动入弃牌堆，宿主为 8，对方回合结束仍为 8，己方回合结束恢复 5。新增反应入口待真实页面。 |
| 卡牌 | vigilantes_pod | vigilantes_scared_straight_pod | 直面恐惧 | Scared Straight | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes_pod | vigilantes_feeling_lucky_pod | 觉得运气不错？ | Feeling Lucky? | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes_pod | vigilantes_shrug_it_off_pod | 不屑一顾 | Shrug it Off | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes_pod | vigilantes_knocked_into_next_week_pod | 打到穿越 | Knocked into Next Week | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes_pod | vigilantes_lets_finish_this_pod | 做个了断吧 | Let's Finish This | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes_pod | vigilantes_the_revenge_pod | 复仇 | The Revenge | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes_pod | vigilantes_a_whole_lot_meaner_pod | 凶恶百倍 | A Whole Lot Meaner | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes_pod | vigilantes_street_justice_pod | 街头正义 | Street Justice | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes_pod | vigilantes_who_loves_ya_baby_pod | 谁爱你，小老弟？ | Who Loves Ya, Baby? | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes_pod | vigilantes_jacky_bill_pod | 杰基比尔 | Jacky Bill | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes_pod | vigilantes_death_wisher_pod | 猛龙怪客 | Death Wisher | minion | 1 | 补审完成 | 原文：`Special: Before this base scores, you may destroy a minion that was played or moved to this base this turn.`；来源：[AEG Vigilantes](https://smashup-rulebook.alderac.com/wiki/Vigilantes)，本地原文 `public/locales/en/game-smashup.json:10770` / `public/locales/zh-CN/game-smashup.json:10727` | `src/games/smashup/abilities/zhongguo.ts:5280-5337,6037` 仅收集本回合打出或本回合移入当前基地的目标，在计分前交给该随从控制者选择 | `src/games/smashup/__tests__/abilities/vigilantes-death-wisher-pod.test.ts:32-160`；3/3 通过；两类合法目标被消灭进拥有者弃牌堆，未打出或移动的随从不成为候选；真实浏览器 E2E 通过：e2e/smashup/smashup-supplemental-card-effects.e2e.ts:92；截图：test-results/evidence-screenshots/smashup/smashup-supplemental-card-effects.e2e/猛龙怪客-POD-在计分前真实响应并只消灭本回合进入该基地的随从/_runs/e2e-1795439907348-z42jsu/猛龙怪客-POD-计分前消灭目标后收口.jpg| Finding：原先没有记录 POD 版已消费该规则的对象级证据。本轮补测并验证两类目标及负向候选边界；没有发现运行时缺口。 |
| 卡牌 | vigilantes_pod | vigilantes_shift_pod | 铁杆神探 | Shift | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes_pod | vigilantes_foxy_green_pod | 狐狸翠 | Foxy Green | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes_pod | vigilantes_brojak_pod | 神探布洛杰克 | Brojak | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes_pod | vigilantes_stoneford_pod | 破萝飞龙 | Stoneford | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | vigilantes_pod | vigilantes_dusty_henry_pod | 瞌睡的亨利 | Dusty Henry | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | truckers | truckers_fixin_to_fix_it | 修理 | Fixin' to Fix It | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | truckers | truckers_dekotora | 暴走卡车 | Dekotora | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | truckers | truckers_high_speed_chase | 高速追逐战 | High-Speed Chase | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | truckers | truckers_rubber_chicken | 橡皮鸡 | Rubber Chicken | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | truckers | truckers_hotwire | 短路点火 | Hotwire | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | truckers | truckers_skinny_minnie | 皮包骨米妮 | Skinny Minnie | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | truckers | truckers_el_bandido | 埃尔班迪多 | El Bandido | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | truckers | truckers_rally | 车友聚会 | Rally | action | 1 | 补审中 | “Give one of your minions +1 power until the end of the turn for each action on its base. Special: Play before a base scores and give one of your minions there +2 power for each action on its base instead.” / [AEG Truckers](https://smashup-rulebook.alderac.com/wiki/Truckers) | `truckersRally`; `onPlay`/`special` registration in `abilities/zhongguo.ts`; dual-mode legality in `domain/playLegality.ts` | 2026-12-27 复测通过，abilities/zhongguo-new-factions.test.ts 2583–2690，正常与计分前均执行，浏览器复验仍阻塞 | Ordinary mode counts all actions, grants +1 each; special mode uses scoring base, counts all actions and grants +2 each; both restrict target to your minion. |
| 卡牌 | truckers | truckers_good_buddy | 好伙伴 | Good Buddy | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | truckers | truckers_convoy | 车队 | Convoy | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | truckers | truckers_cab_over_pete | 平头彼特 | Cab-over Pete | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | truckers | truckers_armored_truck | 装甲卡车 | Armored Truck | action | 1 | 待补审 |  |  |  |  |
| 基地 | truckers | base_the_greasy_spoon | 廉价小饭馆 | The Greasy Spoon | base | 1 | 待补审 |  |  |  |  |
| 基地 | truckers | base_truck_stop | 卡车服务站 | Truck Stop | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | disco_dancers | disco_dancers_diva | 主唱 | Diva | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | disco_dancers | disco_dancers_get_down_tonight | 就在今晚 | Get Down Tonight | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | disco_dancers | disco_dancers_ul_disco_lou | 迪斯科·卢 | UL Disco Lou | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | disco_dancers | disco_dancers_we_are_family | 我们是一家人 | We Are Family | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | disco_dancers | disco_dancers_disco_inferno | 迪斯科地狱 | Disco Inferno | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | disco_dancers | disco_dancers_roller | 轮滑舞娘 | Roller | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | disco_dancers | disco_dancers_celebration | 庆祝 | Celebration | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | disco_dancers | disco_dancers_i_will_survive | 我会活下去 | I Will Survive | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | disco_dancers | disco_dancers_its_raining_men | 男人雨 | It's Raining Men | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | disco_dancers | disco_dancers_dancing_king | 舞王 | Dancing King | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | disco_dancers | disco_dancers_im_so_excited | 我很亢奋 | I'm So Excited | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | disco_dancers | disco_dancers_last_dance | 最后的舞曲 | Last Dance | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | disco_dancers | disco_dancers_stayin_alive | 活着 | Stayin' Alive | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | disco_dancers | disco_dancers_turn_the_beat_around | 节拍一转 | Turn The Beat Around | action | 1 | 补审中 | “战术 - 节拍一转：使一个随从 +1 战力直到回合结束。每有 1 个随从受到影响，你选择该处 1 个随从 -1 战力直到回合结束。特殊：可以在基地计分前打出。” / `public/assets/i18n/zh-CN/smashup/cards/zhongguo.png`, index `42`, bottom faction label「迪厅舞王」 | `discoDancersTurnTheBeatAround`; `onPlay`/`special` registration in `abilities/zhongguo.ts`; dual-mode legality in `domain/playLegality.ts` | 2026-12-27 复测通过，abilities/zhongguo-new-factions.test.ts 2691–2799，正常与计分前均执行，浏览器复验仍阻塞 | Runtime now supports ordinary play on any base and the before-scoring special on the scoring base; penalty target stays on the boosted minion's base. |
| 基地 | disco_dancers | base_funky_town | 时髦镇 | Funky Town | base | 1 | 待补审 |  |  |  |  |
| 基地 | disco_dancers | base_boogie_wonderland | 摇摆仙境 | Boogie Wonderland | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_da_wa | 大娃 | Da Wa | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_er_wa | 二娃 | Er Wa | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_san_wa | 三娃 | San Wa | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_si_wa | 四娃 | Si Wa | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_wu_wa | 五娃 | Wu Wa | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_liu_wa | 六娃 | Liu Wa | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_qi_wa | 七娃 | Qi Wa | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_one_vine_seven_flowers | 一根藤上七朵花 | One Vine, Seven Flowers | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_purple_gold_gourd | 紫金宝葫芦 | Purple Gold Gourd | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_strength_in_numbers | 人多力量大 | Strength in Numbers | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_where_do_you_think_youre_going | 妖精哪里逃 | Where Do You Think You're Going? | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_jade_ruyi | 玉如意 | Jade Ruyi | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_no_presence | 毫无存在感 | No Presence at All | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_pangolin | 穿山甲 | Pangolin | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_one_at_a_time | 一个一个来 | One at a Time | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_pop | 碰！（葫芦裂开） | Pop! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_release_my_grandpa | 快放了我爷爷！ | Release My Grandpa! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_butterfly_sisters_help | 蝴蝶妹妹的帮助 | Butterfly Sister's Help | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | huluwawa | huluwawa_little_king_kong | 葫芦小金刚 | Little King Kong | titan | 1 | 补审中 | Special: You may play this titan to a base with no minions instead of your normal minion play. Ongoing: When this titan would be removed after losing a titan clash, move it to another base instead. Ongoing: Once per turn for each player, after one of your minions uses an ability, you may have another of your minions use the same talent ability. | domain/index.ts 的泰坦对决移除替代和 abilities/huluwawa.ts 的目的地选择及天赋复制 | smashup.smoke.test.ts 的葫芦小金刚输掉泰坦对决用例，abilities/huluwawa.test.ts 的三条复制用例 | 败方必须移动到另一基地，不能跳过。复制六娃写入限时修正，本回合已复制则不再提示。未复验替代通常随从打出及真实页面。 |
| 基地 | huluwawa | base_huluwawa_mountain | 葫芦山 | Huluwawa Mountain | base | 1 | 待补审 |  |  |  |  |
| 基地 | huluwawa | base_seven_colored_lotus | 七彩莲蓬 | Seven-Colored Lotus Pod | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats | kitty_cats_mr_grumpers | 坏脾气先生 | Mr. Grumpers | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats | kitty_cats_muffin | 松饼 | Muffin | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats | kitty_cats_whiskers | 威斯克 | Whiskers | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats | kitty_cats_queen_fluffy | 毛茸茸女王 | Queen Fluffy | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats | kitty_cats_grumpiness | 悲哀 | Grumpiness | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats | kitty_cats_cat_fight | 猫咪打架 | Cat Fight | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats | kitty_cats_cats_paw | 猫咪的爪子 | Cat's Paw | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats | kitty_cats_invisible_bicycle | 隐形自行车 | Invisible Bicycle | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats | kitty_cats_nine_lives | 九条命 | Nine Lives | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats | kitty_cats_hang_in_there | 坚持下去 | Hang in There | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats | kitty_cats_hissy_fit | 发脾气 | Hissy Fit | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats | kitty_cats_can_has_cheeseburger | 我能吃起士堡吗? | Can Has Cheeseburger? | action | 1 | 待补审 |  |  |  |  |
| 基地 | kitty_cats | base_cat_fanciers_alley | 诡猫巷 | Cat Fanciers’ Alley | base | 1 | 待补审 |  |  |  |  |
| 基地 | kitty_cats | base_house_of_nine_lives | 九命之家 | House of Nine Lives | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats_pod | kitty_cats_mr_grumpers_pod | 坏脾气先生 | Mr. Grumpers | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats_pod | kitty_cats_muffin_pod | 松饼 | Muffin | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats_pod | kitty_cats_whiskers_pod | 威斯克 | Whiskers | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats_pod | kitty_cats_queen_fluffy_pod | 毛茸茸女王 | Queen Fluffy | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats_pod | kitty_cats_hang_in_there_pod | 坚持下去 | Hang in There | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats_pod | kitty_cats_nine_lives_pod | 九条命 | Nine Lives | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats_pod | kitty_cats_invisible_bicycle_pod | 隐形自行车 | Invisible Bicycle | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats_pod | kitty_cats_cats_paw_pod | 猫咪的爪子 | Cat's Paw | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats_pod | kitty_cats_grumpiness_pod | 悲哀 | Grumpiness | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats_pod | kitty_cats_cat_fight_pod | 猫咪打架 | Cat Fight | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats_pod | kitty_cats_can_has_cheeseburger_pod | 我能吃起士堡吗? | Can Has Cheeseburger? | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kitty_cats_pod | kitty_cats_hissy_fit_pod | 发脾气 | Hissy Fit | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses | mythic_horses_starlyte | 星耀 | Starlyte | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses | mythic_horses_pinkie | Pinkie | Pinkie | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses | mythic_horses_seastar | 海星 | Seastar | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses | mythic_horses_rainbow | 彩虹 | Rainbow | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses | mythic_horses_teaching_power | 教学之力 | Teaching Power | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses | mythic_horses_sharing_power | 分享之力 | Sharing Power | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses | mythic_horses_super_future_space_armor_power | 超未来装甲之力 | Super Future Space Armor Power | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses | mythic_horses_togetherness_power | 同行之力 | Togetherness Power | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses | mythic_horses_encouragement_power | 鼓舞之力 | Encouragement Power | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses | mythic_horses_adventure_power | 冒险之力 | Adventure Power | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses | mythic_horses_freedom_power | 自由之力 | Freedom Power | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses | mythic_horses_friendship_power | 友谊之力 | Friendship Power | action | 1 | 待补审 |  |  |  |  |
| 基地 | mythic_horses | base_land_of_balance | 平衡之地 | Land of Balance | base | 1 | 待补审 |  |  |  |  |
| 基地 | mythic_horses | base_pony_paradise | 小马乐园 | Pony Paradise | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses_pod | mythic_horses_pinkie_pod | 萍琪 | Pinkie | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses_pod | mythic_horses_seastar_pod | 海星 | Seastar | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses_pod | mythic_horses_rainbow_pod | 彩虹 | Rainbow | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses_pod | mythic_horses_starlyte_pod | 星耀 | Starlyte | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses_pod | mythic_horses_friendship_power_pod | 友谊之力 | Friendship Power | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses_pod | mythic_horses_togetherness_power_pod | 同行之力 | Togetherness Power | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses_pod | mythic_horses_teaching_power_pod | 教学之力 | Teaching Power | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses_pod | mythic_horses_sharing_power_pod | 分享之力 | Sharing Power | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses_pod | mythic_horses_encouragement_power_pod | 鼓舞之力 | Encouragement Power | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses_pod | mythic_horses_freedom_power_pod | 自由之力 | Freedom Power | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses_pod | mythic_horses_adventure_power_pod | 冒险之力 | Adventure Power | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_horses_pod | mythic_horses_super_future_space_armor_power_pod | 超未来装甲之力 | Super Future Space Armor Power | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | round_table_knights | round_table_knights_king_arthur | 亚瑟王 | King Arthur | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | round_table_knights | round_table_knights_galahad | 加拉哈德 | Galahad | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | round_table_knights | round_table_knights_gawain | 加文 | Gawain | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | round_table_knights | round_table_knights_guinevere | 格尼薇儿 | Guinevere | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | round_table_knights | round_table_knights_lancelot | 兰斯洛特 | Lancelot | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | round_table_knights | round_table_knights_merlin | 梅林 | Merlin | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | round_table_knights | round_table_knights_percival | 帕西瓦尔 | Percival | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | round_table_knights | round_table_knights_a_questing | 踏上征途 | A Questing | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | round_table_knights | round_table_knights_excalibur | 圣剑 Excalibur | Excalibur | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | round_table_knights | round_table_knights_good_deed | 善行 | Good Deed | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | round_table_knights | round_table_knights_merlins_library | 梅林藏书馆 | Merlin's Library | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | round_table_knights | round_table_knights_noble_steed | 高贵坐骑 | Noble Steed | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | round_table_knights | round_table_knights_the_fisher_king | 渔夫王 | The Fisher King | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | round_table_knights | round_table_knights_the_grail | 圣杯 | The Grail | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | round_table_knights | round_table_knights_the_green_knight | 绿衣骑士 | The Green Knight | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | round_table_knights | round_table_knights_the_lady_of_the_lake | 湖中女神 | The Lady of the Lake | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | round_table_knights | round_table_knights_the_mists_of_avalon | 阿瓦隆迷雾 | The Mists of Avalon | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | round_table_knights | round_table_knights_the_questing_beast | 追踪野兽 | The Questing Beast | action | 1 | 待补审 |  |  |  |  |
| 基地 | round_table_knights | base_camelot | 卡美洛 | Camelot | base | 1 | 待补审 |  |  |  |  |
| 基地 | round_table_knights | base_round_table | 圆桌会议 | Round Table | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | goblins | goblins_chaos_lord | 混沌领主 | Chaos Lord | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | goblins | goblins_diviner | 占卜师 | Diviner | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | goblins | goblins_blaster | 爆破手 | Blaster | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | goblins | goblins_gobbo | Gobbo | Gobbo | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | goblins | goblins_magic_helmet | “魔法”头盔 | "Magic" Helmet | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | goblins | goblins_a_little_help | 一点帮助 | A Little Help | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | goblins | goblins_bushwhacking | 伏击 | Bushwhacking | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | goblins | goblins_demolition | 爆破 | Demolition | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | goblins | goblins_recruiters | 哥布林招募员 | Goblin Recruiters | action | 1 | 补审完成 | 原文：`Play on a base. Ongoing: After you flip a coin, if it was heads, draw a card; if tails, you may shuffle a card from your discard pile into your deck.`；来源：[AEG Goblins](https://smashup-rulebook.alderac.com/wiki/Goblins)，本地原文 `public/locales/en/game-smashup.json:11922` / `public/locales/zh-CN/game-smashup.json:11879` | `src/games/smashup/abilities/goblins.ts:795-852,1137-1154` 按行动卡拥有者收集触发；正面抽一张，反面允许选择弃牌堆的一张洗回牌库 | `src/games/smashup/__tests__/abilities/goblins.test.ts:165-235`；11/11 通过；正面验证抽牌 UID，反面验证玩家选择后牌进入牌库并离开弃牌堆；真实浏览器 E2E 通过：e2e/smashup/smashup-supplemental-card-effects.e2e.ts:24；截图：test-results/evidence-screenshots/smashup/smashup-supplemental-card-effects.e2e/哥布林招募员在真实掷币后按正反面抽牌或洗回弃牌/_runs/e2e-1795439773936-xhe0x8/哥布林招募员-硬币结果结算后区域状态.jpg| Finding：此前只有反面分支的对象级行为用例。本轮补齐正面分支验证；两种结果与官方文本一致。 |
| 卡牌 | goblins | goblins_he_who_smelt_it | 谁放的屁 | He Who Smelt It | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | goblins | goblins_make_your_own_luck | 自己制造好运 | Make Your Own Luck | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | goblins | goblins_revving_up | 加足马力 | Revving Up | action | 1 | 待补审 |  |  |  |  |
| 基地 | goblins | base_goblin_caves | 哥布林洞穴 | Goblin Caves | base | 1 | 待补审 |  |  |  |  |
| 基地 | goblins | base_goblin_town | 哥布林镇 | Goblin Town | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_dwarves | munchkin_dwarves_dwarf_king | 矮人王 | Dwarf King | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_dwarves | munchkin_dwarves_loot_lover | 宝藏爱好者 | Loot Lover | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_dwarves | munchkin_dwarves_gold_digger | 黄金挖掘者 | Gold Digger | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_dwarves | munchkin_dwarves_gem_grabber | 宝石抓取者 | Gem Grabber | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_dwarves | munchkin_dwarves_anything_for_money | 为了钱什么都可以 | Anything for Money | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_dwarves | munchkin_dwarves_cash_out | 套现 | Cash Out | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_dwarves | munchkin_dwarves_cunning_plan | 狡猾计划 | Cunning Plan | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_dwarves | munchkin_dwarves_greed_is_good | 贪婪是好的 | Greed is Good | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_dwarves | munchkin_dwarves_hidden_assets | 隐藏资产 | Hidden Assets | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_dwarves | munchkin_dwarves_mine | 我的！ | Mine! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_dwarves | munchkin_dwarves_no_my_precious | 不！我的宝贝！ | No! My Precious! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_dwarves | munchkin_dwarves_salvage | 打捞 | Salvage | action | 1 | 待补审 |  |  |  |  |
| 基地 | munchkin_dwarves | base_the_mines | 矿洞 | The Mines | base | 1 | 待补审 |  |  |  |  |
| 基地 | munchkin_dwarves | base_treasure_bath | 宝藏池 | Treasure Bath | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_halflings | munchkin_halflings_shire_marshal | 夏尔首领 | Shire Marshal | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_halflings | munchkin_halflings_pestling | 调皮鬼 | Pestling | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_halflings | munchkin_halflings_bardling | 吟游诗人 | Bardling | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_halflings | munchkin_halflings_quarterling | 半身人 | Quarterling | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_halflings | munchkin_halflings_last_call | 最后通牒 | Last Call | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_halflings | munchkin_halflings_lunch_run | 午餐散步 | Lunch Run | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_halflings | munchkin_halflings_out_of_nowhere | 偷袭 | Out Of Nowhere | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_halflings | munchkin_halflings_rude_awakening | 惊醒 | Rude Awakening | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_halflings | munchkin_halflings_small_but_tough | 小而坚韧 | Small But Tough | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_halflings | munchkin_halflings_sneaksy | 偷偷摸摸 | Sneaksy | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_halflings | munchkin_halflings_spoiled_brats | 被宠坏的小家伙 | Spoiled Brats | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_halflings | munchkin_halflings_unexpected_party | 意外的派对 | Unexpected Party | action | 2 | 待补审 |  |  |  |  |
| 基地 | munchkin_halflings | base_birthday_party | 生日派对 | Birthday Party | base | 1 | 待补审 |  |  |  |  |
| 基地 | munchkin_halflings | base_subterranean_lair | 地下矮屋 | Subterranean Lair | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_thieves | munchkin_thieves_master_thief | 盗贼大师 | Master Thief | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_thieves | munchkin_thieves_fence | 销赃犯 | Fence | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_thieves | munchkin_thieves_cat_burglar | 猫咪窃贼 | Cat Burglar | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_thieves | munchkin_thieves_pickpocket | 扒手 | Pickpocket | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_thieves | munchkin_thieves_backstab | 背刺 | Backstab | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_thieves | munchkin_thieves_clever_distraction | 转移注意力 | Clever Distraction | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_thieves | munchkin_thieves_mugging | 打劫 | Mugging | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_thieves | munchkin_thieves_potion_bandolier | 药水腰带 | Potion Bandolier | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_thieves | munchkin_thieves_secret_stash | 秘密藏匿处 | Secret Stash | action | 1 | 补审完成 | 原文：`Play on a base and store the top three cards of the treasure deck under this card. Ongoing: At the start of your turn, draw a card stored under this card. Talent: If this card has only one stored card, destroy this card to play it.`；来源：[AEG Thieves](https://smashup-rulebook.alderac.com/wiki/Thieves)，本地原文 `public/locales/en/game-smashup.json:12485` / `public/locales/zh-CN/game-smashup.json:12442` | `src/games/smashup/abilities/munchkin.ts:953-1017,3336-3412` 实现顶三张存放、拥有者回合开始取一张、唯一存牌时消灭并额外打出；`src/games/smashup/domain/reduce.ts:709-712,3042-3044,5246-5265` 处理基地离场清理和取回；`src/games/smashup/domain/index.ts:3185-3201` 对对手隐藏存牌内容 | `src/games/smashup/__tests__/abilities/munchkin-secret-stash.test.ts:31-144` 3/3 通过；`src/games/smashup/__tests__/munchkinMechanics.test.ts:5364-5403` 验证计分不额外发宝藏；Munchkin mechanics 99/99 通过；真实浏览器 E2E 通过：e2e/smashup/smashup-munchkin-monster-treasure-ui.e2e.ts:14974；截图：test-results/evidence-screenshots/smashup/smashup-munchkin-monster-treasure-ui.e2e/秘密藏匿处从手牌存三张宝藏、每次拥有者回合取一张，剩一张后通过天赋额外打出/_runs/e2e-1795439423084-ypvoy5/秘密藏匿处-天赋消灭自身并额外打出宝藏随从.jpg| Finding：旧实现把此牌错当基地计分奖励，未实现存牌、回合取牌与天赋。已改为卡面行为，并移除错误的计分奖励；AEG 原文不含“face down”，中英文描述已对齐。存牌对手视角由现有私密存牌投影隐藏。 |
| 卡牌 | munchkin_thieves | munchkin_thieves_smuggling | 走私 | Smuggling | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_thieves | munchkin_thieves_strip_bare | 剥光 | Strip Bare | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_thieves | munchkin_thieves_swipe | 顺手拿走 | Swipe | action | 2 | 待补审 |  |  |  |  |
| 基地 | munchkin_thieves | base_the_coffers | 金库 | The Coffers | base | 1 | 待补审 |  |  |  |  |
| 基地 | munchkin_thieves | base_thieves_guild | 盗贼公会 | Thieves' Guild | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_mages | munchkin_mages_blaster_master | 爆破大师 | Blaster Master | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_mages | munchkin_mages_happy_zapper | 快乐小法师 | Happy Zapper | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_mages | munchkin_mages_wand_whiz | 魔杖天才 | Wand Whiz | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_mages | munchkin_mages_scroll_shuffler | 勤读者 | Scroll Shuffler | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_mages | munchkin_mages_charm | 魅力 | Charm | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_mages | munchkin_mages_embiggen | 大上一倍 | Embiggen | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_mages | munchkin_mages_mass_summoning | 大召唤 | Mass Summoning | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_mages | munchkin_mages_portal_to_beyond | 通往次元之门 | Portal to Beyond | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_mages | munchkin_mages_recover_arcane_wisdom | 恢复奥术智慧 | Recover Arcane Wisdom | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_mages | munchkin_mages_some_enchanted_evening | 神奇的夜晚 | Some Enchanted Evening | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_mages | munchkin_mages_speed_reading | 快速阅读 | Speed Reading | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_mages | munchkin_mages_zzzzzap | 快速攻击！ | Zzzzzap! | action | 2 | 待补审 |  |  |  |  |
| 基地 | munchkin_mages | base_dimension_doors | 次元之门 | Dimension Doors | base | 1 | 待补审 |  |  |  |  |
| 基地 | munchkin_mages | base_mages_tower | 法师之塔 | Mage's Tower | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_elves | munchkin_elves_fae_fighter | 精灵斗士 | Fae Fighter | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_elves | munchkin_elves_lord_of_the_prance | 优雅贵族 | Lord of the Prance | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_elves | munchkin_elves_flower_child | 花之子 | Flower Child | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_elves | munchkin_elves_elf_help_guru | 精灵帮助大师 | Elf Help Guru | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_elves | munchkin_elves_after_you | 在你之后 | After You | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_elves | munchkin_elves_dancing_root | 舞动之根 | Dancing Root | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_elves | munchkin_elves_helping_hands | 援手 | Helping Hands | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_elves | munchkin_elves_pumping_iron | 力量训练 | Pumping Iron | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_elves | munchkin_elves_run_away | 逃跑吧！ | Run Away! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_elves | munchkin_elves_run_away_more | 赶紧逃跑吧！ | Run Away More! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_elves | munchkin_elves_trade | 贸易 | Trade | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_elves | munchkin_elves_traveling_elf | 旅行精灵 | Traveling Elf | action | 1 | 待补审 |  |  |  |  |
| 基地 | munchkin_elves | base_helpers_hollow | 援助山谷 | Helper's Hollow | base | 1 | 待补审 |  |  |  |  |
| 基地 | munchkin_elves | base_treehouse | 树屋 | Treehouse | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_clerics | munchkin_clerics_cardinal | 红衣主教 | Cardinal | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_clerics | munchkin_clerics_deep_friar | 资深修士 | Deep Friar | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_clerics | munchkin_clerics_turner | 特纳 | Turner | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_clerics | munchkin_clerics_holy_roller | 圣临者 | Holy Roller | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_clerics | munchkin_clerics_bin_and_gone | 垃圾处理 | Bin and Gone | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_clerics | munchkin_clerics_collection_plate | 光盘 | Collection Plate | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_clerics | munchkin_clerics_curse_of_imprisonment | 监禁诅咒 | Curse of Imprisonment | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_clerics | munchkin_clerics_curse_of_uselessness | 无用诅咒 | Curse of Uselessness | action | 1 | 补审完成 | 原文：`Play on a minion. Ongoing: This minion adds no power to the base it is on.`；来源：[AEG Clerics](https://smashup-rulebook.alderac.com/wiki/Clerics)，本地原文 `public/locales/en/game-smashup.json:12577` / `public/locales/zh-CN/game-smashup.json:12534` | `src/games/smashup/domain/ongoingModifiers.ts:1220-1227` 识别该附着效果，`:1324,1354` 的基地力量消费者将宿主贡献计为 0，同时保留宿主实际力量 | `src/games/smashup/__tests__/abilities/munchkin-clerics.test.ts:414-452`；15/15 通过；总基地力量从 7 变为 2，移除诅咒后恢复为 7；真实浏览器 E2E 通过：e2e/smashup/smashup-munchkin-monster-treasure-ui.e2e.ts:18582；截图：test-results/evidence-screenshots/smashup/smashup-munchkin-monster-treasure-ui.e2e/牧师无用诅咒从真实手牌入口手动选择对手随从并排除基地力量/_runs/e2e-1795440175697-n7jqzg/牧师-无用诅咒-附着后基地力量排除目标随从.jpg| Finding：未发现实现缺口；已逐项确认“不计入基地力量”与“宿主仍有自身力量”语义，且移除后消费者恢复。 |
| 卡牌 | munchkin_clerics | munchkin_clerics_good_habits | 好习惯 | Good Habits | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_clerics | munchkin_clerics_join_the_club | 加入团队 | Join the Club | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_clerics | munchkin_clerics_remove_curse | 解除诅咒 | Remove Curse | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_clerics | munchkin_clerics_word_of_recall | 回忆祷词 | Word of Recall | action | 1 | 待补审 |  |  |  |  |
| 基地 | munchkin_clerics | base_hotel_of_holiness | 圣洁酒店 | Hotel of Holiness | base | 1 | 待补审 |  |  |  |  |
| 基地 | munchkin_clerics | base_whack_a_ghoul | 抓鬼 | Whack-A-Ghoul | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_orcs | munchkin_orcs_sword_lord | 剑王 | Sword Lord | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_orcs | munchkin_orcs_topper_chopper | 粉碎者 | Topper Chopper | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_orcs | munchkin_orcs_hammer_slammer | 重击者 | Hammer Slammer | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_orcs | munchkin_orcs_dork_orc | 呆瓜兽人 | Dork Orc | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_orcs | munchkin_orcs_and_stay_down | 躺下！ | And Stay Down! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_orcs | munchkin_orcs_angry_pillagers | 愤怒的掠夺者 | Angry Pillagers | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_orcs | munchkin_orcs_crush | 挤碎 | Crush | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_orcs | munchkin_orcs_death_breath | 死亡之息 | Death Breath | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_orcs | munchkin_orcs_dogpile | 狗堆 | Dogpile | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_orcs | munchkin_orcs_gimme | 给我！ | Gimme! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_orcs | munchkin_orcs_stalling | 洗手间 | Stalling | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_orcs | munchkin_orcs_too_tough | 太难了 | Too Tough | action | 1 | 待补审 |  |  |  |  |
| 基地 | munchkin_orcs | base_garrison | 要塞 | Garrison | base | 1 | 待补审 |  |  |  |  |
| 基地 | munchkin_orcs | base_the_pits | 坑洞 | The Pits | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_warriors | munchkin_warriors_big_hero | 大英雄 | Big Hero | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_warriors | munchkin_warriors_star_player | 明星勇士 | Star Player | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_warriors | munchkin_warriors_berserker | 狂战士 | Berserker | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_warriors | munchkin_warriors_taunter | 嘲讽者 | Taunter | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_warriors | munchkin_warriors_campaign | 领导运动 | Campaign | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_warriors | munchkin_warriors_cleave | 斩杀 | Cleave | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_warriors | munchkin_warriors_dumbbells | 哑铃 | Dumbbells | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_warriors | munchkin_warriors_dungeon_bait | 地牢诱饵 | Dungeon Bait | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_warriors | munchkin_warriors_eternal_hero | 永恒的英雄 | Eternal Hero | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_warriors | munchkin_warriors_ruckus | 骚乱 | Ruckus | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_warriors | munchkin_warriors_shield_of_ubiquity | 无处不在之盾 | Shield of Ubiquity | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | munchkin_warriors | munchkin_warriors_war_cry | 战争怒吼 | War Cry | action | 1 | 待补审 |  |  |  |  |
| 基地 | munchkin_warriors | base_bastion | 堡垒 | Bastion | base | 1 | 待补审 |  |  |  |  |
| 基地 | munchkin_warriors | base_the_gauntlet | 锦标赛 | The Gauntlet | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | paladins | paladins_roland | 罗兰 | Roland | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | paladins | paladins_devout_pastor | 虔诚的牧师 | Devout Pastor | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | paladins | paladins_senior_mentor | 年迈导师 | Senior Mentor | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | paladins | paladins_novice_knight | 新手骑士 | Novice Knight | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | paladins | paladins_durandal | 杜尔南圣剑 | Durandal | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | paladins | paladins_knights_duel | 骑士决斗 | Knight's Duel | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | paladins | paladins_battle_cry | 战呼 | Battle Cry | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | paladins | paladins_holy_light_blessing | 圣光加身 | Holy Light Blessing | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | paladins | paladins_expel | 驱离 | Expel | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | paladins | paladins_spread_the_oracle | 传播圣言 | Spread the Oracle | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | paladins | paladins_climb_the_holy_stairs | 登圣长阶 | Climb the Holy Stairs | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | paladins | paladins_heavenly_soldiers_descend | 神兵天降 | Heavenly Soldiers Descend | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | paladins | paladins_seraphim | 神圣炽天使 | Seraphim | titan | 1 | 待补审 |  |  |  |  |
| 基地 | paladins | base_paladins_monastery | 修道院 | Monastery | base | 1 | 待补审 |  |  |  |  |
| 基地 | paladins | base_paladins_roncesvalles_gorge | 龙塞沃峡谷 | Roncesvalles Gorge | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses | princesses_marie_degraw | 玛丽·德格劳 | Marie DeGraw | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses | princesses_eliza | 伊莱莎 | Eliza | minion | 1 | 补审中 | Ongoing: Other players can play no more than one extra card each turn. | domain/commands.ts 按已有额外牌次数及本次匹配额度判断，domain/reduce.ts 区分指定额度和通常行动 | abilities/nightmare-before-christmas-supplemental-object-coverage.test.ts，abilities/princesses.test.ts | 允许先用莎莉额外行动再打通常行动。已有一次额外牌时，即使未使用通常行动也会拒绝第二次额外行动。未重验全部组合。 |
| 卡牌 | princesses | princesses_snow_white | 白雪公主 | Snow White | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses | princesses_apricot | 杏子公主 | Apricot | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses | princesses_griselda | 格丽泽尔达 | Griselda | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses | princesses_sleeping_beauty | 睡美人 | Sleeping Beauty | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses | princesses_happily_ever_after | 永远幸福 | Happily Ever After | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses | princesses_true_loves_kiss | 真爱之吻 | True Love’s Kiss | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | princesses | princesses_direct_to_dvd_sequel | 直出结局 | Direct to DVD Sequel | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | princesses | princesses_woodland_helpers | 丛林帮手 | Woodland Helpers | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses | princesses_some_day_my_prince_will_come | 总有一天我的王子会来的 | Some Day My Prince Will Come | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses | princesses_fairy_godmother | 妖精奶奶 | Fairy Godmother | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses | princesses_skillet | 平底锅 | Skillet | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | princesses | princesses_heirloom | 传家宝 | Heirloom | action | 3 | 待补审 |  |  |  |  |
| 卡牌 | princesses | princesses_tale_as_old_as_time | 古老的传说 | Tale as Old as Time | action | 1 | 待补审 |  |  |  |  |
| 基地 | princesses | base_beautiful_castle | 美丽城堡 | Beautiful Castle | base | 1 | 待补审 |  |  |  |  |
| 基地 | princesses | base_castle_of_ice | 冰之城堡 | Ice Castle | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses_pod | princesses_griselda_pod | 格丽泽尔达 | Griselda | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses_pod | princesses_sleeping_beauty_pod | 睡美人 | Sleeping Beauty | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses_pod | princesses_eliza_pod | 伊莱莎 | Eliza | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses_pod | princesses_marie_degraw_pod | 玛丽·德格劳 | Marie DeGraw | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses_pod | princesses_apricot_pod | 杏子公主 | Apricot | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses_pod | princesses_snow_white_pod | 白雪公主 | Snow White | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses_pod | princesses_skillet_pod | 平底锅 | Skillet | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | princesses_pod | princesses_tale_as_old_as_time_pod | 古老的传说 | Tale as Old as Time | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses_pod | princesses_true_loves_kiss_pod | 真爱之吻 | True Love’s Kiss | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | princesses_pod | princesses_heirloom_pod | 传家宝 | Heirloom | action | 3 | 待补审 |  |  |  |  |
| 卡牌 | princesses_pod | princesses_direct_to_dvd_sequel_pod | 直出结局 | Direct to DVD Sequel | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | princesses_pod | princesses_some_day_my_prince_will_come_pod | 总有一天我的王子会来的 | Some Day My Prince Will Come | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses_pod | princesses_fairy_godmother_pod | 妖精奶奶 | Fairy Godmother | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses_pod | princesses_happily_ever_after_pod | 永远幸福 | Happily Ever After | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | princesses_pod | princesses_woodland_helpers_pod | 丛林帮手 | Woodland Helpers | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sharks | sharks_megalodon | 巨齿鲨 | Megalodon | minion | 1 | 补审完成 | You may destroy a minion of power 4 or less here. Special: Before this base scores, you may destroy a minion here of power 3 or less. | minion + onPlay/special 注册；随从入场、计分前窗口；PLAY_MINION / special trigger；随从打出额度；special 窗口由引擎控制；消灭同基地合法目标；可选 destroy prompt 允许 skip；低战力过滤；交互清空，destroy trigger 后处理 | `abilities/sharks.test.ts:557` 巨齿鲨从真实随从入口打出后，可选择消灭同基地力量≤4随从 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:58` · 2b4f517bc50b01b9 |
| 卡牌 | sharks | sharks_great_white | 大白鲨 | Great White | minion | 2 | 补审完成 | Talent: Move this minion to another base and destroy a minion there of power 2 or less. | minion talent 注册；点击随从天赋；USE_TALENT；talent once/use 状态；自身移动，目的地 2- 被消灭；激活天赋本身承载可选；无合法目标时反馈；交互清空，目标移除 | `abilities/sharks.test.ts:592` 大白鲨天赋移动自身到另一个基地，并只消灭移动后基地力量≤2目标 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:59` · d20356e1142b7fb4 |
| 卡牌 | sharks | sharks_hammerhead | 锤头鲨 | Hammerhead | minion | 3 | 补审完成 | Ongoing: After a minion here is destroyed, place a +1 power counter on this minion. | trigger 注册；destroy 后自动触发；destroy trigger queue；无额外消耗；锤头鲨加指示物；非你消灭不触发由 destroyerId 合同约束；trigger queue 清空 | `abilities/sharks.test.ts:38` 撕裂可通过真实行动入口消灭低力量随从并抽牌，锤头鲨获得指示物 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:60` · d8843c39be98e3df |
| 卡牌 | sharks | sharks_mako | 灰鲭鲨 | Mako | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | sharks | sharks_blood_in_the_water | 血腥水域 | Blood in the Water | action | 2 | 补审完成 | Play on a base. Ongoing: After a minion is destroyed here, you may play a minion here of power 3 or less as an extra minion. | base ongoing + trigger；行动附着基地；destroy 后窗口；PLAY_ACTION + extra minion；powerMax 3，restrictToBase；3- 随从打到触发基地；可跳过；4+ 不候选；extra prompt 清空 | `abilities/sharks.test.ts:777` 血腥水域在该基地有随从被消灭后，只允许立即额外打出力量≤3随从到该基地 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:62` · e87493038ea16a8b |
| 卡牌 | sharks | sharks_week_of_sharks | 鲨鱼周 | Week of Sharks | action | 2 | 补审完成 | Play on a base. Ongoing: If you have a minion here, draw an extra card at the end of your turn. Only use one Week of Sharks ability each turn. | base ongoing endTurn；行动附着基地，endTurn 自动；ADVANCE_PHASE endTurn；同拥有者多张只一次；抽 1；无玩家分支；空牌库由抽牌系统处理；回合推进继续 | `abilities/sharks.test.ts:387` 鲨鱼周在回合结束只按拥有者触发一次额外抽牌 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:63` · 36cf62c1d3e1e15b |
| 卡牌 | sharks | sharks_torn_apart | 撕裂 | Torn Apart | action | 1 | 补审完成 | Destroy a minion of power 3 or less and draw a card. | action onPlay；手牌行动入口；PLAY_ACTION；行动额度；目标被消灭并抽牌；可选/多选不适用；目标阈值过滤；destroy 后触发链收口 | `abilities/sharks.test.ts:38` 撕裂可通过真实行动入口消灭低力量随从并抽牌，锤头鲨获得指示物 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:64` · 1c1aea311e48dcc8 |
| 卡牌 | sharks | sharks_chum | 鱼饵 | Chum | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sharks | sharks_dangerous_waters | 危险水域 | Dangerous Waters | action | 1 | 补审完成 | Play on a base. Talent: Choose a minion here. It gets -2 power until the end of the turn. | base ongoing talent；附着基地后 talent；USE_TALENT ongoing；talent use 状态；同基地目标临时 -2；激活入口承载可选；其他基地不候选；临时修正清理随回合系统 | `abilities/sharks.test.ts:519` 危险水域天赋只影响其附着基地的随从 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:66` · b9265c7998df57a3 |
| 卡牌 | sharks | sharks_feeding_frenzy | 疯狂进食 | Feeding Frenzy | action | 1 | 补审完成 | Choose a base. Destroy any number of minions there of power 2 or less. | action onPlay + multi；手牌行动入口；PLAY_ACTION；行动额度；多个 2- 目标被消灭；任意数量通过 multi min=0/skip 合同；高力量过滤；multi prompt 清空 | `abilities/sharks.test.ts:75` 疯狂进食按玩家多选消灭任意数量低力量随从 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:67` · 244eef34dd7b27da |
| 卡牌 | sharks | sharks_air_jaws | 飞鲨 | Air Jaws | action | 1 | 补审完成 | Move one of your minions to another base, then destroy a minion there of power 3 or less. | action playNeedsMinion self；手牌选己方随从；PLAY_ACTION + destination prompt；行动额度；源随从移动，目的地低战力目标消灭；第一入口不得二次选随从；非己方不候选；destination prompt 清空 | `abilities/sharks.test.ts:308` 飞鲨通过真实行动入口先选择己方随从，再选择另一个基地并消灭低力量随从 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:68` · 44a49e76192c8a61 |
| 卡牌 | sharks | sharks_freakin_laser_beam | 激光束 | Freakin’ Laser Beam | action | 1 | 补审完成 | Choose one of your minions. Destroy a minion with equal or lower power at your minion’s base. | action playNeedsMinion self；手牌选己方随从；PLAY_ACTION + target prompt；行动额度；同基地合法目标消灭；非己方源不可选；高战力不候选；target prompt 清空 | `abilities/sharks.test.ts:342` 激光束第一入口只能选择己方随从，合法后再消灭同基地低战力目标 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:69` · b2fe114c952f2981 |
| 卡牌 | sharks | sharks_helicoprion | 旋齿鲨 | Helicoprion | titan | 1 | 待补审 |  |  |  |  |
| 基地 | sharks | base_shark_reef | 鲨鱼领地 | Shark Reef | base | 1 | 补审完成 | The player who destroys a minion here may place a +1 power counter on one of their minions. | base ability；destroy 后 optional trigger；trigger queue；无消耗；destroyer 的己方随从 +1；可跳过；非 destroyer 随从不候选；base trigger 清空 | `abilities/sharks.test.ts:849` 鲨鱼领地不会把缺少 destroyerId 的消灭事件默认算成当前玩家触发 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:70` · 6e2c2a7f43bc05c2 |
| 基地 | sharks | base_the_deep | 海渊 | The Deep | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | sharks_pod | sharks_blood_in_the_water_pod | 血腥水域 | Blood in the Water | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | sharks_pod | sharks_torn_apart_pod | 撕裂 | Torn Apart | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sharks_pod | sharks_chum_pod | 鱼饵 | Chum | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sharks_pod | sharks_feeding_frenzy_pod | 疯狂进食 | Feeding Frenzy | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sharks_pod | sharks_freakin_laser_beam_pod | 激光束 | Freakin’ Laser Beam | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sharks_pod | sharks_air_jaws_pod | 飞鲨 | Air Jaws | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sharks_pod | sharks_dangerous_waters_pod | 危险水域 | Dangerous Waters | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sharks_pod | sharks_week_of_sharks_pod | 鲨鱼周 | Week of Sharks | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | sharks_pod | sharks_mako_pod | 灰鲭鲨 | Mako | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | sharks_pod | sharks_hammerhead_pod | 锤头鲨 | Hammerhead | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | sharks_pod | sharks_great_white_pod | 大白鲨 | Great White | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | sharks_pod | sharks_megalodon_pod | 巨齿鲨 | Megalodon | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | tornados | tornados_monster_tornado | 龙卷风怪物 | Monster Tornado | minion | 1 | 补审完成 | Talent: Move a minion of power 4 or less from here to another base, or from another base to here. | talent push/pull；talent 入口；USE_TALENT；talent use 状态；4- 随从移动；合法候选存在时可 skip；单候选不自动结算；prompt 清空 | `abilities/tornados.test.ts:61` 龙卷风怪物可把其他基地低力量随从移入自身基地 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:72` · 35e60a36924bddcf |
| 卡牌 | tornados | tornados_cyclone | 气旋 | Cyclone | minion | 2 | 补审完成 | Talent: Move this minion to another base. | minion talent；talent 入口；USE_TALENT；talent use 状态；自身移动到另一基地；激活入口承载可选；不能选当前基地；prompt 清空 | `abilities/tornados.test.ts:171` 气旋天赋以自身为源，只选择目标基地并移动自身 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:73` · cce89d7b783e0fe1 |
| 卡牌 | tornados | tornados_twister | 旋风 | Twister | minion | 3 | 补审完成 | You may move a minion of power 3 or less from here to another base, or from another base to here. | onPlay push/pull；手牌随从入场；PLAY_MINION + optional prompt；随从额度；3- 随从移动；合法候选存在时可 skip；单候选不自动结算；prompt 清空，状态不变 | `abilities/tornados.test.ts:261` 旋风出场可将力量≤3随从从本基地移出或从其他基地移入 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:74` · fb69e4fb96b206fa |
| 卡牌 | tornados | tornados_dust_devil | 尘卷风 | Dust Devil | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | tornados | tornados_trade_winds | 信风 | Trade Winds | action | 2 | 补审完成 | Choose two minions of power 3 or less. Move each one to the other’s base. | action two-step；手牌行动入口；PLAY_ACTION + two prompts；行动额度；两随从交换基地；第二目标必须另一基地且 3-；prompt 链清空 | `abilities/tornados.test.ts:128` 信风从真实出牌进入两个随从选择，且第二候选必须在另一基地 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:76` · 2538a8349d2c4dcc |
| 卡牌 | tornados | tornados_carried_away | 卷走 | Carried Away | action | 2 | 补审完成 | Move a minion to another base. | action playNeedsMinion；手牌选随从；PLAY_ACTION + destination prompt；行动额度；目标随从移动；第一入口已消费，不二次选随从；prompt 清空 | `abilities/tornados.test.ts:31` 卷走可通过真实行动入口移动目标随从到另一个基地 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:77` · d87c33cb40743217 |
| 卡牌 | tornados | tornados_whirlwinds | 旋风群 | Whirlwinds | action | 1 | 补审完成 | You may move any number of your minions to other bases. | action multi + per-target；手牌行动入口；PLAY_ACTION + multi/destination；行动额度；被选己方随从逐个移动；任意数量；每个目标各选目的地；continuation 清空 | `abilities/tornados.test.ts:91` 旋风群为每个被选随从分别选择目标基地 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:78` · b59e626af3f9d063 |
| 卡牌 | tornados | tornados_gone_with_the_wind | 随风而逝 | Gone with the Wind | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tornados | tornados_ripped_off | 扯走 | Ripped Off | action | 1 | 补审完成 | Transfer an action played on a base to another base or on a minion to another minion. | action onPlay；手牌行动入口；PLAY_ACTION；行动额度；行动卡从源转到目标；base/minion 两类目标分支；prompt 清空 | `abilities/tornados.test.ts:205` 扯走的第一段应以 ongoing 直点混合高亮基地持续与附着行动卡 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:80` · fa14c832faac9973 |
| 卡牌 | tornados | tornados_picked_up | 卷起 | Picked Up | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tornados | tornados_not_in_kansas | 不在堪萨斯 | Not in Kansas | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tornados | tornados_over_the_rainbow | 飞越彩虹 | Over the Rainbow | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tornados | tornados_category_5 | 五级风暴 | Category 5 | titan | 1 | 待补审 |  |  |  |  |
| 基地 | tornados | base_trailer_park | 拖车公园 | Trailer Park | base | 1 | 待补审 |  |  |  |  |
| 基地 | tornados | base_tornado_alley | 龙卷风走廊 | Tornado Alley | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | tornados_pod | tornados_not_in_kansas_pod | 不在堪萨斯 | Not in Kansas | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tornados_pod | tornados_picked_up_pod | 卷起 | Picked Up | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tornados_pod | tornados_ripped_off_pod | 扯走 | Ripped Off | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tornados_pod | tornados_over_the_rainbow_pod | 飞越彩虹 | Over the Rainbow | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tornados_pod | tornados_trade_winds_pod | 信风 | Trade Winds | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | tornados_pod | tornados_whirlwinds_pod | 旋风群 | Whirlwinds | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tornados_pod | tornados_gone_with_the_wind_pod | 随风而逝 | Gone with the Wind | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tornados_pod | tornados_carried_away_pod | 卷走 | Carried Away | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | tornados_pod | tornados_dust_devil_pod | 尘卷风 | Dust Devil | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | tornados_pod | tornados_twister_pod | 旋风 | Twister | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | tornados_pod | tornados_cyclone_pod | 气旋 | Cyclone | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | tornados_pod | tornados_monster_tornado_pod | 龙卷风怪物 | Monster Tornado | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks | mythic_greeks_odysseus | 奥德修斯 | Odysseus | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks | mythic_greeks_argonaut | 阿尔戈英雄 | Argonaut | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks | mythic_greeks_jason | 伊阿宋 | Jason | minion | 1 | 补审完成 | Ongoing: Once per turn, after you play an action, you may choose a base and give your minions there +1 power until the end of the turn. | action trigger；onActionPlayed base prompt；trigger queue；once/turn metadata；目标基地己方随从 +1；可选 trigger；敌方不候选；sourceBaseIndex 标记清理 | `abilities/mythic-greeks.test.ts:487` 伊阿宋触发后选择基地给己方随从 +1，且跨基地选择也会标记本回合已用 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:88` · d29cd20cdf06326f |
| 卡牌 | mythic_greeks | mythic_greeks_heracles | 赫拉克勒斯 | Heracles | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks | mythic_greeks_spartan | 斯巴达人 | Spartan | minion | 3 | 补审完成 | Ongoing: Once per turn, after you play an action, you may place a +1 power counter on this minion. | automatic trigger；onActionPlayed self；trigger queue；once/turn metadata；自身 +1 counter；非自己行动不触发；metadata 防重复 | `abilities/mythic-greeks.test.ts:594` 斯巴达人上一回合的 once metadata 不会挡住下一回合再次触发 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:90` · a9f581b46212138e |
| 卡牌 | mythic_greeks | mythic_greeks_favor_of_hades | 哈迪斯的恩惠 | Favor of Hades | action | 1 | 补审完成 | Place an action card from your discard pile into your hand. | action onPlay；手牌行动入口；PLAY_ACTION + card prompt；行动额度；选定行动牌回手；非行动不候选；可选性按 prompt/skip；prompt 清空 | `abilities/mythic-greeks.test.ts:683` 哈迪斯的恩惠从弃牌堆行动牌中选择一张回手 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:91` · d6955306b7c92526 |
| 卡牌 | mythic_greeks | mythic_greeks_favor_of_ares | 阿瑞斯的恩惠 | Favor of Ares | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks | mythic_greeks_favor_of_aphrodite | 阿佛洛狄忒的恩惠 | Favor of Aphrodite | action | 1 | 补审完成 | Play an extra minion. | no-target action；手牌行动入口；PLAY_ACTION；行动额度；minionLimit +1；分支不适用；额度被后续出牌消费 | `abilities/mythic-greeks.test.ts:447` 阿佛洛狄忒的恩惠授予额外随从额度，能在已打出一个随从后再打出第二个随从 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:93` · ac986a79e2099223 |
| 卡牌 | mythic_greeks | mythic_greeks_favor_of_dionysus | 狄俄尼索斯的恩惠 | Favor of Dionysus | action | 1 | 补审完成 | One of your minions gains +1 power until the end of the turn. Play an extra action. You may place this card on top of your deck instead of the discard pile. | action + optional topdeck；手牌行动入口；PLAY_ACTION + prompt；行动额度；+1、extra action、可 topdeck；skip/topdeck 两分支已测；prompt 清空 | `abilities/mythic-greeks.test.ts:183` 狄俄尼索斯的恩惠可选择是否放回牌库顶 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:94` · 9245424c587813d4 |
| 卡牌 | mythic_greeks | mythic_greeks_favor_of_hera | 赫拉的恩惠 | Favor of Hera | action | 1 | 补审完成 | Place a +1 power counter on up to two minions. | action multi any；2026-06-04 按 `temp/smashup-hera-card-crop-20260604-r5c8/slot-33.webp` 回写旧“己方”误判；手牌行动入口；PLAY_ACTION + multi；行动额度；0-2 个任意玩家随从 +1；至多语义允许少选/空选，并已补对手随从可选；multi 清空 | `abilities/mythic-greeks.test.ts:59` 赫拉的恩惠可对任意玩家的至多两个随从放置指示物 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:95` · acf7cee4170ab3dd |
| 卡牌 | mythic_greeks | mythic_greeks_favor_of_athena | 雅典娜的恩惠 | Favor of Athena | action | 1 | 补审完成 | Reveal the top 5 cards of your deck. You may place one of the revealed actions into your hand, and return the rest to the top of your deck in any order. | action reveal/pick/order；手牌行动入口；PLAY_ACTION + pick/order prompts；行动额度；选行动入手、其余回顶；可跳过入手；排序到剩 1 自动收口；reveal/order 清空 | `abilities/mythic-greeks.test.ts:131` 雅典娜的恩惠展示牌库顶5张，由玩家选择行动牌并决定其余回顶顺序 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:96` · 6c88c68305bab493 |
| 卡牌 | mythic_greeks | mythic_greeks_favor_of_apollo | 阿波罗的恩惠 | Favor of Apollo | action | 1 | 补审完成 | Draw a card and play an extra action. | no-target action；手牌行动入口；PLAY_ACTION；行动额度；抽牌，actionLimit +1；空牌库由抽牌系统处理；无 pending | `abilities/mythic-greeks.test.ts:33` 阿波罗的恩惠抽牌并授予额外行动额度 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:97` · ff3965081006ade9 |
| 卡牌 | mythic_greeks | mythic_greeks_favor_of_hermes | 赫尔墨斯的恩惠 | Favor of Hermes | action | 1 | 补审完成 | Play two extra actions. | no-target action；手牌行动入口；PLAY_ACTION；行动额度；actionLimit +2；分支不适用；无 pending | `abilities/mythic-greeks.test.ts:343` 赫尔墨斯的恩惠无目标结算两个额外行动且不创建交互 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:98` · 37ae2ce03bd48285 |
| 卡牌 | mythic_greeks | mythic_greeks_favor_of_poseidon | 波塞冬的恩惠 | Favor of Poseidon | action | 1 | 补审完成 | Shuffle up to three cards from your discard pile into your deck. | action multi discard；手牌行动入口；PLAY_ACTION + multi；行动额度；选中弃牌洗回牌库；至多语义允许少选/空选；multi 清空 | `abilities/mythic-greeks.test.ts:94` 波塞冬的恩惠按玩家选择弃牌洗回牌库 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:99` · 15c980cb51d432ef |
| 卡牌 | mythic_greeks | mythic_greeks_favor_of_zeus | 宙斯的恩惠 | Favor of Zeus | action | 1 | 补审完成 | Reduce the breakpoint of a base by 5 until the end of the turn. | action playNeedsBase；手牌选基地；PLAY_ACTION；行动额度；tempBreakpointModifiers 写入；第一入口已消费，不二次选基地；无 pending | `abilities/mythic-greeks.test.ts:368` 宙斯的恩惠使用第一入口基地直接降低爆破点，不再二次弹基地选择 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:100` · 93177945dd9d3cd5 |
| 基地 | mythic_greeks | base_oracle_at_delphi | 特尔斐的神谕 | Oracle at Delphi | base | 1 | 待补审 |  |  |  |  |
| 基地 | mythic_greeks | base_wooden_horse | 特洛伊木马 | Wooden Horse | base | 1 | 补审完成 | After any player plays an action, they may give a minion here +2 power until the end of the turn. | base ability optional；onActionPlayed prompt；trigger queue；无消耗；这里任意随从 +2 temp；可跳过；行动玩家决策；trigger 清空 | `abilities/mythic-greeks.test.ts:398` 特洛伊木马由行动玩家选择这里一个随从并可给任意归属目标 +2 | 历史复用 `smashup-shayu-post-twister-complete-flow-audit-2026-05-15.md:102` · 473d04b17486753f |
| 卡牌 | mythic_greeks_pod | mythic_greeks_favor_of_hades_pod | 哈迪斯的恩惠 (POD) | Favor of Hades | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks_pod | mythic_greeks_favor_of_ares_pod | 阿瑞斯的恩惠 (POD) | Favor of Ares | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks_pod | mythic_greeks_favor_of_aphrodite_pod | 阿佛洛狄忒的恩惠 (POD) | Favor of Aphrodite | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks_pod | mythic_greeks_favor_of_dionysus_pod | 狄俄尼索斯的恩惠 (POD) | Favor of Dionysus | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks_pod | mythic_greeks_favor_of_athena_pod | 雅典娜的恩惠 (POD) | Favor of Athena | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks_pod | mythic_greeks_favor_of_hermes_pod | 赫尔墨斯的恩惠 (POD) | Favor of Hermes | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks_pod | mythic_greeks_favor_of_zeus_pod | 宙斯的恩惠 (POD) | Favor of Zeus | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks_pod | mythic_greeks_favor_of_hera_pod | 赫拉的恩惠 (POD) | Favor of Hera | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks_pod | mythic_greeks_favor_of_apollo_pod | 阿波罗的恩惠 (POD) | Favor of Apollo | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks_pod | mythic_greeks_favor_of_poseidon_pod | 波塞冬的恩惠 (POD) | Favor of Poseidon | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks_pod | mythic_greeks_argonaut_pod | 阿尔戈英雄 (POD) | Argonaut | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks_pod | mythic_greeks_spartan_pod | 斯巴达人 (POD) | Spartan | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks_pod | mythic_greeks_heracles_pod | 赫拉克勒斯 (POD) | Heracles | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks_pod | mythic_greeks_jason_pod | 伊阿宋 (POD) | Jason | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | mythic_greeks_pod | mythic_greeks_odysseus_pod | 奥德修斯 (POD) | Odysseus | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters | shapeshifters_mimic | 变形者 | Mimic | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters | shapeshifters_copycat | 模仿者 | Copycat | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters | shapeshifters_gelf | G.E.L.F. | G.E.L.F. | minion | 2 | 补审完成 | Talent: Search your deck for a non-G.E.L.F. minion of power 4 or less. Shuffle this card into your deck and play that minion here as an extra minion. Shuffle your deck. | talent；先 `CARD_TO_DECK_BOTTOM` 让自身回到牌库，再由 `queueDeckMinionSearch` 的 `extraDeckUidsForShuffle` 把自身纳入最终洗牌。 | `yuanhouFactionAbilities.test.ts:2984` 变形者：G.E.L.F. 天赋将自身洗回牌库后允许选择非第一张合格随从打出 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:47` · 13be12ac8caed948 |
| 卡牌 | shapeshifters | shapeshifters_doppelganger | 相似者 | Doppelganger | minion | 1 | 补审完成 | Special: When this card goes to the discard pile from a base, search your deck for a minion and play it as an extra minion. Shuffle your deck. | `onMinionDiscardedFromBase` trigger；`queueDeckMinionSearch`。 | `yuanhouFactionAbilities.test.ts:3076` 变形者：相似者从基地进弃牌堆后允许从牌库选择非第一张随从打到原基地 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:49` · 959f236e034b84ec |
| 卡牌 | shapeshifters | shapeshifters_bacta_the_future | 巴卡塔维持的未来 | Bacta the Future | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters | shapeshifters_shell_game | 甲壳比赛 | Shell Game | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters | shapeshifters_genetic_shift | 基因转变 | Genetic Shift | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters | shapeshifters_transmogrify | 变形 | Transmogrify | action | 2 | 补审完成 | Destroy one of your minions. Search your deck for a minion of equal or lower power and play it here as an extra minion. Shuffle your deck. | `playNeedsMinion:self`；`queueDeckMinionSearch`。 | `yuanhouFactionAbilities.test.ts:2500` 变形者：变形术销毁己方随从后允许从牌库选择非第一张合格随从打到同基地 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:41` · c891ffdc99d60a6b |
| 卡牌 | shapeshifters | shapeshifters_really | ...你确定？ | ... Really? | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters | shapeshifters_cellular_bonding | 细胞结合 | Cellular Bonding | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters | shapeshifters_splice_as_nice | 拼接很美子 | Splice as Nice | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters | shapeshifters_mitosis | 有丝分裂 | Mitosis | action | 1 | 补审完成 | Choose one of your minions in play. Play an extra minion with the same name from your hand. | `playNeedsMinion:self`；`shapeshifters_mitosis_choose`。 | `yuanhouFactionAbilities.test.ts:10234` 变形者：有丝分裂在多张同名手牌中按玩家选择额外打出对象 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:48` · 38d832ed3ed77eba |
| 基地 | shapeshifters | base_the_vats | 生体培养缸 | The Vats | base | 1 | 待补审 |  |  |  |  |
| 基地 | shapeshifters | base_faceless_city | 无面者之城 | Faceless City | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters_pod | shapeshifters_transmogrify_pod | 变形 | Transmogrify | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters_pod | shapeshifters_genetic_shift_pod | 基因转变 | Genetic Shift | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters_pod | shapeshifters_mitosis_pod | 有丝分裂 | Mitosis | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters_pod | shapeshifters_really_pod | ...你确定？ | ... Really? | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters_pod | shapeshifters_shell_game_pod | 甲壳比赛 | Shell Game | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters_pod | shapeshifters_splice_as_nice_pod | 拼接很美子 | Splice as Nice | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters_pod | shapeshifters_cellular_bonding_pod | 细胞结合 | Cellular Bonding | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters_pod | shapeshifters_bacta_the_future_pod | 巴卡塔维持的未来 | Bacta the Future | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters_pod | shapeshifters_copycat_pod | 模仿者 | Copycat | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters_pod | shapeshifters_mimic_pod | 变形者 | Mimic | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters_pod | shapeshifters_gelf_pod | G.E.L.F. | G.E.L.F. | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | shapeshifters_pod | shapeshifters_doppelganger_pod | 相似者 | Doppelganger | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | cyborg_apes | cyborg_apes_furious_george | 狂怒的乔治 | Furious George | minion | 4 | 补审完成 | Ongoing: This minion has +1 power for each action on it. | custom power modifier。 | `yuanhouFactionAbilities.test.ts:1360` 电子猿：狂怒的乔治只按自己身上的行动数量动态加力量 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:57` · 7c52d8dcccd65e96 |
| 卡牌 | cyborg_apes | cyborg_apes_baboom | 羌拳 | Baboom | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | cyborg_apes | cyborg_apes_clyde_2_0 | 克莱德2.0 | Clyde 2.0 | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | cyborg_apes | cyborg_apes_cyberback | 赛博守护者 | Cyberback | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | cyborg_apes | cyborg_apes_monkey_on_your_back | 猴子在你的背上 | Monkey on Your Back | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | cyborg_apes | cyborg_apes_cyberevolution | 电子进化 | Cyberevolution | action | 2 | 补审完成 | Play on a minion. Ongoing: This minion has +3 power. | `registerOngoingPowerModifier(...,3)`。 | `yuanhouFactionAbilities.test.ts:1405` 电子猿：电子进化每张附着行动给宿主 +3 且离开后不再生效 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:53` · 444fdf3d6be48fc9 |
| 卡牌 | cyborg_apes | cyborg_apes_juiced_up | 兴奋剂 | Juiced Up | action | 1 | 补审完成 | Play on a minion. Ongoing: This minion has +2 power for each action on it, including this card. | custom power modifier；同时识别基础/POD defId，禁止 POD 双算。 | `yuanhouFactionAbilities.test.ts:1443` 电子猿：兴奋剂按宿主全部行动数量每张 +2，包含本卡和 POD 别名 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:54` · 63e92b95ce35e0ae |
| 卡牌 | cyborg_apes | cyborg_apes_flying_monkey | 飞行猴子 | Flying Monkey | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | cyborg_apes | cyborg_apes_shielding | 护盾 | Shielding | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | cyborg_apes | cyborg_apes_going_bananas | 为了香蕉 | Going Bananas | action | 1 | 补审完成 | Choose a base. Destroy all other players' actions played on that base and on minions there. | `playNeedsBase` onPlay；对 target base 的 `ongoingActions` 与 `minions[].attachedActions` 发 `ONGOING_DETACHED`。 | `yuanhouFactionAbilities.test.ts:3185` 电子猿：为了香蕉只摧毁其他玩家打到指定基地和仆从上的行动 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:58` · ba1391761c1998fd |
| 卡牌 | cyborg_apes | cyborg_apes_monkey_see_monkey_do | 猴子见，猴子做 | Monkey See, Monkey Do | action | 1 | 补审完成 | Reveal the top 5 cards of your deck. Put any number of revealed actions into your hand. Shuffle the rest into your deck. | onPlay；`cyborg_apes_monkey_see_monkey_do_choose`。 | `yuanhouFactionAbilities.test.ts:3775` 电子猿：猴子见，猴子做将任意数量的行动加入手牌并洗回其余牌 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:60` · 12fa763728d86db9 |
| 卡牌 | cyborg_apes | cyborg_apes_missing_uplink | 丢失中继 | Missing Uplink | action | 1 | 待补审 |  |  |  |  |
| 基地 | cyborg_apes | base_primate_park | 灵长类公园 | Primate Park | base | 1 | 待补审 |  |  |  |  |
| 基地 | cyborg_apes | base_monkey_lab | 猴子实验室 | Monkey Lab | base | 1 | 补审完成 | Each minion here has +1 power for each action played on it. | `base_monkey_lab` power modifier。 | `yuanhouFactionAbilities.test.ts:1482` 电子猿基地：猴子实验室只按本基地每个随从自身行动数量动态加力量 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:65` · 98b64228240af06d |
| 卡牌 | ghosts | ghost_spectre | 幽灵之主 | Spectre | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | ghosts | ghost_haunting | 不散阴魂 | Haunting | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | ghosts | ghost_spirit | 幽灵侍者 | Spirit | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | ghosts | ghost_ghost | 幽灵 | Ghost | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | ghosts | ghost_seance | 招魂 | Séance | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ghosts | ghost_incorporeal | 幽灵化 | Incorporeal | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | ghosts | ghost_ghostly_arrival | 悄然而至 | Ghostly Arrival | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | ghosts | ghost_make_contact | 交朋友 | Make Contact | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ghosts | ghost_shady_deal | 阴暗交易 | Shady Deal | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ghosts | ghost_door_to_the_beyond | 彼岸之门 | Door to the Beyond | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ghosts | ghost_the_dead_rise | 亡者崛起 | The Dead Rise | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ghosts | ghost_across_the_divide | 越过边界 | Across the Divide | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ghosts | ghosts_creampuff_man | 奶油泡芙美人 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | ghosts | base_dread_lookout | 恐怖眺望台 | Dread Lookout | base | 1 | 待补审 |  |  |  |  |
| 基地 | ghosts | base_haunted_house_al9000 | 鬼屋 | Haunted House | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | ghosts_pod | ghost_spectre_pod | 幽灵之主 | Spectre | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | ghosts_pod | ghost_haunting_pod | 不散阴魂 | Haunting | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | ghosts_pod | ghost_spirit_pod | 幽灵侍者 | Spirit | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | ghosts_pod | ghost_ghost_pod | 幽灵 | Ghost | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | ghosts_pod | ghost_seance_pod | 招魂 | Séance | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ghosts_pod | ghost_incorporeal_pod | 幽灵化 | Incorporeal | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | ghosts_pod | ghost_ghostly_arrival_pod | 悄然而至 | Ghostly Arrival | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | ghosts_pod | ghost_make_contact_pod | 交朋友 | Make Contact | action | 1 | 补审完成 | 原文：`Play on a minion. If you have any cards in your hand, destroy this action. Otherwise, take control of this minion. Ongoing: After this action leaves play, give control of this minion to its owner.` [POD 第 6 帧](2026-12-27-faction-audit.md#交朋友-pod-录入合同locked) | ghosts_pod.ts 无唯一手牌门槛，abilities/ghosts.ts ghostMakeContactPod 分支，reduce.ts removeLeavingAttachment 读取 onAttachmentLeavePlay | src/games/smashup/__tests__/abilities/ghosts.test.ts 的 PLAY_ACTION、余牌自毁、回牌库顶、移出游戏 | 修正双语文案和离场归还。两条新增路径修前均残留错误控制权，修后归还拥有者且保留其他附着。仅领域验证。 |
| 卡牌 | ghosts_pod | ghost_shady_deal_pod | 阴暗交易 | Shady Deal | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ghosts_pod | ghost_door_to_the_beyond_pod | 彼岸之门 | Door to the Beyond | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ghosts_pod | ghost_the_dead_rise_pod | 亡者崛起 | The Dead Rise | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ghosts_pod | ghost_across_the_divide_pod | 越过边界 | Across the Divide | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ignobles | ignobles_repaying_debts | 有债必还 | Repaying Debts | action | 2 | 补审完成 | Give control of one of your minions to another player to draw two cards and play an extra minion. | simpleAbility:onPlay: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:355` 卑劣封臣的有债必还交出控制权后抽 2 并获得额外随从额度 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:219` · 0fd119ee85b07a8d |
| 卡牌 | ignobles | ignobles_fate_of_the_favorites | 宠儿的命运 | Fate of the Favorites | action | 1 | 补审完成 | Each player destroys a minion they own. | simpleAbility:onPlay: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:797` 卑劣封臣的宠儿的命运让每位玩家选择自己拥有的随从，单候选也不自动结算 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:220` · 6f67de9588035275 |
| 卡牌 | ignobles | ignobles_red_birthday_party | 红色生日聚会 | Red Birthday Party | action | 1 | 补审完成 | Destroy a minion you own and all minions with less power on the same base. | simpleAbility:onPlay: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:395` 红色生日聚会选择拥有的随从，不自动消灭第一个拥有随从 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:221` · bd65e7f87511f732 |
| 卡牌 | ignobles | ignobles_hostage_exchange | 交换人质 | Hostage Exchange | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ignobles | ignobles_inevitable_betrayal | 必然的背叛 | Inevitable Betrayal | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ignobles | ignobles_activate_the_spy | 启用间谍 | Activate the Spy | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | ignobles | ignobles_out_of_sight | 视线之外 | Out of Sight | action | 1 | 补审完成 | Each player returns a minion they own to their hand. | simpleAbility:onPlay: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:850` 卑劣封臣的视线之外让每位玩家选择自己拥有的随从回手，单候选也要确认 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:225` · db0b2a8f099b825a |
| 卡牌 | ignobles | ignobles_banner_call | 家族召唤 | Banner Call | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ignobles | ignobles_sneaky_squire | 奸诈贵族 | Sneaky Squire | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | ignobles | ignobles_betrothed | 未婚妻 | Betrothed | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | ignobles | ignobles_foot_of_the_king | 国王之脚 | Foot of the King | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | ignobles | ignobles_aunt_of_drakes | 龙之伯母 | Aunt of Drakes | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | ignobles | ignobles_the_hill_that_strolls | 漫游山岭巨人 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | ignobles | base_spikey_chair_room | 刺王座 | Spikey Chair Room | base | 1 | 待补审 |  |  |  |  |
| 基地 | ignobles | base_wintersquashed | 雪覆城 | Wintersquashed | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters | itty_critters_i_select_you | 我选择你！ | I Select You! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters | itty_critters_recall_critter | 召回萌宠 | Recall Critter | action | 1 | 补审完成 | Play a minion of power 2 or less from your discard pile as an extra minion. If you control it at the end of the turn, place it on the bottom of your deck. | 与 `i_select_you` 共用 temporary minion choice/base prompt/return-bottom；差异仅来源区 `deck -> discard` | `abilities/itty-critters.test.ts:526` Critter Coach 可以跳过牌库额外随从，Recall Critter 可从弃牌堆额外打出力量≤2随从 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:51` · 50044bfff7d353be |
| 卡牌 | itty_critters | itty_critters_evolution | 进化论 | Evolution | action | 2 | 补审完成 | Choose one of your minions. Destroy it to either play Rainboroc there, or search your deck for a minion with up to 1 more power and play it there as an extra minion. | `IC_EVOLUTION_DESTROY_THEN_REPLACE` | `abilities/itty-critters.test.ts:254` Evolution 消灭己方随从后，可从牌库打出力量至多高 1 的额外随从到原基地 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:52` · 2145bbe5ebffae3f |
| 卡牌 | itty_critters | itty_critters_gotta_get_em_all | 我要得到一切 | Gotta Get ‘Em All | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters | itty_critters_critter_cube | 生物立方 | Critter Cube | action | 1 | 补审完成 | Choose a minion in play of power 3 or less, owned by any player, and shuffle it into your deck. | 纯计数器加成；无 prompt | `abilities/itty-critters.test.ts:387` Critter Cube 将任意玩家拥有的在场力量≤3随从洗入当前玩家牌库 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:54` · 30894ac33cb21c8a |
| 卡牌 | itty_critters | itty_critters_super_effective | 超级有效！ | Super Effective! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters | itty_critters_ittypedia | 对一个基地打出 | Ittypedia | action | 2 | 补审完成 | Play on a base. Ongoing: After you play a minion here, it gains +1 power until the end of the turn. | 被动同基地随从打出后临时加力 | `abilities/itty-critters.test.ts:767` Ittypedia 在同基地打出自己随从后给予 +1 临时力量 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:56` · f3e7a8b8df4572ca |
| 卡牌 | itty_critters | itty_critters_coach_combat | 战斗训练 | Coach Combat | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters | itty_critters_leafaroo | Leafaroo | Leafaroo | minion | 1 | 补审完成 | You may shuffle a card from your discard pile into your deck. | `IC_DISCARD_SHUFFLE_ONE`；打出入口选择弃牌洗回 | `abilities/itty-critters.test.ts:659` Leafaroo 可将弃牌堆一张牌洗入牌库，Gotta Get Em All 每种随从名各洗一张 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:58` · 8309d57fd8df9f0a |
| 卡牌 | itty_critters | itty_critters_flooffairy | Flooffairy | Flooffairy | minion | 1 | 补审完成 | You may draw a card. | 在 `i_select_you` 历史场景 中出现并走 `跳过` | `abilities/itty-critters.test.ts:88` Flooffairy 可选择抽牌或跳过 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:59` · 6179ec468a69c682 |
| 卡牌 | itty_critters | itty_critters_calicoin | Calicoin | Calicoin | minion | 1 | 补审完成 | You may place +1 power counter on another minion here. | `IC_OPTIONAL_MINION_EFFECT`；有合法目标时可跳过 | `abilities/itty-critters.test.ts:24` Calicoin 是可选效果：有合法目标时也可以跳过且状态不变 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:60` · a7423c5eeb3eb419 |
| 卡牌 | itty_critters | itty_critters_tadpour | Tadpour | Tadpour | minion | 1 | 补审完成 | You may move another minion from here to another base. | `IC_MOVE_OTHER_MINION`；两段移动链触发 | `abilities/itty-critters.test.ts:586` Tadpour 可选移动这里另一个随从到另一个基地 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:61` · f6a21adfc6ae5c54 |
| 卡牌 | itty_critters | itty_critters_krakatoad | Krakatoad | Krakatoad | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters | itty_critters_critter_coach | 导师 | Critter Coach | minion | 3 | 补审完成 | You may search your deck for a minion of power 2 or less and play it here as an extra minion. If you control it at the end of the turn, place it on the bottom of your deck. | 与 `i_select_you` 共用 temporary deck minion family；差异仅固定基地为自身基地 | `abilities/itty-critters.test.ts:526` Critter Coach 可以跳过牌库额外随从，Recall Critter 可从弃牌堆额外打出力量≤2随从 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:63` · e3a27b69ff3c4189 |
| 卡牌 | itty_critters | itty_critters_shellshock | Shellshock | Shellshock | minion | 1 | 补审完成 | You may destroy another minion of power 2 or less here. | 与 `calicoin/krakatoad` 共用 optional minion effect family；差异仅 effect=`destroy` | `abilities/itty-critters.test.ts:623` Shellshock 只消灭这里另一个力量不超过 2 的随从 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:64` · ee4c1f99abd6d50f |
| 卡牌 | itty_critters | itty_critters_critter_champion | 天赋 | Critter Champion | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters | itty_critters_rainboroc | 彩虹鸟 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | itty_critters | base_critter_combat_club | 宠物战斗俱乐部 | Critter Combat Club | base | 1 | 补审完成 | You may play an extra minion of power 2 or less here on your turn. If you control it at the end of the turn, place it on the bottom of your deck. | `IC_TEMP_MINION_FROM_HAND_FIXED_BASE` | `abilities/itty-critters.test.ts:419` Critter Combat Club 主动基地能力可额外打出力量≤2随从到这里，并沿用回底合同 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:66` · 57be8fdc0eee4a79 |
| 基地 | itty_critters | base_itty_city | 小城市 | Itty City | base | 1 | 补审完成 | After the first time you play a minion here each turn, you may shuffle a random minion from your discard pile into your deck. | `IC_BASE_ITTY_CITY_TRIGGER_BUTTON`；首次打出后基地 prompt 触发 | `abilities/itty-critters.test.ts:470` Itty City 首次在这里打出随从后，可选择是否随机洗回弃牌堆随从 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:67` · 7e8cfcff7d883445 |
| 卡牌 | itty_critters_pod | itty_critters_i_select_you_pod | 我选择你！ | I Select You! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters_pod | itty_critters_recall_critter_pod | 召回萌宠 | Recall Critter | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters_pod | itty_critters_evolution_pod | 进化论 | Evolution | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters_pod | itty_critters_gotta_get_em_all_pod | 我要得到一切 | Gotta Get ‘Em All | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters_pod | itty_critters_critter_cube_pod | 生物立方 | Critter Cube | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters_pod | itty_critters_super_effective_pod | 超级有效！ | Super Effective! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters_pod | itty_critters_ittypedia_pod | 对一个基地打出 | Ittypedia | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters_pod | itty_critters_coach_combat_pod | 战斗训练 | Coach Combat | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters_pod | itty_critters_leafaroo_pod | Leafaroo | Leafaroo | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters_pod | itty_critters_flooffairy_pod | Flooffairy | Flooffairy | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters_pod | itty_critters_calicoin_pod | Calicoin | Calicoin | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters_pod | itty_critters_tadpour_pod | Tadpour | Tadpour | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters_pod | itty_critters_krakatoad_pod | Krakatoad | Krakatoad | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters_pod | itty_critters_critter_coach_pod | 导师 | Critter Coach | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters_pod | itty_critters_shellshock_pod | Shellshock | Shellshock | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | itty_critters_pod | itty_critters_critter_champion_pod | 天赋 | Critter Champion | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | kaiju | kaiju_there_goes_tokyo | 东京毁灭 | There Goes Tokyo | action | 1 | 补审完成 | If Gorgodzolla is in play, destroy its base. Move Gorgodzolla to another base and replace the destroyed base normally. | `KJ_TITAN_MOVE_AND_BASE_REPLACE` | `abilities/kaiju.test.ts:606` There Goes Tokyo 移动 Gorgodzolla、清掉原基地并正常替换新基地 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:73` · 9ec8d2620d312a1b |
| 卡牌 | kaiju | kaiju_kaiju_conflict | 额外打出两个法术 | Kaiju Conflict | action | 2 | 补审完成 | Play two extra actions. | 纯额外行动链的授予动作本体；无独立选择 prompt | `abilities/kaiju.test.ts:49` Kaiju Conflict 给予两个额外行动额度 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:74` · b1786e77bd59889e |
| 卡牌 | kaiju | kaiju_kaiju_alliance | 怪兽联盟 | Kaiju Alliance | action | 2 | 补审完成 | Reduce the breakpoint of all bases by 4 until the end of the turn. | 纯 breakpoint 修饰 | `abilities/kaiju.test.ts:69` Kaiju Alliance 会让所有当前基地临界点本回合 -4 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:75` · 4652b9d3b503cf4e |
| 卡牌 | kaiju | kaiju_pick_up_a_bus | 拾起一辆巴士 | Pick Up a Bus | action | 2 | 补审完成 | Choose an action in your discard pile that can be played on a base and place it into your hand. | `KJ_RECOVER_BASE_ACTION`；手牌行动多目标回收 | `abilities/kaiju.test.ts:521` Pick Up a Bus 会从弃牌堆回收可打在基地上的行动牌 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:76` · 08100af9d403561c |
| 卡牌 | kaiju | kaiju_they_say_hes_got_to_go | 他们说它该走了 | They Say He’s Got to Go | action | 1 | 补审完成 | Move a titan to another base. | `KJ_MOVE_ANY_TITAN`；先选泰坦再选基地 | `abilities/kaiju.test.ts:559` They Say He’s Got to Go 会移动一个泰坦到另一个基地 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:77` · 3062c611d80c38b9 |
| 卡牌 | kaiju | kaiju_oh_no | 哦，不！ | Oh, No! | action | 1 | 补审完成 | Play on a base. Play or move Gorgodzolla to here. Ongoing: You gain +2 power here. | 与 `tiny_priestesses` 共用 `buildMoveOrPlayGorgodzollaEvents`；差异仅来源区 | `abilities/kaiju.test.ts:309` Oh, No! 可把牌库旁的 Gorgodzolla 打到目标基地 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:78` · 5d43f84f0e8cc09f |
| 卡牌 | kaiju | kaiju_radioactive_breath | 放射性吐息 | Radioactive Breath | action | 3 | 补审完成 | Play on a base. Destroy any number of minions here of power 2 or less. Ongoing: You gain +3 power here. | `KJ_OPTIONAL_MULTI_DESTROY`；多选消灭 + 持续 `+3` 总力量 | `abilities/kaiju.test.ts:202` Radioactive Breath 可选消灭任意数量不由你控制的力量 2 或以下随从，并持续给你在这里 +3 总力量 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:79` · 289a01b0b9cebaf1 |
| 卡牌 | kaiju | kaiju_the_folly_of_men | 人类的愚蠢 | The Folly of Men | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kaiju | kaiju_tail_smash | 尾击 | Tail Smash | action | 1 | 补审完成 | Play on a base. Destroy a minion you don’t control here of power 3 or less. Ongoing: You gain +4 power here. | `KJ_REQUIRED_SINGLE_DESTROY`；单目标消灭 | `abilities/kaiju.test.ts:239` Tail Smash 强制消灭这里一个不由你控制的力量 3 或以下随从 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:81` · b7eb392b8a7ed58c |
| 卡牌 | kaiju | kaiju_stomp | 践踏 | Stomp | action | 2 | 补审完成 | Play on a base. Reduce its breakpoint by 3 until the end of the turn. Ongoing: You gain +2 power here. | 在 `base_tokyo` 历史场景 中从手牌打到基地 | `abilities/kaiju.test.ts:90` Stomp 降低目标基地临界点，持续给拥有者在该基地 +2 总力量 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:82` · dced4dbc4239852d |
| 卡牌 | kaiju | kaiju_wade_through_the_buildings | 蹚过建筑 | Wade Through the Buildings | action | 1 | 补审完成 | Play on a base. Destroy all other players’ actions on this base. Ongoing: You gain +4 power here. | 纯 detach opposing actions | `abilities/kaiju.test.ts:274` Wade Through the Buildings 会摧毁这里所有其他玩家行动牌 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:83` · 67153bad6156cf21 |
| 卡牌 | kaiju | kaiju_johnny | 约翰 | Johnny | minion | 1 | 补审完成 | You may return one of your actions on a base to your hand and play it here as an extra action. | `KJ_RETURN_ONGOING_AND_IMMEDIATE_REPLAY` | `abilities/kaiju.test.ts:417` Johnny 可选将己方基地行动回手，并立刻只把该行动额外打到 Johnny 所在基地 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:84` · 0dff533e804397dc |
| 卡牌 | kaiju | kaiju_tiny_priestesses | Tiny Priestesses | Tiny Priestesses | minion | 1 | 补审完成 | Play or move Gorgodzolla to here. | 与 `oh_no` 同 Gorgodzolla play/move chain，差异仅来源从随从改行动 | `abilities/kaiju.test.ts:333` Tiny Priestesses 可把已在场的 Gorgodzolla 移到自身基地 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:85` · 6cc9967952eb36f9 |
| 卡牌 | kaiju | kaiju_kaijookey | Kaijookey | Kaijookey | minion | 1 | 补审完成 | Ongoing: This minion has +1 power for each of your actions played on this base. | 纯持续力量修正 | `abilities/kaiju.test.ts:113` Kaijookey 按本基地己方行动牌数量获得持续力量 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:86` · 68e4efe7b9c58539 |
| 卡牌 | kaiju | kaiju_gorgodzolla | 哥佐拉 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | kaiju | base_tokyo | 东京 | Tokyo | base | 1 | 补审完成 | After you play an action on this base, you gain +3 power here until the end of the turn. | `KJ_ACTION_TO_BASE_TEMP_BASE_POWER` | `abilities/kaiju.test.ts:134` Tokyo 在行动牌打到这里后给该玩家本基地 +3 总力量直到下回合开始 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:87` · e25fa02c26ccc3f8 |
| 基地 | kaiju | base_kaiju_island | 怪兽岛 | Kaiju Island | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | kaiju_pod | kaiju_stomp_pod | 践踏 | Stomp | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | kaiju_pod | kaiju_radioactive_breath_pod | 放射性吐息 | Radioactive Breath | action | 3 | 待补审 |  |  |  |  |
| 卡牌 | kaiju_pod | kaiju_tail_smash_pod | 尾击 | Tail Smash | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kaiju_pod | kaiju_wade_through_the_buildings_pod | 蹚过建筑 | Wade Through the Buildings | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kaiju_pod | kaiju_oh_no_pod | 哦，不！ | Oh, No! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kaiju_pod | kaiju_pick_up_a_bus_pod | 拾起一辆巴士 | Pick Up a Bus | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | kaiju_pod | kaiju_the_folly_of_men_pod | 人类的愚蠢 | The Folly of Men | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kaiju_pod | kaiju_kaiju_conflict_pod | 额外打出两个法术 | Kaiju Conflict | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | kaiju_pod | kaiju_there_goes_tokyo_pod | 东京毁灭 | There Goes Tokyo | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kaiju_pod | kaiju_they_say_hes_got_to_go_pod | 他们说它该走了 | They Say He’s Got to Go | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | kaiju_pod | kaiju_kaiju_alliance_pod | 怪兽联盟 | Kaiju Alliance | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | kaiju_pod | kaiju_johnny_pod | 约翰 | Johnny | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | kaiju_pod | kaiju_tiny_priestesses_pod | Tiny Priestesses | Tiny Priestesses | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | kaiju_pod | kaiju_kaijookey_pod | Kaijookey | Kaijookey | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | magical_girls | magical_girls_coronet_attack | 冠冕攻击 | Coronet Attack | action | 1 | 补审完成 | Destroy a minion you don’t control with power less than or equal to the number of your minions at the same base. | `MG_DESTROY_MINION_TARGET`；手牌行动多候选消灭 | `abilities/magical-girls.test.ts:33` Coronet Attack 消灭力量不高于本基地己方随从数量的敌方随从 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:94` · 13f0de5a1dd86a5d |
| 卡牌 | magical_girls | magical_girls_lunar_healing_love_spell | 爱的咒语 | Lunar Healing Love Spell | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | magical_girls | magical_girls_magical_staff | 魔法棒 | Magical Staff | action | 1 | 补审完成 | Play on your minion. Ongoing: This minion gains +1 power. When this minion goes to the discard pile, place it on top of your deck instead. | 持续 +1 与 detach->deckTop interceptor | `abilities/magical-girls.test.ts:59` Magical Staff 给附着随从 +1，随附着随从离场时改放牌库顶 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:96` · f4a63674847f46df |
| 卡牌 | magical_girls | magical_girls_kiss_the_sky_spell | 快要接地的一个仆从加入手牌 | Kiss the Sky Spell | action | 1 | 补审完成 | Place a minion from your discard pile into your hand. You may play an extra action this turn. | `MG_RECOVER_AND_EXTRA_ACTION`；手牌行动回手并接额外行动链 | `abilities/magical-girls.test.ts:133` Kiss the Sky Spell 只有一个弃牌堆随从也必须选择后才回收并给额外行动 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:97` · 4a462b0861ff3e5e |
| 卡牌 | magical_girls | magical_girls_purge_the_demon | 净化恶魔 | Purge the Demon | action | 1 | 补审完成 | Choose a card. Destroy an action on it, OR remove all counters on it. | `MG_DETACH_OR_REMOVE_COUNTERS`； generic choice 消耗 | `abilities/magical-girls.test.ts:290` Purge the Demon 可摧毁行动牌或移除全部力量指示物 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:98` · 1900adc64a84f4cc |
| 卡牌 | magical_girls | magical_girls_celestial_teleport | 传送 | Celestial Teleport | action | 2 | 补审完成 | Move one of your minions to another base. | `MG_MOVE_OWN_MINION` | `abilities/magical-girls.test.ts:317` Celestial Teleport、Coordination、Power Maid 提供移动和额外打出入口 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:99` · 0b6eff92a908ed9c |
| 卡牌 | magical_girls | magical_girls_coordination | 和谐 | Coordination | action | 2 | 补审完成 | Play either an extra minion or Walking Castle. | `MG_EXTRA_MINION_OR_PLAY_WALKING_CASTLE`；选 Walking Castle 分支 | `abilities/magical-girls.test.ts:317` Celestial Teleport、Coordination、Power Maid 提供移动和额外打出入口 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:100` · 0d94649e6e38a0e3 |
| 卡牌 | magical_girls | magical_girls_silver_shard | 银色碎片 | Silver Shard | action | 1 | 补审完成 | All players shuffle all minions in their discard piles into their decks. | 纯洗回各玩家弃牌堆随从 | `abilities/magical-girls.test.ts:159` Silver Shard 将所有玩家弃牌堆随从洗回牌库并保留非随从弃牌 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:101` · 9e0c67867191261d |
| 卡牌 | magical_girls | magical_girls_lunar_captain | 月球骑长 | Lunar Captain | minion | 1 | 补审完成 | Talent: Choose a minion in your discard pile with power less than or equal to the number of your minions here, and place it into your hand. | 纯数量缩放 talent | `abilities/magical-girls.test.ts:236` Lunar Captain、Technomagical Lass、Bewitching Gal、Sakura Warrior 的数量缩放天赋生效 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:102` · 11cd3ed49fef831a |
| 卡牌 | magical_girls | magical_girls_technomagical_lass | Technomagical Lass | Technomagical Lass | minion | 1 | 补审完成 | Talent: Destroy a minion you don’t control here with power less than or equal to the number of your minions here. | 纯数量缩放 talent | `abilities/magical-girls.test.ts:236` Lunar Captain、Technomagical Lass、Bewitching Gal、Sakura Warrior 的数量缩放天赋生效 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:103` · c60c55a010eda849 |
| 卡牌 | magical_girls | magical_girls_bewitching_gal | 迷人的妹子 | Bewitching Gal | minion | 1 | 补审完成 | Talent: Reduce the breakpoint of this base by the number of your minions here until the end of the turn. | 纯数量缩放 talent | `abilities/magical-girls.test.ts:236` Lunar Captain、Technomagical Lass、Bewitching Gal、Sakura Warrior 的数量缩放天赋生效 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:104` · ed962487fe560617 |
| 卡牌 | magical_girls | magical_girls_sakura_warrior | 樱花战士 | Sakura Warrior | minion | 1 | 补审完成 | Talent: Reduce a minion’s power here by the number of your minions here until the start of your next turn. | L2 已覆盖 target 消费；无额外 prompt family | `abilities/magical-girls.test.ts:236` Lunar Captain、Technomagical Lass、Bewitching Gal、Sakura Warrior 的数量缩放天赋生效 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:105` · 83acdf1adef3500f |
| 卡牌 | magical_girls | magical_girls_rainbow_girl | Rainbow Girl | Rainbow Girl | minion | 2 | 补审完成 | Your other minions here gain +1 power until the end of the turn. | 纯临时力量修正 | `abilities/magical-girls.test.ts:112` Rainbow Girl 与 Akihabara High 给同基地其他己方随从临时 +1 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:106` · 4a2d238238415c67 |
| 卡牌 | magical_girls | magical_girls_fancy_suit_lad | 花礼服靓妞 | Fancy Suit Lad | minion | 1 | 补审完成 | Ongoing: Your other minions here are not affected by other players’ cards. | protection only | `abilities/magical-girls.test.ts:87` Fancy Suit Lad 保护本基地其他己方随从不受其他玩家影响，但不保护自身 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:110` · 169c5d06359efbbd |
| 卡牌 | magical_girls | magical_girls_white_magicat | 白魔法 | White Magicat | minion | 1 | 补审完成 | Search your deck and/or discard pile for Power Maid and place it into your hand. | `MG_SEARCH_NAMED_MINION`；打出入口在牌库/弃牌堆同名目标间选择 | `abilities/magical-girls.test.ts:190` White Magicat / Black Magicat 从牌库或弃牌堆找对应随从加入手牌 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:107` · 28b6848816314cca |
| 卡牌 | magical_girls | magical_girls_power_maid | 女仆 | Power Maid | minion | 1 | 补审完成 | Talent: Choose a minion with power less than or equal to the number of your minions here, and move it to or from here. | `MG_TALENT_MOVE_OTHER_MINION`；天赋入口移动低力量随从 | `abilities/magical-girls.test.ts:317` Celestial Teleport、Coordination、Power Maid 提供移动和额外打出入口 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:108` · 1c765343e385efff |
| 卡牌 | magical_girls | magical_girls_black_magicat | 黑魔法 | Black Magicat | minion | 1 | 补审完成 | Search your deck and/or discard pile for Lunar Captain and place it into your hand. | 与 `white_magicat` 同 named minion search family；差异仅目标 defId / zone 组合 | `abilities/magical-girls.test.ts:190` White Magicat / Black Magicat 从牌库或弃牌堆找对应随从加入手牌 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:109` · 4b344727f9e4409a |
| 卡牌 | magical_girls | magical_girls_walking_castle | 移动城堡 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | magical_girls | base_akihabara_high | 秋叶原 | Akihabara High | base | 1 | 补审完成 | After you play a minion here, your other minions here gain +1 power until the end of the turn. | 同基地其他己方随从临时 +1 | `abilities/magical-girls.test.ts:112` Rainbow Girl 与 Akihabara High 给同基地其他己方随从临时 +1 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:111` · 4ef1adb11e5ef669 |
| 基地 | magical_girls | base_q_point | Q Point | Q Point | base | 1 | 补审完成 | Before this base scores, each player destroys all of their minions and actions on this base but one card total. | `MG_BASE_Q_POINT_KEEP_ONE_PER_PLAYER` | `abilities/magical-girls.test.ts:451` Q Point 计分前让每位玩家保留一张牌并摧毁其余牌 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:112` · 11ddb47a6da66183 |
| 卡牌 | magical_girls_pod | magical_girls_silver_shard_pod | 银色碎片 | Silver Shard | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | magical_girls_pod | magical_girls_coronet_attack_pod | 冠冕攻击 | Coronet Attack | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | magical_girls_pod | magical_girls_magical_staff_pod | 魔法棒 | Magical Staff | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | magical_girls_pod | magical_girls_purge_the_demon_pod | 净化恶魔 | Purge the Demon | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | magical_girls_pod | magical_girls_coordination_pod | 和谐 | Coordination | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | magical_girls_pod | magical_girls_lunar_healing_love_spell_pod | 爱的咒语 | Lunar Healing Love Spell | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | magical_girls_pod | magical_girls_kiss_the_sky_spell_pod | 亲吻天空咒语 | Kiss the Sky Spell | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | magical_girls_pod | magical_girls_celestial_teleport_pod | 天界传送 | Celestial Teleport | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | magical_girls_pod | magical_girls_black_magicat_pod | 黑魔法猫 | Black Magicat | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | magical_girls_pod | magical_girls_white_magicat_pod | 白魔法猫 | White Magicat | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | magical_girls_pod | magical_girls_rainbow_girl_pod | 彩虹女孩 | Rainbow Girl | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | magical_girls_pod | magical_girls_fancy_suit_lad_pod | 华服少年 | Fancy Suit Lad | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | magical_girls_pod | magical_girls_power_maid_pod | 力量女仆 | Power Maid | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | magical_girls_pod | magical_girls_bewitching_gal_pod | 魅惑少女 | Bewitching Gal | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | magical_girls_pod | magical_girls_technomagical_lass_pod | 科技魔法少女 | Technomagical Lass | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | magical_girls_pod | magical_girls_sakura_warrior_pod | 樱花战士 | Sakura Warrior | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | magical_girls_pod | magical_girls_lunar_captain_pod | 月之队长 | Lunar Captain | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | mega_troopers | mega_troopers_lightning_rescue | 闪电救援 | Lightning Rescue! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mega_troopers | mega_troopers_blitzing_sword_attack | 一瞬千击 | Blitzing Sword Attack | action | 1 | 补审完成 | Special: Before a base scores where you have a titan, if you are not winning there, destroy a minion there of power 4 or less. | `MT_SPECIAL_DESTROY_IF_NOT_FIRST`； reaction 入口消灭低力量随从 | `abilities/mega-troopers.test.ts:558` Blitzing Sword Attack 在有 Megabot 且自己不是第一名时消灭这里力量 4 或以下随从 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:125` · 1f7278baed3ab45a |
| 卡牌 | mega_troopers | mega_troopers_power_pose | 胜利姿态 | Power Pose | action | 1 | 补审完成 | Special: After a base scores where you were the winner, draw two cards. | 纯 special draw | `abilities/mega-troopers.test.ts:589` Power Pose 在自己是第一名的基地计分后抽两张牌 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:126` · 3d5fe06bd2a1045d |
| 卡牌 | mega_troopers | mega_troopers_form_megabot | 打出或移动Megabot到至少有两个仆从的基地 | Form Megabot! | action | 2 | 补审完成 | Play or move Megabot to a base where you have at least two minions. | `MT_PLAY_OR_MOVE_MEGABOT_TO_ELIGIBLE_BASE` | `abilities/mega-troopers.test.ts:57` Form Megabot! 按牌文本可把牌库旁 Megabot 打到有至少两个己方随从的基地 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:118` · d9a1125d1cefa136 |
| 卡牌 | mega_troopers | mega_troopers_lightning_crystal | 光电晶体 | Lightning Crystal | action | 1 | 补审完成 | Destroy an action on a base or on a minion. | `MT_DESTROY_ACTION_ATTACHMENT`；手牌行动多行动目标选择 | `abilities/mega-troopers.test.ts:187` Lightning Crystal 摧毁基地或随从上的行动牌 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:119` · 4883205d3d74102a |
| 卡牌 | mega_troopers | mega_troopers_its_blitzin_time | 闪电侠 | It’s Blitzin’ Time! | action | 2 | 补审完成 | One of your minions gains +3 power until the end of the turn. | `MT_TARGET_OWN_MINION_TEMP_POWER` | `abilities/mega-troopers.test.ts:259` It’s Blitzin’ Time! 让己方随从直到回合结束 +3 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:120` · 05dd7e44cff134ff |
| 卡牌 | mega_troopers | mega_troopers_mega_attack | 暴力攻击 | Mega Attack | action | 1 | 补审完成 | Destroy a minion with power less than the total power of your minions at its base. | `MT_DESTROY_BY_OWN_POWER_SUM` | `abilities/mega-troopers.test.ts:279` Mega Attack 消灭力量低于本基地己方随从总力量的随从 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:121` · 3125015b018c611e |
| 卡牌 | mega_troopers | mega_troopers_plan_for_more | 更多的计划 | Plan For More! | action | 1 | 补审完成 | Reveal the top three cards of your deck. Draw any minions revealed; you may play one of them as an extra minion. Return the rest in any order. | `MT_REVEAL_TOP3_TAKE_PLAY_REORDER` | `abilities/mega-troopers.test.ts:328` Plan For More! 展示牌库顶三张，拿走随从并可把其中一张作为额外随从打出 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:122` · 4940a83bed418f04 |
| 卡牌 | mega_troopers | mega_troopers_black_trooper | 黑骑士 | Black Trooper | minion | 1 | 补审完成 | Ongoing: After a special ability is used, this minion gains +1 power until the end of the turn. | 由 `beta_6` 历史场景 已证明 `SPECIAL_LIMIT_USED -> +1` interceptor | `abilities/mega-troopers.test.ts:407` Beta 6 / Blue Trooper 计分前 special 给自身临时力量，并触发 Black Trooper +1 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:132` · 05beb31505c26dd2 |
| 卡牌 | mega_troopers | mega_troopers_beta_6 | 贝塔6号 | Beta 6 | minion | 4 | 补审完成 | Special: Before this base scores, this minion gains +1 power until the end of the turn. | `MT_BEFORE_SCORING_SELF_POWER_SPECIAL`；含 reaction session 与 `specialLimitUsed` | `abilities/mega-troopers.test.ts:407` Beta 6 / Blue Trooper 计分前 special 给自身临时力量，并触发 Black Trooper +1 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:127` · d30766d6070e7c30 |
| 卡牌 | mega_troopers | mega_troopers_blue_trooper | 蓝骑士 | Blue Trooper | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | mega_troopers | mega_troopers_green_trooper | 绿骑士 | Green Trooper | minion | 1 | 补审完成 | Special: Before a base scores, you may play this minion there as an extra minion. | 纯 special 额外随从额度 | `abilities/mega-troopers.test.ts:435` Green Trooper 计分前 special 给本基地立即额外随从额度 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:129` · 3b8ae04c89f89027 |
| 卡牌 | mega_troopers | mega_troopers_yellow_trooper | 黄骑士 | Yellow Trooper | minion | 1 | 补审完成 | Special: Before this base scores, you may move another one of your minions to here. | `MT_SPECIAL_MOVE_OTHER_OWN_MINION`； reaction 入口移动己方随从 | `abilities/mega-troopers.test.ts:461` Yellow Trooper 计分前 special 把另一个己方随从移到这里 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:130` · 3db16b96920415e3 |
| 卡牌 | mega_troopers | mega_troopers_pink_trooper | 粉骑士 | Pink Trooper | minion | 1 | 补审完成 | Special: After this base scores, return one of your minions here of power 3 or less to your hand instead of the discard pile. | `MT_SPECIAL_RETURN_SMALL_OWN_MINION`；先让过前置 beforeScoring，再在 afterScoring 回手 | `abilities/mega-troopers.test.ts:492` Pink Trooper 计分后 special 可让力量 3 或以下的己方随从回手，而不是进弃牌堆 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:131` · eb0fb5a9e65d08e3 |
| 卡牌 | mega_troopers | mega_troopers_red_trooper | 红骑士 | Red Trooper | minion | 1 | 补审完成 | Talent: Play or move Megabot to here. | 与 `form_megabot` 共用 `buildMegabotToBaseEvents`；差异仅门槛 `2 -> 1` | `abilities/mega-troopers.test.ts:85` Red Trooper 天赋可移动已在场 Megabot 到自身基地 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:123` · 546617f251921bac |
| 卡牌 | mega_troopers | mega_troopers_megabot | 超级佐德 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | mega_troopers | base_moon_dumpster | 月亮垃圾站 | Moon Dumpster | base | 1 | 补审完成 | After this base is played, each player reveals the top card of their deck. If it is a minion, they may play it here as an extra minion. | `onBaseRevealed` 自动 reveal/play | `abilities/mega-troopers.test.ts:1463` Moon Dumpster 入场时展示每名玩家牌库顶，若是随从则额外打到这里 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:133` · a898576c5dd607e0 |
| 基地 | mega_troopers | base_juice_bar | 果汁吧 | Juice Bar | base | 1 | 补审完成 | Before this base scores, each player with a minion here gains +2 power here for each special ability they use before scoring. | `MT_BASE_JUICE_BAR_BEFORE_SCORING_CHOOSE_MINION`；计分前基地 prompt 按已用 special 次数加力 | `abilities/mega-troopers.test.ts:1486` Juice Bar 按本基地已使用 special 次数给一个随从 +2 倍数力量 | 历史复用 `baokemeng-big-in-japan-deep-audit-2026-05-26.md:134` · af28e5260b79eeb2 |
| 卡牌 | mega_troopers_pod | mega_troopers_blitzing_sword_attack_pod | 闪电剑攻击 | Blitzing Sword Attack | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mega_troopers_pod | mega_troopers_form_megabot_pod | 合体超级佐德 | Form Megabot! | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | mega_troopers_pod | mega_troopers_its_blitzin_time_pod | 闪电时刻 | It's Blitzin' Time! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mega_troopers_pod | mega_troopers_lightning_rescue_pod | 闪电救援 | Lightning Rescue! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mega_troopers_pod | mega_troopers_power_pose_pod | 胜利姿态 | Power Pose | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mega_troopers_pod | mega_troopers_lightning_crystal_pod | 闪电水晶 | Lightning Crystal | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mega_troopers_pod | mega_troopers_omega_protocol_pod | 欧米伽协议 | Omega Protocol | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mega_troopers_pod | mega_troopers_plan_for_more_pod | 谋划更多 | Plan for More! | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | mega_troopers_pod | mega_troopers_beta_6_pod | 贝塔6号 | Beta 6 | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | mega_troopers_pod | mega_troopers_green_trooper_pod | 绿骑士 | Green Trooper | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | mega_troopers_pod | mega_troopers_pink_trooper_pod | 粉骑士 | Pink Trooper | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | mega_troopers_pod | mega_troopers_black_trooper_pod | 黑骑士 | Black Trooper | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | mega_troopers_pod | mega_troopers_blue_trooper_pod | 蓝骑士 | Blue Trooper | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | mega_troopers_pod | mega_troopers_yellow_trooper_pod | 黄骑士 | Yellow Trooper | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | mega_troopers_pod | mega_troopers_red_trooper_pod | 红骑士 | Red Trooper | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | ninjas | ninja_master | 忍者大师 | Ninja Master | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | ninjas | ninja_tiger_assassin | 猛虎刺客 | Tiger Assassin | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | ninjas | ninja_shinobi | 影舞者 | Shinobi | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | ninjas | ninja_acolyte | 忍者侍从 | Ninja Acolyte | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | ninjas | ninja_way_of_deception | 诈术 | Way of Deception | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ninjas | ninja_smoke_bomb | 烟幕弹 | Smoke Bomb | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ninjas | ninja_assassination | 暗杀 | Assassination | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ninjas | ninja_hidden_ninja | 便衣忍者 | Hidden Ninja | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ninjas | ninja_seeing_stars | 手里剑 | Seeing Stars | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | ninjas | ninja_disguise | 伪装 | Disguise | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ninjas | ninja_infiltrate | 渗透 | Infiltrate | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | ninjas | ninja_poison | 下毒 | Poison | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ninjas | ninjas_invisible_ninja | Invisible Ninja |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | ninjas | base_temple_of_goju | 刚柔流寺庙 | Temple of Goju | base | 1 | 待补审 |  |  |  |  |
| 基地 | ninjas | base_ninja_dojo | 忍者道场 | Ninja Dojo | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | polynesian_voyagers | polynesian_voyagers_growth_of_the_tribes | 部落的成长 | Growth of the Tribes | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | polynesian_voyagers | polynesian_voyagers_knowledge_of_the_tribes | 部落的知识 | Knowledge of the Tribes | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | polynesian_voyagers | polynesian_voyagers_moai | 莫艾 | Mo'ai | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | polynesian_voyagers | polynesian_voyagers_tiki | 蒂基 | Tiki | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | polynesian_voyagers | polynesian_voyagers_wayfinder | 寻路者 | Wayfinder | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | polynesian_voyagers | polynesian_voyagers_maui | 毛伊人 | Maui | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | polynesian_voyagers | polynesian_voyagers_ocean_tattoo | 海洋纹身 | Ocean Tattoo | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | polynesian_voyagers | polynesian_voyagers_tattoo_artist | 纹身艺术家 | Tattoo Artist | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | polynesian_voyagers | polynesian_voyagers_unity_of_the_tribes | 部落的统一 | Unity of the Tribes | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | polynesian_voyagers | polynesian_voyagers_volcanic_uprising | 火山爆发 | Volcanic Uprising | action | 1 | 补审中 | Play the top card of the base deck. Then you may move one of your minions there. Or destroy a base with no players' minions and replace it with two bases. | abilities/polynesian_voyagers.ts 的 volcanicUprising、volcanicBaseEvents 与可选移动，domain/abilityRuntime.ts 的提示恢复 | abilities/polynesian-voyagers.test.ts | 基地顶牌入场后可移动或放弃。替代模式仅列出没有玩家随从的基地，原有附着归属、替换两张与牌库补足见续审。新增选项待网页复验。 |
| 卡牌 | polynesian_voyagers | polynesian_voyagers_shark_tattoo | 鲨鱼纹身 | Shark Tattoo | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | polynesian_voyagers | polynesian_voyagers_sun_tattoo | 太阳纹身 | Sun Tattoo | action | 2 | 待补审 |  |  |  |  |
| 基地 | polynesian_voyagers | base_island_chain | 岛链 | Island Chain | base | 1 | 待补审 |  |  |  |  |
| 基地 | polynesian_voyagers | base_island_peak | 岛峰 | Island Peak | base | 1 | 待补审 |  |  |  |  |
| 基地 | polynesian_voyagers | base_tropical_paradise | 热带天堂 | Tropical Paradise | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | penguins | penguins_surfing_penguin | 冲浪企鹅 | Surfing Penguin | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | penguins | penguins_dancing_penguin | 跳舞企鹅 | Dancing Penguin | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | penguins | penguins_snazzy_penguin | 时髦企鹅 | Snazzy Penguin | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | penguins | penguins_command_penguin | 企鹅司令 | Command Penguin | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | penguins | penguins_disguise_penguin | 乔装企鹅 | Disguise Penguin | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | penguins | penguins_secret_mission | 秘密任务 | Secret Mission | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | penguins | penguins_the_hatching | 破壳而出 | The Hatching | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | penguins | penguins_regurgitating_penguin | 反刍企鹅 | Regurgitating Penguin | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | penguins | penguins_baby_penguin | 企鹅宝宝 | Baby Penguin | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | penguins | penguins_a_wish_for_wings_that_work | 渴望飞翔的工作 | A Wish for Wings That Work | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | penguins | penguins_leaping_aboard | 跳上船 | Leaping Aboard | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | penguins | penguins_i_cant_tell_them_apart | 我不能区分他们 | I Can't Tell Them Apart | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | penguins | penguins_pebble_gift | 水晶礼品 | Pebble Gift | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | penguins | penguins_under_the_ice | 在冰下 | Under the Ice | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | penguins | penguins_ice_slide | 冰滑道 | Ice Slide | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | penguins | penguins_emperor_penguin | 企鹅帝皇 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | penguins | base_ice_floe | 浮冰 | Ice Floe | base | 1 | 待补审 |  |  |  |  |
| 基地 | penguins | base_the_colony | 企鹅殖民地 | The Colony | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | luchadors_pod | luchadors_quick_set_up_pod | 快速铺垫 | Quick Set-Up | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | luchadors_pod | luchadors_smart_set_up_pod | 聪明铺垫 | Smart Set-Up | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | luchadors_pod | luchadors_powerful_set_up_pod | 强力铺垫 | Powerful Set-Up | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | luchadors_pod | luchadors_pin_pod | 压制 | Pin | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | luchadors_pod | luchadors_out_for_the_count_pod | 点名出局 | Out for the Count | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | luchadors_pod | luchadors_senor_muchoslam_vs_the_monsters_pod | 圣徒大战怪物 | Sagrado vs the Monsters | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | luchadors_pod | luchadors_reversal_pod | 逆转 | Reversal | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | luchadors_pod | luchadors_tag_team_pod | 团队标记 | Tag-Team | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | luchadors_pod | luchadors_cheap_pop_pod | 廉价欢呼 | Cheap Pop | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | luchadors_pod | luchadors_yellow_demon_pod | 黄色恶魔 | Yellow Demon | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | luchadors_pod | luchadors_flor_loca_pod | 火炬女郎 | La Torcha | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | luchadors_pod | luchadors_capa_roja_pod | 红披风 | Capa Roja | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | luchadors_pod | luchadors_senor_muchoslam_pod | 圣徒 | El Sagrado | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | rock_stars | rock_stars_turn_up_to_11 | 音量开到 11 | Turn Up to 11 | action | 1 | 补审完成 | Play on a base. Ongoing: If this base’s starting breakpoint is less than 21, it is increased to 21. | `getEffectiveBreakpoint` ongoing modifier consumer；`SC-static-atlas-locale` + ongoing breakpoint query | `abilities/what-were-we-thinking.test.ts:85` 音量开到 11 把低爆破点基地提高到 21，但不降低高爆破点基地 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:83` · e0331f7773101027 |
| 卡牌 | rock_stars | rock_stars_reunion_tour | 重聚巡演 | Reunion Tour | action | 1 | 补审完成 | Shuffle any number of your minions from your discard pile into your deck. | `registerAbilityProgram(... onPlay)`；`SC-ability-registry` + discard selection prompt | `abilities/what-were-we-thinking.test.ts:249` 重聚巡演把选中的弃牌堆随从洗回牌库，允许选择 0 张不改动 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:84` · 3bd11396f6cfa2ec |
| 卡牌 | rock_stars | rock_stars_total_sellout | 彻底售罄 | Total Sellout | action | 2 | 补审完成 | Special: Play after a base scores where you have a minion. Draw two cards. Draw another card if the breakpoint was 21 or higher. | `registerAbility(... special)`；`SC-ability-registry` + afterScoring draw finalState | `abilities/what-were-we-thinking.test.ts:452` 彻底售罄按计分基地爆破点抽 2 或抽 3 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:85` · 2bc0dcaceaf5b4c5 |
| 卡牌 | rock_stars | rock_stars_rock_of_luuv | 爱之摇滚 | Rock of Luuv | action | 1 | 补审完成 | Search your deck for up to three minions with power 2 or less and the same name. Reveal them, place them into your hand and shuffle your deck. | `registerAbilityProgram(... onPlay)`；`SC-real-entry-e2e` representative object, deck search prompt | `abilities/what-were-we-thinking.test.ts:292` 爱之摇滚从牌库把最多 3 张同名低力量随从加入手牌并洗牌 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:86` · 806ff63d53c3234e |
| 卡牌 | rock_stars | rock_stars_guest_star | 嘉宾明星 | Guest Star | action | 2 | 补审完成 | Search your deck and/or discard pile for a Groupie and reveal it. Place it in your hand or play it as an extra minion. Shuffle your deck if you searched it. | `registerAbilityProgram(... onPlay)`；groupie-search program; extra play limit asserted | `abilities/what-were-we-thinking.test.ts:176` 嘉宾明星检索追星族入手，并额外授予追星族打出额度 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:87` · 593b30afd2d6dfe7 |
| 卡牌 | rock_stars | rock_stars_tour_bus | 巡演巴士 | Tour Bus | action | 1 | 补审完成 | Choose a base. Move up to three of your minions from bases with lower breakpoint to there. | `registerAbilityProgram(... onPlay)`；two-step base/minion movement prompt | `abilities/what-were-we-thinking.test.ts:337` 瑞克摇滚和巡演巴士只从低爆破点基地移动己方随从到目标基地 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:88` · 2fc618adf2d85c49 |
| 卡牌 | rock_stars | rock_stars_hot_venue | 火热场地 | Hot Venue | action | 1 | 补审完成 | Play on a base. Ongoing: Your minions here have +1 power. If this base has a breakpoint of 21 or higher, draw a card at the end of any turn that you play a minion here. | `registerTrigger(... onTurnEnd)` + power modifier；ongoing same-base power and turn-end draw | `abilities/what-were-we-thinking.test.ts:103` 火热场地只给该基地同控制者随从 +1 持续力量 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:89` · 26b2ca7df84ab02d |
| 卡牌 | rock_stars | rock_stars_power_ballad | 力量情歌 | Power Ballad | action | 1 | 补审完成 | Choose a base. Your minions there gain +1 power until the end of the turn. Special: If the base has a breakpoint of 21 or higher, you may play this card before the base scores. | `registerAbility(... onPlay/special)`；temp power beforeScoring/onPlay shared ability | `abilities/what-were-we-thinking.test.ts:119` 力量情歌给目标基地己方随从本回合 +1，敌方随从不受影响 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:90` · 8545d93fb4c11ea5 |
| 卡牌 | rock_stars | rock_stars_the_monarch | 帝王 | The Monarch | minion | 1 | 补审完成 | Talent: Search your deck and/or discard pile for a Groupie, reveal it and place it into your hand. Shuffle your deck if you searched it. | `registerAbilityProgram(... talent)`；groupie-search talent; no extra limit asserted | `abilities/what-were-we-thinking.test.ts:216` 帝王检索追星族入手，但不授予额外出牌额度 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:91` · b0b0e1b95a1c0e79 |
| 卡牌 | rock_stars | rock_stars_classic_rocker | 经典摇滚客 | Classic Rocker | minion | 2 | 补审完成 | Talent: If this base has a breakpoint of 21 or higher, draw a card. Use only one Classic Rocker ability per turn. | `registerAbilityProgram(... talent, validateUse)`；talent duplicate refusal and `talentUsed` finalState | `abilities/what-were-we-thinking.test.ts:419` 经典摇滚客在 21+ 爆破点基地抽 1，且同回合第二个经典摇滚客不能再用 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:92` · 6df232e4d490447a |
| 卡牌 | rock_stars | rock_stars_rick_roll | 瑞克摇滚 | Rick Roll | minion | 2 | 补审完成 | Move up to three of your minions from bases with lower breakpoints to here. | `registerAbilityProgram(... onPlay)`；move-own-minion program; low breakpoint filter | `abilities/what-were-we-thinking.test.ts:337` 瑞克摇滚和巡演巴士只从低爆破点基地移动己方随从到目标基地 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:93` · cfd64e0b02996a38 |
| 卡牌 | rock_stars | rock_stars_groupie | 追星族 | Groupie | minion | 5 | 补审完成 | Play another Groupie here as an extra minion. | `registerAbility(... onPlay)`；extra same-name minion limit | `abilities/what-were-we-thinking.test.ts:147` 追星族授予同基地额外打出同名追星族的额度 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:94` · fb2fb4616326cacd |
| 基地 | rock_stars | base_lake_minnetonka | 明尼通卡湖 | Lake Minnetonka | base | 1 | 补审完成 | After you play or move a minion to this base, that minion gains +1 power until the end of the turn. | `registerBaseAbility(onMinionPlayed)` + `registerTrigger(onMinionMoved)`；base trigger temp power | `abilities/what-were-we-thinking.test.ts:562` 明尼通卡湖给打出或移入这里的随从 +1 临时力量 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:95` · 9b6725208e59d61e |
| 基地 | rock_stars | base_palooza | 演唱会 | Palooza | base | 1 | 补审完成 | When this base scores, each player may move one of their minions to here. | `registerBaseAbility(beforeScoring)` + handler；player queue prompt, skip and move finalState | `abilities/what-were-we-thinking.test.ts:607` 演唱会在计分前依次允许玩家各移动一个自己的随从到这里 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:96` · 185dcf74a3008811 |
| 卡牌 | teddy_bears | teddy_bears_square_deal | 公平交易 | Square Deal | action | 1 | 补审完成 | Draw cards until at least one player has fewer cards in their hand than you. | `registerAbility(... onPlay)`；hand-count draw finalState | `abilities/what-were-we-thinking.test.ts:690` 公平交易抽牌直到至少一名其他玩家手牌比你少 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:97` · 54cabc31d84e9a48 |
| 卡牌 | teddy_bears | teddy_bears_love_overload | 爱意过载 | Love Overload | action | 1 | 补审完成 | Special: Before a base scores, destroy the minion there with the most power. If tied, destroy all tied minions. | `registerAbility(... special)`；beforeScoring destroy highest, protection respected | `abilities/what-were-we-thinking.test.ts:726` 爱意过载在计分前消灭目标基地力量最高的所有并列随从，并尊重太可爱保护 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:98` · c4d4b431e7d18649 |
| 卡牌 | teddy_bears | teddy_bears_group_hug | 集体拥抱 | Group Hug | action | 1 | 补审完成 | Give one of your minions +1 power for each other minion at the same base until the end of the turn. | `registerAbilityProgram(... onPlay)`；minion buff prompt; enemy exclusion | `abilities/what-were-we-thinking.test.ts:755` 集体拥抱给一个己方随从 +X 临时力量，X 为同基地其他随从数量 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:99` · 76d54cc591d75001 |
| 卡牌 | teddy_bears | teddy_bears_care_package | 爱心包裹 | Care Package | action | 2 | 补审完成 | Draw a card and play an extra minion. | `registerAbility(... onPlay)`；draw + extra minion limit | `abilities/what-were-we-thinking.test.ts:786` 爱心包裹抽 1 并授予额外随从额度 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:100` · 168077fcc9ad1566 |
| 卡牌 | teddy_bears | teddy_bears_too_cute | 太可爱 | Too Cute | action | 1 | 补审完成 | Play on a base. Ongoing: Your minions here cannot be destroyed by other player’s cards. | `registerProtection(... destroy)`；Love Overload protection negative assertion | `abilities/what-were-we-thinking.test.ts:726` 爱意过载在计分前消灭目标基地力量最高的所有并列随从，并尊重太可爱保护 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:101` · c29a8c10fc750ae9 |
| 卡牌 | teddy_bears | teddy_bears_bear_picnic | 泰迪熊野餐 | Bear Picnic | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | teddy_bears | teddy_bears_cuddle | 抱抱 | Cuddle | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | teddy_bears | teddy_bears_tea_party | 茶会 | Tea Party | action | 1 | 补审完成 | Play on a base. Talent: If there are two or more minions here and at least one is yours, draw a card. | `registerAbility(... talent)`；talent draw if base has enough minions and own minion | `abilities/what-were-we-thinking.test.ts:872` 茶会在该基地至少两个随从且有己方随从时抽 1 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:104` · 374db693ec96a42b |
| 卡牌 | teddy_bears | teddy_bears_sir_squeezes | 挤挤爵士 | Sir Squeezes | minion | 1 | 补审完成 | Play up to three minions of power 3 or less, whose total power is 5 or less, as extra minions here. | `registerAbilityProgram(... onPlay)`；`SC-real-entry-e2e` representative object, extra minion chooser + skip | `abilities/what-were-we-thinking.test.ts:905` 挤挤爵士可额外打出至多 3 个、总力量不超过 5 的低力量随从到同基地 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:105` · 89ee4917c0183d1d |
| 卡牌 | teddy_bears | teddy_bears_lovey_bear | 爱心熊 | Lovey Bear | minion | 3 | 补审完成 | Ongoing: This minion’s starting power is increased to the highest starting power of an opponent’s minion here. | printed-power/effective-power query；dynamic starting power vs opponent minion | `abilities/what-were-we-thinking.test.ts:958` 爱心熊的起始力量提高到同基地对手随从的最高起始力量 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:106` · e5cdd64ec9560fd8 |
| 卡牌 | teddy_bears | teddy_bears_fun_bear | 欢乐熊 | Fun Bear | minion | 2 | 补审完成 | Ongoing: After another player plays or moves a minion to here, place a +1 power counter on this minion. | `registerTrigger(onMinionPlayed/onMinionMoved)`；power counter after other player enters base | `abilities/what-were-we-thinking.test.ts:970` 欢乐熊在其他玩家打出或移动随从到其基地后获得 +1 指示物 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:107` · 8ebae525dab7d0c5 |
| 卡牌 | teddy_bears | teddy_bears_snuggly_bear | 依偎熊 | Snuggly Bear | minion | 4 | 补审完成 | Special: After you play your first minion in a turn, you may immediately play this minion there as an extra minion. | `registerTrigger(onMinionPlayed)`；first-minion extra same-name play limit | `abilities/what-were-we-thinking.test.ts:1012` 依偎熊在你打出本回合第一个随从后授予同基地同名立即额外打出额度 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:108` · 6fab4a6dee84bc6c |
| 基地 | teddy_bears | base_under_the_bed | 床底下 | Under the Bed | base | 1 | 补审完成 | On your turn, after one or more minions are played on other bases, you may play an extra minion of power 2 or less here. | `registerTrigger(onMinionPlayed)`；immediate extra low-power minion limit | `abilities/what-were-we-thinking.test.ts:1048` 床底下在当前玩家向其他基地打出随从后授予这里力量不高于 2 的立即额外随从额度 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:109` · 9f2ef04cd8036d84 |
| 基地 | teddy_bears | base_out_in_the_woods | 在森林里 | Out in the Woods | base | 1 | 补审完成 | Before this base scores, each minion here gains +1 power until the end of the turn. | `registerBaseAbility(beforeScoring)`；base-wide temp power finalState | `abilities/what-were-we-thinking.test.ts:1079` 在森林里计分前给该基地每个随从 +1 临时力量 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:110` · 7f816980ab2748bd |
| 卡牌 | grannies | grannies_chicken_soup | 鸡汤 | Chicken Soup | action | 1 | 补审完成 | Place up to two cards from your discard pile on the top and/or bottom of your deck. | `registerAbility(... onPlay)`；discard-to-top/bottom prompt; empty selection path | `abilities/what-were-we-thinking.test.ts:1134` 鸡汤把至多两张弃牌堆牌按选择放到牌库顶和牌库底，也允许空选 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:111` · 3cb342cc6bdad662 |
| 卡牌 | grannies | grannies_grannys_purse | 外婆的钱包 | Granny's Purse | action | 2 | 补审完成 | Reveal the top card of your deck. If it is an action, you may draw it or return it. Otherwise place it on the bottom of your deck. Play an extra action. | `registerAbility(... onPlay)` + handler；top action draw/play branch and extra action limit | `abilities/what-were-we-thinking.test.ts:1172` 外婆的钱包展示牌库顶行动，可抓取或放回，并总是授予额外行动 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:112` · 8daf2e406bdd7c59 |
| 卡牌 | grannies | grannies_always_room_at_grannys | 外婆家总有地方 | Always Room at Granny's | action | 1 | 补审完成 | Special: Play after a base scores. Place up to three of your minions there on the top and/or bottom of your deck in any order. | `registerAbility(... special)`；afterScoring own-minion top/bottom prompt, skip path | `abilities/what-were-we-thinking.test.ts:1552` 外婆家总有地方在计分后把至多三个己方随从放到牌库顶或底 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:113` · ba5add84cad29eb5 |
| 卡牌 | grannies | grannies_attic_treasures | 阁楼宝藏 | Attic Treasures | action | 2 | 补审完成 | Place three cards from your hand on the bottom of your deck in any order. Draw three cards. | `registerAbility(... onPlay)`；`SC-real-entry-e2e` representative object, hand multi-select -> draw | `abilities/what-were-we-thinking.test.ts:1356` 阁楼宝藏把三张手牌按顺序置底后抽三张 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:114` · 31b259e4cd7ee448 |
| 卡牌 | grannies | grannies_hush_my_stories_are_on | 嘘，我的剧开播了 | Hush, My Stories are On | action | 1 | 补审完成 | Reveal the bottom card of your deck and draw it. If it is a minion you may play it as an extra minion. | `registerAbility(... onPlay)`；bottom-card draw and conditional extra minion limit | `abilities/what-were-we-thinking.test.ts:1392` 嘘，我的剧开播了抓取牌库底牌，若为随从则授予该牌的额外随从额度 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:115` · 3a06d598e7933bf5 |
| 卡牌 | grannies | grannies_family_reunion | 家庭聚会 | Family Reunion | action | 1 | 补审完成 | Play on a base. Ongoing: After you play a minion here, reveal the bottom card of your deck. If it is a minion, draw it, otherwise place it on top of your deck. | `registerTrigger(onMinionPlayed)`；attached-base bottom reveal, minion/action branch | `abilities/what-were-we-thinking.test.ts:1425` 家庭聚会在你向附着基地打出随从后展示牌库底牌：随从入手，非随从放顶 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:116` · a7b183b372c235c4 |
| 卡牌 | grannies | grannies_dont_mess_with_my_babies | 别惹我的宝贝！ | Don't Mess With My Babies! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | grannies | grannies_knitting_circle | 编织小组 | Knitting Circle | action | 1 | 补审完成 | Destroy up to three actions played on minions and/or bases. Draw a card for each one destroyed. | `registerAbility(... onPlay)`；action destruction count -> draw; empty selection path | `abilities/what-were-we-thinking.test.ts:1508` 编织小组消灭至多三个场上行动并按数量抽牌 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:118` · 0963738db2fa8483 |
| 卡牌 | grannies | grannies_matriarch | 女族长 | Matriarch | minion | 1 | 补审完成 | Talent: Reveal the bottom two cards of your deck. Draw any minions revealed, and discard the rest. | `registerAbility(... talent)`；bottom two reveal, minion hand, non-minion discard | `abilities/what-were-we-thinking.test.ts:1325` 女族长展示牌库底两张，抓取随从并弃掉非随从 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:119` · 0598306bb08501c8 |
| 卡牌 | grannies | grannies_granny | 外婆 | Granny | minion | 2 | 补审完成 | Talent: Look at the top card of your deck. Place it on the top or bottom of your deck. | `registerAbility(... talent)` + handler；top/bottom prompt final deck order | `abilities/what-were-we-thinking.test.ts:1286` 外婆与祖母都能把牌库顶牌留顶或置底 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:120` · e17778ef69e2ca8b |
| 卡牌 | grannies | grannies_nana | 奶奶 | Nana | minion | 3 | 补审完成 | Reveal the top card of your deck. If it is an action, draw it or play it as an extra action. Otherwise place it on the bottom of your deck. | `registerAbility(... onPlay)`；top action draw/play branch; non-action bottom | `abilities/what-were-we-thinking.test.ts:1230` 奶奶可抓取牌库顶行动或将其作为额外行动打出，非行动则置底 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:121` · 58b4ffe6787cdc3c |
| 卡牌 | grannies | grannies_grandma | 祖母 | Grandma | minion | 4 | 补审完成 | Look at the top card of your deck. Place it on the top or bottom of your deck. | `registerAbility(... onPlay)` + handler；top/bottom prompt final deck order | `abilities/what-were-we-thinking.test.ts:1286` 外婆与祖母都能把牌库顶牌留顶或置底 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:122` · 2a55466245af8666 |
| 基地 | grannies | base_grandmas_house | 奶奶家 | Grandma's House | base | 1 | 补审完成 | After you play a minion here, look at the top card of your deck. Put it on the top or bottom of your deck. | `registerBaseAbility(onMinionPlayed)` + handler；base top-card prompt final deck order | `abilities/what-were-we-thinking.test.ts:1582` 奶奶家在随从打出后查看牌库顶并允许置底 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:123` · 6e6bfe43a1f47e45 |
| 基地 | grannies | base_retirement_community | 退休社区 | Retirement Community | base | 1 | 补审完成 | After this base scores, each player may put one of their minions here on the top or bottom of their deck. | `registerBaseAbility(afterScoring)` + handler；per-player queue, skip and top/bottom finalState | `abilities/what-were-we-thinking.test.ts:1608` 退休社区在计分后依次允许每名玩家把这里自己的一个随从置顶或置底 | 历史复用 `smashup-what-were-we-thinking-four-factions-full-audit-2026-08-08.md:124` · 74a1a77890b35f56 |
| 卡牌 | pirates | pirate_king | 海盗王 | Pirate King | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | pirates | pirate_buccaneer | 海盗 | Buccaneer | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | pirates | pirate_saucy_wench | 粗鲁少妇 | Saucy Wench | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | pirates | pirate_first_mate | 大副 | First Mate | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | pirates | pirate_dinghy | 小船 | Dinghy | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | pirates | pirate_powderkeg | 炸药桶 | Powderkeg | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | pirates | pirate_broadside | 侧翼开炮 | Broadside | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | pirates | pirate_full_sail | 全速航行 | Full Sail | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | pirates | pirate_cannon | 加农炮 | Cannon | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | pirates | pirate_shanghai | 诱拐 | Shanghai | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | pirates | pirate_sea_dogs | 水手 | Sea Dogs | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | pirates | pirate_swashbuckling | 虚张声势 | Swashbuckling | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | pirates | pirates_the_kraken | 海怪克拉肯 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | pirates | base_pirate_cove | 灰色猫眼石/海盗湾 | Pirate Cove | base | 1 | 待补审 |  |  |  |  |
| 基地 | pirates | base_tortuga | 托尔图加 | Tortuga | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | pirates_pod | pirate_king_pod | 海盗王 | Pirate King | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | pirates_pod | pirate_buccaneer_pod | 海盗 | Buccaneer | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | pirates_pod | pirate_saucy_wench_pod | 粗鲁少妇 | Saucy Wench | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | pirates_pod | pirate_first_mate_pod | 大副 | First Mate | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | pirates_pod | pirate_dinghy_pod | 小船 | Dinghy | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | pirates_pod | pirate_powderkeg_pod | 炸药桶 | Powderkeg | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | pirates_pod | pirate_broadside_pod | 侧翼开炮 | Broadside | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | pirates_pod | pirate_full_sail_pod | 全速航行 | Full Sail | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | pirates_pod | pirate_cannon_pod | 加农炮 | Cannon | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | pirates_pod | pirate_shanghai_pod | 诱拐 | Shanghai | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | pirates_pod | pirate_sea_dogs_pod | 水手 | Sea Dogs | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | pirates_pod | pirate_swashbuckling_pod | 虚张声势 | Swashbuckling | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | robots | robot_nukebot | 核弹机器人 | Nukebot | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | robots | robot_warbot | 战斗机器人 | Warbot | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | robots | robot_hoverbot | 盘旋机器人 | Hoverbot | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | robots | robot_zapbot | 高速机器人 | Zapbot | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | robots | robot_microbot_reclaimer | 微型机回收者 | Microbot Reclaimer | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | robots | robot_microbot_archive | 微型机存储者 | Microbot Archive | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | robots | robot_microbot_guard | 微型机守护者 | Microbot Guard | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | robots | robot_microbot_alpha | 微型机阿尔法号 | Microbot Alpha | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | robots | robot_microbot_fixer | 微型机修理者 | Microbot Fixer | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | robots | robot_tech_center | 技术中心 | Tech Center | action | 2 | 待补审 |  |  |  |  |
| 基地 | robots | base_central_brain | 中央大脑 | Central Brain | base | 1 | 待补审 |  |  |  |  |
| 基地 | robots | base_the_factory | 436-1337工厂 | The Factory | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | robots_pod | robot_nukebot_pod | 核弹机器人 | Nukebot | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | robots_pod | robot_warbot_pod | 战斗机器人 | Warbot | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | robots_pod | robot_hoverbot_pod | 盘旋机器人 | Hoverbot | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | robots_pod | robot_zapbot_pod | 高速机器人 | Zapbot | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | robots_pod | robot_microbot_reclaimer_pod | 微型机回收者 | Microbot Reclaimer | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | robots_pod | robot_microbot_archive_pod | 微型机存储者 | Microbot Archive | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | robots_pod | robot_microbot_guard_pod | 微型机守护者 | Microbot Guard | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | robots_pod | robot_microbot_alpha_pod | 微型机阿尔法号 | Microbot Alpha | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | robots_pod | robot_microbot_fixer_pod | 微型机修理者 | Microbot Fixer | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | robots_pod | robot_tech_center_pod | 技术中心 | Tech Center | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | russian_fairy_tales_pod | russian_fairy_tales_the_birch_woman_pod | 白桦木女神 | The Birch Woman | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | russian_fairy_tales_pod | russian_fairy_tales_finist_the_falcon_pod | 芬尼斯特猎鹰 | Finist the Falcon | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | russian_fairy_tales_pod | russian_fairy_tales_baba_yaga_pod | 芭芭雅嘎 | Baba Yaga | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | russian_fairy_tales_pod | russian_fairy_tales_the_birch_pod | 白桦木 | The Birch | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | russian_fairy_tales_pod | russian_fairy_tales_tsar_eagle_pod | 沙皇之鹰 | Tsar Eagle | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | russian_fairy_tales_pod | russian_fairy_tales_the_gray_wolf_pod | 灰色之狼 | The Gray Wolf | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | russian_fairy_tales_pod | russian_fairy_tales_foolish_magician_pod | 愚蠢的魔术师 | Foolish Magician | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | russian_fairy_tales_pod | russian_fairy_tales_toad_pod | 蟾蜍 | Toad | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | russian_fairy_tales_pod | russian_fairy_tales_the_frog_princess_pod | 青蛙公主 | The Frog Princess | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | russian_fairy_tales_pod | russian_fairy_tales_the_water_of_life_pod | 生命之水 | The Water of Life | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | russian_fairy_tales_pod | russian_fairy_tales_fetch_i_know_not_what_pod | 我不知道要拿什么 | Fetch I Know Not What | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | russian_fairy_tales_pod | russian_fairy_tales_go_i_know_not_whither_pod | 我不知道能去何处 | Go I Know Not Whither | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | russian_fairy_tales_pod | russian_fairy_tales_go_see_my_sister_pod | 去看看我妹妹 | Go See My Sister | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | russian_fairy_tales_pod | russian_fairy_tales_bewitched_pod | 着魔 | Bewitched | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | russian_fairy_tales_pod | russian_fairy_tales_transformation_pod | 变化 | Transformation | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | russian_fairy_tales_pod | russian_fairy_tales_mass_transformation_pod | 弥撒变化 | Mass Transformation | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | samurai | samurai_samurai_chan | 武士酱 | Samurai-Chan | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | samurai | samurai_ronin | 浪人 | Ronin | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | samurai | samurai_bushi | 武士 | Bushi | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | samurai | samurai_shogun | 将军 | Shogun | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | samurai | samurai_final_haiku | 终曲俳句 | Final Haiku | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | samurai | samurai_heart_of_the_battle | 战斗之心 | Heart of the Battle | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | samurai | samurai_code_of_bushido | 武士道 | Code of Bushido | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | samurai | samurai_honor_the_ancestors | 致敬先祖 | Honor the Ancestors | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | samurai | samurai_yokai_attack | 妖怪来袭！ | Yokai Attack! | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | samurai | samurai_way_of_the_warrior | 武者之道 | Way of the Warrior | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | samurai | samurai_honor_the_fallen | 致敬阵亡者 | Honor the Fallen | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | samurai | samurai_honorable_combat | 荣誉决斗 | Honorable Combat | action | 1 | 待补审 |  |  |  |  |
| 基地 | samurai | base_shoguns_palace | 天守阁 | Shogun's Palace | base | 1 | 待补审 |  |  |  |  |
| 基地 | samurai | base_sakura_garden | 樱花花园 | Sakura Garden | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | samurai_pod | samurai_samurai_chan_pod | 武士酱 | Samurai-Chan | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | samurai_pod | samurai_ronin_pod | 浪人 | Ronin | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | samurai_pod | samurai_bushi_pod | 武士 | Bushi | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | samurai_pod | samurai_shogun_pod | 将军 | Shogun | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | samurai_pod | samurai_honor_the_fallen_pod | 致敬阵亡者 | Honor the Fallen | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | samurai_pod | samurai_honorable_combat_pod | 荣耀决斗 | Honorable Combat | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | samurai_pod | samurai_final_haiku_pod | 终曲俳句 | Final Haiku | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | samurai_pod | samurai_heart_of_the_battle_pod | 战斗之心 | Heart of the Battle | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | samurai_pod | samurai_code_of_bushido_pod | 武士道 | Code of Bushido | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | samurai_pod | samurai_honor_the_ancestors_pod | 致敬先祖 | Honor the Ancestors | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | samurai_pod | samurai_yokai_attack_pod | 妖怪来袭！ | Yokai Attack! | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | samurai_pod | samurai_way_of_the_warrior_pod | 武者之道 | Way of the Warrior | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | star_roamers | star_roamers_weird_new_worlds | 奇异新世界 | Weird New Worlds | action | 1 | 补审完成 | Play a new base. You may play an extra minion there. | simpleAbility:onPlay: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:904` 星际旅者的奇异新世界从基地牌库增加新基地并给予该基地额外随从额度 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:231` · 0eefffddddbf1ab6 |
| 卡牌 | star_roamers | star_roamers_whiplash_maneuver | 鞭绳回旋 | Whiplash Maneuver | action | 1 | 补审完成 | Play on a base. Ongoing: If any of your minions on other bases would be returned to your hand, you may move them here instead. | simpleAbility:ongoing: abilityRegistry.resolveAbility; trigger:onCardReturnedToHand: ongoingEffects trigger pipeline | `abilities/cease-and-desist.test.ts:1184` 星际旅者的鞭绳回旋可将其他基地己方随从回手替代为移至本基地 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:232` · 8eeb86956accde69 |
| 卡牌 | star_roamers | star_roamers_protector_fields | 防御力场 | Protector Fields | action | 1 | 补审完成 | Play on a base where you have a minion. Ongoing: Your minions here are not affected by other players’ cards. | protection:action: isMinionProtected; simpleAbility:ongoing: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:1059` 星际旅者的防御力场保护同基地己方随从免受其他玩家行动牌影响 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:233` · ab23d9374bc88ca3 |
| 卡牌 | star_roamers | star_roamers_teleport_overflow | 传送超额 | Teleport Overflow | action | 1 | 补审完成 | Return one of your minions to its owner’s hand. Reveal any number of minions with the same name from your hand, and play them as extra minions. | simpleAbility:onPlay: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:642` 星际旅者的传送超额选择返回的己方随从，不自动返回第一个候选 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:234` · ed4a46f735798e7a |
| 卡牌 | star_roamers | star_roamers_teleport_error | 传送事故 | Teleport Error | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | star_roamers | star_roamers_hyperspeed_10 | 超高速运转 | Hyperspeed 10 | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | star_roamers | star_roamers_port_me_up | 传送我上船 | Port Me Up | action | 2 | 补审完成 | Return one of your minions to its owner’s hand. Special: You may play this after a base scores; the minion must be on the scoring base. | simpleAbility:onPlay: abilityRegistry.resolveAbility; simpleAbility:special: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:691` 星际旅者的传送我上船在计分后只允许选择计分基地上的己方随从 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:237` · b2df8c24201d126c |
| 卡牌 | star_roamers | star_roamers_mass_teleport | 大规模传送 | Mass Teleport | action | 2 | 补审完成 | Each player returns one of their minions to its owner’s hand. | simpleAbility:onPlay: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:742` 星际旅者的大规模传送让每名玩家选择自己控制的随从，单候选也不自动结算 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:238` · 5ac25895451a9944 |
| 卡牌 | star_roamers | star_roamers_ships_engineer | 舰船工程师 | Ship's Engineer | minion | 3 | 补审完成 | Ongoing: If another one of your minions would be returned to your hand, you may move it to another base instead. | trigger:onCardReturnedToHand: ongoingEffects trigger pipeline | `abilities/cease-and-desist.test.ts:1233` 星际旅者的舰船工程师可将另一己方随从回手替代为移至另一基地 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:239` · ca6e31a11e071e9e |
| 卡牌 | star_roamers | star_roamers_medical_officer | 医疗指挥官 | Medical Officer | minion | 1 | 补审完成 | Ongoing: When one or more of your other minions would be returned to your hand, you may draw a card instead of returning one of them. | trigger:onCardReturnedToHand: ongoingEffects trigger pipeline | `abilities/cease-and-desist.test.ts:1076` 星际旅者的医疗指挥官在己方随从回手后抽 1 张牌 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:240` · 72043631b734cf65 |
| 卡牌 | star_roamers | star_roamers_science_officer | 科学指挥官 | Science Officer | minion | 1 | 补审完成 | Talent: Return one of your minions of power 4 or less to its owner’s hand. Play an extra minion with a different name. | simpleAbility:talent: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:507` 科学指挥官天赋选择返回的己方随从，不自动返回第一个候选 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:241` · 595d710d9ff12594 |
| 卡牌 | star_roamers | star_roamers_ensign | 炮灰 | Ensign | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | star_roamers | star_roamers_ships_captain | 舰长 | Ship's Captain | minion | 1 | 补审完成 | Search your deck for a minion, reveal it, add it to your hand and shuffle your deck. If it has power 3 or less, play it here as an extra minion. | simpleAbility:onPlay: abilityRegistry.resolveAbility | `abilities/cease-and-desist.test.ts:927` 星际旅者的舰长搜索牌库时必须选择随从，不自动抽第一张 | 历史复用 `2026-07-12-cease-and-desist-completion-matrix.md:243` · 69762e699b07b255 |
| 基地 | star_roamers | base_uss_undertaking | 联邦星舰 | USS Undertaking | base | 1 | 待补审 |  |  |  |  |
| 基地 | star_roamers | base_neutral_space | 中立区 | Neutral Space | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | star_roamers_pod | star_roamers_hyperspeed_10_pod | 超高速运转 | Hyperspeed 10 | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | star_roamers_pod | star_roamers_port_me_up_pod | 传送我上船 | Port Me Up | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | star_roamers_pod | star_roamers_mass_teleport_pod | 大规模传送 | Mass Teleport | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | star_roamers_pod | star_roamers_teleport_error_pod | 传送事故 | Teleport Error | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | star_roamers_pod | star_roamers_protector_fields_pod | 防御力场 | Protector Fields | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | star_roamers_pod | star_roamers_weird_new_worlds_pod | 奇异新世界 | Weird New Worlds | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | star_roamers_pod | star_roamers_whiplash_maneuver_pod | 鞭绳回旋 | Whiplash Maneuver | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | star_roamers_pod | star_roamers_teleport_overflow_pod | 传送超额 | Teleport Overflow | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | star_roamers_pod | star_roamers_ensign_pod | 炮灰 | Ensign | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | star_roamers_pod | star_roamers_ships_engineer_pod | 舰船工程师 | Ship's Engineer | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | star_roamers_pod | star_roamers_medical_officer_pod | 医疗指挥官 | Medical Officer | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | star_roamers_pod | star_roamers_science_officer_pod | 科学指挥官 | Science Officer | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | star_roamers_pod | star_roamers_ships_captain_pod | 舰长 | Ship's Captain | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | super_spies | super_spies_spy | 间谍 | Spy | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | super_spies | super_spies_operative | 密探 | Operative | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | super_spies | super_spies_mole | 内鬼 | Mole | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | super_spies | super_spies_secret_agent | 秘密探员 | Secret Agent | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | super_spies | super_spies_live_and_let_chum | 让对手鱼饵 | Live and Let Chum | action | 1 | 补审完成 | Special: Play before a base scores. Destroy a minion of power 3 or less here. | special beforeScoring；`super_spies_live_and_let_chum_choose`。 | `yuanhouFactionAbilities.test.ts:5791` 超级间谍：让对手鱼饵在多个低力量随从中按玩家选择摧毁目标 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:66` · 0e6bbe717f1cedf8 |
| 卡牌 | super_spies | super_spies_the_spy_who_ditched_me | 抛弃我的间谍 | The Spy Who Ditched Me | action | 2 | 补审完成 | Each other player must discard a minion card or reveal their hand to show they have no minion cards. | onPlay；per-player discard prompt。 | `yuanhouFactionAbilities.test.ts:5617` 超级间谍：抛弃我的间谍让其他玩家自己选择要弃的随从牌 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:67` · 7ed9c09b51a84aaa |
| 卡牌 | super_spies | super_spies_permit_to_kill | 杀戮许可 | Permit to Kill | action | 1 | 补审完成 | Each other player reveals the top two cards of their deck and discards any revealed minions. Return the rest to the top of their deck in any order. | onPlay；固定弃展示随从，仅非随从排序。 | `yuanhouFactionAbilities.test.ts:5319` 超级间谍：杀戮许可展示对手牌库顶并自动弃掉所有随从 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:68` · 839ecf486eaf3b26 |
| 卡牌 | super_spies | super_spies_for_my_eyes_only | 只为我的眼睛 | For My Eyes Only | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | super_spies | super_spies_the_base_is_not_enough | 基地永远不够 | The Base Is Not Enough | action | 1 | 补审完成 | Special: Play before a base scores. Choose a minion of power 4 or less here. You control it until the end of the turn. | special beforeScoring；`changeMinionController`。 | `yuanhouFactionAbilities.test.ts:5920` 超级间谍：基地永远不够在多个低力量随从中按玩家选择控制目标 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:70` · 2c52a433cdd97cfb |
| 卡牌 | super_spies | super_spies_mindraker | 思维探测器 | Mindraker | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | super_spies | super_spies_from_q_with_love | 来自Q的爱 | From Q With Love | action | 1 | 补审完成 | Draw three cards. Discard two cards. | onPlay；基于抽牌后的 projected hand 建 prompt。 | `yuanhouFactionAbilities.test.ts:6583` 超级间谍：来自Q的爱抽三张后允许选择旧手牌和新抽牌各一张弃掉 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:74` · 512703df4b65fe87 |
| 卡牌 | super_spies | super_spies_discards_are_forever | 抛弃是永远 | Discards Are Forever | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | super_spies | super_spies_moon_zero_three | 三号空间站 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | super_spies | base_isis_swingin_pad | ISI摇摆据点 | ISI's Swingin' Pad | base | 1 | 待补审 |  |  |  |  |
| 基地 | super_spies | base_secret_volcano_headquarters | 秘密火山总部 | Secret Volcano Headquarters | base | 1 | 补审完成 | Before this base scores, all players reveal the top card of their deck. Play all revealed minions here. | beforeScoring base ability。 | `yuanhouFactionAbilities.test.ts:7448` 超级间谍基地：秘密火山总部计分前只展示各玩家牌库顶一张并打出展示出的随从 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:78` · 19cf3ddb10e68421 |
| 卡牌 | teens | teens_brain | Brain | Brain | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | teens | teens_jock | Jock | Jock | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | teens | teens_prep | Prep | Prep | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | teens | teens_rebel | Rebel | Rebel | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | teens | teens_slacker | Slacker | Slacker | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | teens | teens_abe_frohman | Abe Frohman | Abe Frohman | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | teens | teens_babysitter | Babysitter | Babysitter | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | teens | teens_booty_trap | Booty Trap | Booty Trap | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | teens | teens_brunch_bunch | Brunch Bunch | Brunch Bunch | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | teens | teens_explosion_at_school | Explosion at School | Explosion at School | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | teens | teens_new_kid | New Kid | New Kid | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | teens | teens_principals_office | Principal's Office | Principal's Office | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | teens | teens_strange_science | Strange Science | Strange Science | action | 1 | 待补审 |  |  |  |  |
| 基地 | teens | base_cabin_in_the_woods | 林中小屋 | Cabin in the Woods | base | 1 | 待补审 |  |  |  |  |
| 基地 | teens | base_montridge_high | 蒙特里奇高中 | Montridge High | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers | time_travelers_jumper | 跳跃者 | Jumper | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers | time_travelers_time_raider | 时间掠夺者 | Time Raider | minion | 3 | 补审完成 | Talent: Place a card from your discard pile on the bottom of your deck. | talent；discard choice + bottom。 | `yuanhouFactionAbilities.test.ts:7803` 时间旅行者：时间掠夺者天赋允许选择弃牌堆任意一张放到牌库底 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:87` · a847d858c8dd171b |
| 卡牌 | time_travelers | time_travelers_repeater_perfect | 重复时间者 | Repeater Perfect | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers | time_travelers_doctor_when | 时间博士 | Doctor When | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers | time_travelers_its_astounding | 令人震惊 | It's Astounding | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers | time_travelers_time_is_fleeting | 时间流逝 | Time is Fleeting | action | 1 | 补审完成 | Special: Play after a base scores. If there is at least one base in the discard pile, choose one of them instead of drawing a new base from the base deck. | special afterScoring；`BASE_DECK_REORDERED`。 | `yuanhouFactionAbilities.test.ts:9224` 时间旅行者：时间流逝允许从基地弃牌堆选择替换基地 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:81` · 3cda6c3dac23c34d |
| 卡牌 | time_travelers | time_travelers_into_the_time_slip | 时间流动 | Into the Time Slip | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers | time_travelers_1_21_gigawatts | 千兆瓦 | 1.21 Gigawatts | action | 1 | 补审完成 | Shuffle all actions or all minions from your discard pile into your deck. | onPlay；card type choice + deck reorder。 | `yuanhouFactionAbilities.test.ts:8260` 时间旅行者：1.21千兆瓦将所选弃牌类型洗入整副牌库，并拒绝伪造牌种 | 历史复用 `smashup-yuanhou-faction-full-audit-2026-05-13.md:83` · 84db46c0ce0225e7 |
| 卡牌 | time_travelers | time_travelers_do_over | 从头来过 | Do Over! | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers | time_travelers_stasis_field | 静滞力场 | Stasis Field | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers | time_travelers_time_walk | 时间旅行 | Time Walk | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers | time_travelers_wormhole | 虫洞 | Wormhole | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers | time_travelers_time_box | 时间盒子 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | time_travelers | base_the_nexus | 联结点 | The Nexus | base | 1 | 待补审 |  |  |  |  |
| 基地 | time_travelers | base_portal_room | 传送门 | Portal Room | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers_pod | time_travelers_jumper_pod | 跳跃者 | Jumper | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers_pod | time_travelers_time_raider_pod | 时间掠夺者 | Time Raider | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers_pod | time_travelers_repeater_perfect_pod | 重复时间者 | Repeater Perfect | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers_pod | time_travelers_doctor_when_pod | 时间博士 | Doctor When | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers_pod | time_travelers_its_astounding_pod | 令人震惊 | It's Astounding | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers_pod | time_travelers_time_is_fleeting_pod | 时间流逝 | Time is Fleeting | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers_pod | time_travelers_into_the_time_slip_pod | 时间流动 | Into the Time Slip | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers_pod | time_travelers_1_21_gigawatts_pod | 千兆瓦 | 1.21 Gigawatts | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers_pod | time_travelers_do_over_pod | 从头来过 | Do Over! | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers_pod | time_travelers_stasis_field_pod | 静滞力场 | Stasis Field | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers_pod | time_travelers_time_walk_pod | 时间旅行 | Time Walk | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | time_travelers_pod | time_travelers_wormhole_pod | 虫洞 | Wormhole | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tricksters | trickster_leprechaun | 矮妖 | Leprechaun | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | tricksters | trickster_brownie | 棕仙 | Brownie | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | tricksters | trickster_gnome | 侏儒 | Gnome | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | tricksters | trickster_gremlin | 小鬼 | Gremlin | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | tricksters | trickster_enshrouding_mist | 隐蔽迷雾 | Enshrouding Mist | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | tricksters | trickster_hideout | 藏身处 | Hideout | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tricksters | trickster_mark_of_sleep | 睡眠印记 | Mark of Sleep | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tricksters | trickster_flame_trap | 火焰陷阱 | Flame Trap | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tricksters | trickster_take_the_shinies | 带走宝物 | Take the Shinies | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tricksters | trickster_block_the_path | 通路禁止 | Block the Path | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tricksters | trickster_disenchant | 幻想破碎 | Disenchant | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | tricksters | trickster_pay_the_piper | 留下买路钱 | Pay the Piper | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tricksters | tricksters_big_funny_giant | 滑稽巨人 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | tricksters | base_cave_of_shinies | 闪光洞穴 | Cave of Shinies | base | 1 | 待补审 |  |  |  |  |
| 基地 | tricksters | base_mushroom_kingdom | 蘑菇王国 | Mushroom Kingdom | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | tricksters_pod | trickster_leprechaun_pod | 矮妖 | Leprechaun | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | tricksters_pod | trickster_brownie_pod | 棕仙 | Brownie | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | tricksters_pod | trickster_gnome_pod | 侏儒 | Gnome | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | tricksters_pod | trickster_gremlin_pod | 小鬼 | Gremlin | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | tricksters_pod | trickster_pixie_pod | 小精灵 | Pixie | fusion | 2 | 待补审 |  |  |  |  |
| 卡牌 | tricksters_pod | trickster_enshrouding_mist_pod | 隐蔽迷雾 | Enshrouding Mist | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | tricksters_pod | trickster_hideout_pod | 藏身处 | Hideout | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tricksters_pod | trickster_mark_of_sleep_pod | 睡眠印记 | Mark of Sleep | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tricksters_pod | trickster_flame_trap_pod | 火焰陷阱 | Flame Trap | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tricksters_pod | trickster_take_the_shinies_pod | 带走宝物 | Take the Shinies | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tricksters_pod | trickster_block_the_path_pod | 通路禁止 | Block the Path | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tricksters_pod | trickster_pay_the_piper_pod | 留下买路钱 | Pay the Piper | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | tricksters_pod | tricksters_big_funny_giant_pod | 滑稽巨人 | Big Funny Giant | titan | 1 | 待补审 |  |  |  |  |
| 卡牌 | vikings | vikings_huscarl | 侍卫 | Huscarl | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | vikings | vikings_shield_maiden | 盾女 | Shield Maiden | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | vikings | vikings_raider | 袭击者 | Raider | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | vikings | vikings_valkyrie | 女武神 | Valkyrie | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | vikings | vikings_ransack | 洗劫 | Ransack | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vikings | vikings_pillage | 掠夺 | Pillage | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vikings | vikings_viking_funeral | 维京葬礼 | Viking Funeral | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vikings | vikings_cast_the_runes | 掷卢恩符文 | Cast the Runes | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vikings | vikings_raiding_party | 突袭队 | Raiding Party | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | vikings | vikings_berserk | 狂战 | Berserk | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | vikings | vikings_tribute | 贡品 | Tribute | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vikings | vikings_combat_training | 战斗训练 | Combat Training | action | 1 | 待补审 |  |  |  |  |
| 基地 | vikings | base_drakkar | 德拉卡尔号 | Drakkar | base | 1 | 待补审 |  |  |  |  |
| 基地 | vikings | base_longhouse | 长屋 | Longhouse | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | vikings_pod | vikings_huscarl_pod | 侍卫 | Huscarl | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | vikings_pod | vikings_shield_maiden_pod | 盾女 | Shield Maiden | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | vikings_pod | vikings_raider_pod | 袭击者 | Raider | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | vikings_pod | vikings_valkyrie_pod | 女武神 | Valkyrie | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | vikings_pod | vikings_ransack_pod | 洗劫 | Ransack | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vikings_pod | vikings_pillage_pod | 掠夺 | Pillage | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vikings_pod | vikings_viking_funeral_pod | 维京葬礼 | Viking Funeral | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vikings_pod | vikings_cast_the_runes_pod | 掷符文 | Cast the Runes | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vikings_pod | vikings_raiding_party_pod | 突袭队 | Raiding Party | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | vikings_pod | vikings_berserk_pod | 狂战 | Berserk | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | vikings_pod | vikings_tribute_pod | 贡品 | Tribute | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vikings_pod | vikings_combat_training_pod | 战斗训练 | Combat Training | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | wraithrustlers | wraithrustlers_watson | Watson | Watson | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | wraithrustlers | wraithrustlers_roy | Roy | Roy | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | wraithrustlers | wraithrustlers_ellen | Ellen | Ellen | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | wraithrustlers | wraithrustlers_funkman | Funkman | Funkman | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | wraithrustlers | wraithrustlers_ancient_sumerian_god | Ancient Sumerian God | Ancient Sumerian God | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | wraithrustlers | wraithrustlers_demon_dogs | Demon Dogs | Demon Dogs | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | wraithrustlers | wraithrustlers_ectoplasm_one | Ectoplasm One | Ectoplasm One | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | wraithrustlers | wraithrustlers_librarian_haunt | Librarian Haunt | Librarian Haunt | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | wraithrustlers | wraithrustlers_resurgence | Resurgence | Resurgence | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | wraithrustlers | wraithrustlers_slimy | Slimy | Slimy | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | wraithrustlers | wraithrustlers_the_tools_and_the_talent | The Tools and The Talent | The Tools and The Talent | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | wraithrustlers | wraithrustlers_unlicensed_nuclear_accelerator | Unlicensed Nuclear Accelerator | Unlicensed Nuclear Accelerator | action | 1 | 待补审 |  |  |  |  |
| 基地 | wraithrustlers | base_rooftop_portal | 屋顶传送门 | Rooftop Portal | base | 1 | 待补审 |  |  |  |  |
| 基地 | wraithrustlers | base_wraithrustlers_hq | 怨灵捕手总部 | Wraithrustlers HQ | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | wizards | wizard_archmage | 大法师 | Archmage | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | wizards | wizard_chronomage | 时间法师 | Chronomage | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | wizards | wizard_enchantress | 女巫 | Enchantress | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | wizards | wizard_neophyte | 学徒 | Neophyte | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | wizards | wizard_mass_enchantment | 聚集秘术 | Mass Enchantment | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | wizards | wizard_mystic_studies | 秘术学习 | Mystic Studies | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | wizards | wizard_summon | 召唤 | Summon | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | wizards | wizard_time_loop | 时间圆环 | Time Loop | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | wizards | wizard_portal | 传送 | Portal | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | wizards | wizard_sacrifice | 献祭 | Sacrifice | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | wizards | wizard_scry | 占卜 | Scry | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | wizards | wizard_winds_of_change | 变化之风 | Winds of Change | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | wizards | wizards_arcane_protector | 奥术守护者 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | wizards | base_great_library | 大图书馆 | Great Library | base | 1 | 待补审 |  |  |  |  |
| 基地 | wizards | base_wizard_academy | 巫师学院 | Wizard Academy | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | wizards_pod | wizard_archmage_pod | 大法师 | Archmage | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | wizards_pod | wizard_chronomage_pod | 时间法师 | Chronomage | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | wizards_pod | wizard_enchantress_pod | 女巫 | Enchantress | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | wizards_pod | wizard_neophyte_pod | 学徒 | Neophyte | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | wizards_pod | wizard_mass_enchantment_pod | 聚集秘术 | Mass Enchantment | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | wizards_pod | wizard_mystic_studies_pod | 秘术学习 | Mystic Studies | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | wizards_pod | wizard_summon_pod | 召唤 | Summon | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | wizards_pod | wizard_time_loop_pod | 时间圆环 | Time Loop | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | wizards_pod | wizard_portal_pod | 传送 | Portal | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | wizards_pod | wizard_sacrifice_pod | 献祭 | Sacrifice | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | wizards_pod | wizard_scry_pod | 占卜 | Scry | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | wizards_pod | wizard_winds_of_change_pod | 变化之风 | Winds of Change | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | zombies | zombie_lord | 僵尸领主 | Zombie Lord | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | zombies | zombie_grave_digger | 掘墓者 | Grave Digger | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | zombies | zombie_tenacious_z | 顽强丧尸 | Tenacious Z | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | zombies | zombie_walker | 行尸 | Walker | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | zombies | zombie_grave_robbing | 掘墓 | Grave Robbing | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | zombies | zombie_they_keep_coming | 它们不断来临 | They Keep Coming | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | zombies | zombie_lend_a_hand | 借把手 | Lend a Hand | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | zombies | zombie_overrun | 泛滥横行 | Overrun | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | zombies | zombie_theyre_coming_to_get_you | 它们为你而来 | They’re Coming to Get You | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | zombies | zombie_not_enough_bullets | 子弹不够 | Not Enough Bullets | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | zombies | zombie_outbreak | 爆发 | Outbreak | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | zombies | zombie_mall_crawl | 进发商场 | Mall Crawl | action | 1 | 待补审 |  |  |  |  |
| 基地 | zombies | base_haunted_house | 伊万斯堡城镇公墓 | Haunted House | base | 1 | 待补审 |  |  |  |  |
| 基地 | zombies | base_rhodes_plaza | 罗德百货商场 | Rhodes Plaza Mall | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | zombies_pod | zombie_lord_pod | 僵尸领主 | Zombie Lord | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | zombies_pod | zombie_grave_digger_pod | 掘墓者 | Grave Digger | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | zombies_pod | zombie_tenacious_z_pod | 顽强丧尸 | Tenacious Z | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | zombies_pod | zombie_walker_pod | 行尸 | Walker | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | zombies_pod | zombie_grave_robbing_pod | 掘墓 | Grave Robbing | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | zombies_pod | zombie_they_keep_coming_pod | 它们不断来临 | They Keep Coming | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | zombies_pod | zombie_lend_a_hand_pod | 借把手 | Lend a Hand | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | zombies_pod | zombie_overrun_pod | 泛滥横行 | Overrun | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | zombies_pod | zombie_theyre_coming_to_get_you_pod | 它们为你而来 | They’re Coming to Get You | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | zombies_pod | zombie_not_enough_bullets_pod | 子弹不够 | Not Enough Bullets | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | zombies_pod | zombie_outbreak_pod | 爆发 | Outbreak | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | zombies_pod | zombie_mall_crawl_pod | 进发商场 | Mall Crawl | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry | bear_cavalry_general_ivan | 伊万将军 | General Ivan | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry | bear_cavalry_polar_commando | 极地突击队员 | Polar Commando | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry | bear_cavalry_bear_cavalry | 黑熊骑兵 | Bear Cavalry | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry | bear_cavalry_cub_scout | 幼熊斥候 | Cub Scout | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry | bear_cavalry_bear_hug | 黑熊擒抱 | Bear Hug | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry | bear_cavalry_youre_screwed | 你们已经完蛋 | You’re Screwed | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry | bear_cavalry_bear_necessities | 黑熊口粮 | Bear Necessities | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry | bear_cavalry_youre_pretty_much_borscht | 你们都是美食 | You’re Pretty Much Borscht | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry | bear_cavalry_bear_rides_you | 与熊同行 | Bear Rides You | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry | bear_cavalry_commission | 委任 | Commission | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry | bear_cavalry_superiority | 全面优势 | Superiority | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry | bear_cavalry_high_ground | 制高点 | High Ground | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry | bear_cavalry_major_ursa | 大熊座 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | bear_cavalry | base_the_field_of_honor | 荣誉之地 | The Field of Honor | base | 1 | 待补审 |  |  |  |  |
| 基地 | bear_cavalry | base_tsars_palace | 沙皇宫殿 | Tsar’s Palace | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry_pod | bear_cavalry_general_ivan_pod | 伊万将军 | General Ivan | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry_pod | bear_cavalry_polar_commando_pod | 极地突击队员 | Polar Commando | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry_pod | bear_cavalry_bear_cavalry_pod | 黑熊骑兵 | Bear Cavalry | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry_pod | bear_cavalry_cub_scout_pod | 幼熊斥候 | Cub Scout | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry_pod | bear_cavalry_bear_hug_pod | 黑熊擒抱 | Bear Hug | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry_pod | bear_cavalry_bearing_down_pod | 步步紧逼 | Bearing Down | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry_pod | bear_cavalry_bear_necessities_pod | 黑熊口粮 | Bear Necessities | action | 1 | 补审中 | Play on a base. Talent: Until the start of your turn, other players with a minion here cannot play extra cards. At the start of your next turn, destroy this action. | domain/commands.ts 在本基地检查已用天赋及随从控制者，并检查指定额外行动 | abilities/nightmare-before-christmas-supplemental-object-coverage.test.ts | 同基地的对手已有激活天赋，通常行动仍可打，首张指定额外行动被拒且手牌不动。天赋发动和到期自毁另需核对。 |
| 卡牌 | bear_cavalry_pod | bear_cavalry_youre_pretty_much_borscht_pod | 你们都是美食 | You’re Pretty Much Borscht | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry_pod | bear_cavalry_bear_rides_you_pod | 与熊同行 | Bear Rides You | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry_pod | bear_cavalry_commission_pod | 委任 | Commission | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry_pod | bear_cavalry_superiority_pod | 全面优势 | Superiority | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | bear_cavalry_pod | bear_cavalry_high_ground_pod | 制高点 | High Ground | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | steampunks | steampunk_steam_queen | 蒸汽女皇 | Steam Queen | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | steampunks | steampunk_mechanic | 机械师 | Mechanic | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | steampunks | steampunk_steam_man | 蒸汽人 | Steam Man | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | steampunks | steampunk_captain_ahab | 亚哈船长 | Captain Ahab | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | steampunks | steampunk_ornate_dome | 华丽穹顶 | Ornate Dome | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | steampunks | steampunk_aggromotive | 蒸汽机车 | Aggromotive | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | steampunks | steampunk_scrap_diving | 废物利用 | Scrap Diving | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | steampunks | steampunk_zeppelin | 齐柏林飞艇 | Zeppelin | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | steampunks | steampunk_change_of_venue | 集结号角 | Change of Venue | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | steampunks | steampunk_rotary_slug_thrower | 转轮式喷射机枪 | Rotary Slug Thrower | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | steampunks | steampunk_difference_engine | 差分机 | Difference Engine | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | steampunks | steampunk_escape_hatch | 逃生通道 | Escape Hatch | action | 1 | 待补审 |  |  |  |  |
| 基地 | steampunks | base_inventors_salon | 发明家沙龙 | Inventor’s Salon | base | 1 | 待补审 |  |  |  |  |
| 基地 | steampunks | base_the_workshop | 工坊 | The Workshop | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | steampunks_pod | steampunk_steam_queen_pod | 蒸汽女皇 | Steam Queen | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | steampunks_pod | steampunk_mechanic_pod | 机械师 | Mechanic | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | steampunks_pod | steampunk_steam_man_pod | 蒸汽人 | Steam Man | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | steampunks_pod | steampunk_captain_ahab_pod | 亚哈船长 | Captain Ahab | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | steampunks_pod | steampunk_ornate_dome_pod | 华丽穹顶 | Ornate Dome | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | steampunks_pod | steampunk_aggromotive_pod | 蒸汽机车 | Aggromotive | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | steampunks_pod | steampunk_scrap_diving_pod | 废物利用 | Scrap Diving | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | steampunks_pod | steampunk_zeppelin_pod | 齐柏林飞艇 | Zeppelin | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | steampunks_pod | steampunk_change_of_venue_pod | 集结号角 | Change of Venue | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | steampunks_pod | steampunk_rotary_slug_thrower_pod | 转轮式喷射机枪 | Rotary Slug Thrower | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | steampunks_pod | steampunk_difference_engine_pod | 差分机 | Difference Engine | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | steampunks_pod | steampunk_escape_hatch_pod | 逃生通道 | Escape Hatch | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants | killer_plant_venus_man_trap | 维纳斯捕食者 | Venus Man Trap | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants | killer_plant_weed_eater | 野生食人花 | Weed Eater | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants | killer_plant_water_lily | 浇花睡莲 | Water Lily | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants | killer_plant_sprout | 幼苗 | Sprout | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants | killer_plant_budding | 出芽生殖 | Budding | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants | killer_plant_deep_roots | 深根 | Deep Roots | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants | killer_plant_choking_vines | 食人藤蔓 | Choking Vines | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants | killer_plant_insta_grow | 急速生长 | Insta-Grow | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants | killer_plant_blossom | 繁荣生长 | Blossom | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants | killer_plant_sleep_spores | 睡眠孢子 | Sleep Spores | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants | killer_plant_overgrowth | 过度生长 | Overgrowth | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants | killer_plant_entangled | 藤蔓缠绕 | Entangled | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants | killer_plants_killer_kudzu | Killer Kudzu |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | killer_plants | base_greenhouse | 温室 | Greenhouse | base | 1 | 待补审 |  |  |  |  |
| 基地 | killer_plants | base_secret_garden | 神秘花园 | Secret Garden | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants_pod | killer_plant_venus_man_trap_pod | 维纳斯捕食者 | Venus Man Trap | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants_pod | killer_plant_weed_eater_pod | 野生食人花 | Weed Eater | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants_pod | killer_plant_water_lily_pod | 浇花睡莲 | Water Lily | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants_pod | killer_plant_sprout_pod | 幼苗 | Sprout | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants_pod | killer_plant_budding_pod | 出芽生殖 | Budding | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants_pod | killer_plant_deep_roots_pod | 深根 | Deep Roots | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants_pod | killer_plant_choking_vines_pod | 食人藤蔓 | Choking Vines | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants_pod | killer_plant_insta_grow_pod | 急速生长 | Insta-Grow | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants_pod | killer_plant_blossom_pod | 繁荣生长 | Blossom | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants_pod | killer_plant_sleep_spores_pod | 睡眠孢子 | Sleep Spores | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants_pod | killer_plant_overgrowth_pod | 过度生长 | Overgrowth | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | killer_plants_pod | killer_plant_entangled_pod | 藤蔓缠绕 | Entangled | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu | cthulhu_star_spawn | 克苏鲁的星之眷族 | Star-Spawn of Cthulhu | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu | cthulhu_chosen | 克苏鲁的神选者 | Cthulhu’s Chosen | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu | cthulhu_servitor | 克苏鲁的仆人 | Servitor of Cthulhu | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu | cthulhu_altar | 克苏鲁祭坛 | Altar to Cthulhu | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu | cthulhu_recruit_by_force | 强制招募 | Recruit by Force | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu | cthulhu_complete_the_ritual | 完成仪式 | Complete the Ritual | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu | cthulhu_furthering_the_cause | 深化目标 | Furthering the Cause | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu | cthulhu_whispers_in_darkness | 在黑暗中低语 | Whispers in Darkness | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu | cthulhu_corruption | 腐化 | Corruption | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu | cthulhu_fhtagn | 克苏鲁的馈赠 | Cthulhu Fhtagn | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu | cthulhu_madness_unleashed | 疯狂解放 | Madness Unleashed | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu | cthulhu_seal_is_broken | 封印破坏 | The Seal is Broken | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu | cthulhu_it_begins_again | 再次降临 | It Begins Again | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu | cthulhu_cthulhu_titan | 克苏鲁 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | minions_of_cthulhu | base_rlyeh | 拉莱耶 | R’lyeh | base | 1 | 待补审 |  |  |  |  |
| 基地 | minions_of_cthulhu | base_mountains_of_madness | 疯狂山脉 | Mountains of Madness | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu_pod | cthulhu_star_spawn_pod | 克苏鲁的星之眷族 | Star-Spawn of Cthulhu | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu_pod | cthulhu_chosen_pod | 克苏鲁的神选者 | Cthulhu’s Chosen | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu_pod | cthulhu_servitor_pod | 克苏鲁的仆人 | Servitor of Cthulhu | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu_pod | cthulhu_altar_pod | 克苏鲁祭坛 | Altar to Cthulhu | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu_pod | cthulhu_recruit_by_force_pod | 强制招募 | Recruit by Force | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu_pod | cthulhu_complete_the_ritual_pod | 完成仪式 | Complete the Ritual | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu_pod | cthulhu_furthering_the_cause_pod | 深化目标 | Furthering the Cause | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu_pod | cthulhu_whispers_in_darkness_pod | 在黑暗中低语 | Whispers in Darkness | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu_pod | cthulhu_corruption_pod | 腐化 | Corruption | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu_pod | cthulhu_fhtagn_pod | 克苏鲁的馈赠 | Cthulhu Fhtagn | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu_pod | cthulhu_madness_unleashed_pod | 疯狂解放 | Madness Unleashed | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu_pod | cthulhu_seal_is_broken_pod | 封印破坏 | The Seal is Broken | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | minions_of_cthulhu_pod | cthulhu_it_begins_again_pod | 再次降临 | It Begins Again | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | elder_things | elder_thing_elder_thing | 远古之物 | Elder Thing | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | elder_things | elder_thing_shoggoth | 修格斯 | Shoggoth | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | elder_things | elder_thing_mi_go | 米-格 | Mi-go | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | elder_things | elder_thing_byakhee | 拜亚基 | Byakhee | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | elder_things | elder_thing_power_of_madness | 疯狂之力 | Power of Madness | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | elder_things | elder_thing_insanity | 精神错乱 | Insanity | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | elder_things | elder_thing_dunwich_horror | 敦威治恐怖 | Dunwich Horror | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | elder_things | elder_thing_begin_the_summoning | 开始召唤 | Begin the Summoning | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | elder_things | elder_thing_spreading_horror | 散播恐怖 | Spreading Horror | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | elder_things | elder_thing_the_price_of_power | 力量的代价 | The Price of Power | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | elder_things | elder_thing_unfathomable_goals | 深不可测的目的 | Unfathomable Goals | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | elder_things | elder_thing_touch_of_madness | 疯狂接触 | Touch of Madness | action | 1 | 待补审 |  |  |  |  |
| 基地 | elder_things | base_antarctic_base | 南极基地 | Antarctic Base | base | 1 | 待补审 |  |  |  |  |
| 基地 | elder_things | base_plateau_of_leng | 伦格高原 | Plateau of Leng | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | elder_things_pod | elder_thing_elder_thing_pod | 远古之物 | Elder Thing | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | elder_things_pod | elder_thing_shoggoth_pod | 修格斯 | Shoggoth | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | elder_things_pod | elder_thing_mi_go_pod | 米-格 | Mi-go | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | elder_things_pod | elder_thing_byakhee_pod | 拜亚基 | Byakhee | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | elder_things_pod | elder_thing_power_of_madness_pod | 疯狂之力 | Power of Madness | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | elder_things_pod | elder_thing_insanity_pod | 精神错乱 | Insanity | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | elder_things_pod | elder_thing_dunwich_horror_pod | 敦威治恐怖 | Dunwich Horror | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | elder_things_pod | elder_thing_begin_the_summoning_pod | 开始召唤 | Begin the Summoning | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | elder_things_pod | elder_thing_spreading_horror_pod | 散播恐怖 | Spreading Horror | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | elder_things_pod | elder_thing_the_price_of_power_pod | 力量的代价 | The Price of Power | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | elder_things_pod | elder_thing_unfathomable_goals_pod | 深不可测的目的 | Unfathomable Goals | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | elder_things_pod | elder_thing_touch_of_madness_pod | 疯狂接触 | Touch of Madness | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | extramorphs | extramorphs_chestbreaker | Chestbreaker | Chestbreaker | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | extramorphs | extramorphs_extradrone | Extradrone | Extradrone | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | extramorphs | extramorphs_alien_life_form | Alien Life Form | Alien Life Form | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | extramorphs | extramorphs_hive_queen | Hive Queen | Hive Queen | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | extramorphs | extramorphs_close_encounters | Close Encounters | Close Encounters | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | extramorphs | extramorphs_distress_call | Distress Call | Distress Call | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | extramorphs | extramorphs_egg_field | Egg Field | Egg Field | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | extramorphs | extramorphs_five_by_five | Five by Five | Five by Five | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | extramorphs | extramorphs_game_over_dude | Game Over, Dude! | Game Over, Dude! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | extramorphs | extramorphs_head_grabber | Head Grabber | Head Grabber | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | extramorphs | extramorphs_nuke_it_from_orbit | Nuke It From Orbit | Nuke It From Orbit | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | extramorphs | extramorphs_time_to_go | Time to Go | Time to Go | action | 1 | 待补审 |  |  |  |  |
| 基地 | extramorphs | base_ancient_crashed_ship | 古代坠毁飞船 | Ancient Crashed Ship | base | 1 | 待补审 |  |  |  |  |
| 基地 | extramorphs | base_brood_hive | 育巢 | Brood Hive | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth | innsmouth_the_locals | 本地人 | The Locals | minion | 10 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth | innsmouth_mysteries_of_the_deep | 深潜者的秘密 | Mysteries of the Deep | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth | innsmouth_sacred_circle | 宗教圆环 | Sacred Circle | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth | innsmouth_return_to_the_sea | 重返深海 | Return to the Sea | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth | innsmouth_new_acolytes | 新人 | New Acolytes | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth | innsmouth_recruitment | 招募 | Recruitment | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth | innsmouth_spreading_the_word | 散播谣言 | Spreading the Word | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth | innsmouth_in_plain_sight | 一目了然 | In Plain Sight | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth | innsmouth_the_deep_ones | 深潜者 | The Deep Ones | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth | innsmouth_dagon | 大衮 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | innsmouth | base_ritual_site | 仪式场所 | Ritual Site | base | 1 | 待补审 |  |  |  |  |
| 基地 | innsmouth | base_innsmouth_base | 印斯茅斯 | Innsmouth | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth_pod | innsmouth_the_locals_pod | 本地人 | The Locals | minion | 10 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth_pod | innsmouth_mysteries_of_the_deep_pod | 深潜者的秘密 | Mysteries of the Deep | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth_pod | innsmouth_sacred_circle_pod | 宗教圆环 | Sacred Circle | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth_pod | innsmouth_return_to_the_sea_pod | 重返深海 | Return to the Sea | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth_pod | innsmouth_new_acolytes_pod | 新人 | New Acolytes | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth_pod | innsmouth_recruitment_pod | 招募 | Recruitment | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth_pod | innsmouth_spreading_the_word_pod | 散播谣言 | Spreading the Word | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth_pod | innsmouth_in_plain_sight_pod | 一目了然 | In Plain Sight | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | innsmouth_pod | innsmouth_the_deep_ones_pod | 深潜者 | The Deep Ones | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university | miskatonic_professor | 教授 | Professor | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university | miskatonic_librarian | 图书管理员 | Librarian | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university | miskatonic_psychologist | 心理学家 | Psychologist | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university | miskatonic_researcher | 研究员 | Researcher | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university | miskatonic_book_of_iter_the_unseen | 金克丝! | Jinkies! | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university | miskatonic_it_might_just_work | 它可能有用 | ... It Just Might Work | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university | miskatonic_thing_on_the_doorstep | 老詹金斯!? | "Old Man Jenkins!?" | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university | miskatonic_lost_knowledge | 通往超凡的门 | Gate to Beyond | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university | miskatonic_mandatory_reading | 最好不知道的事 | Things Best Not Known | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university | miskatonic_psychological_profiling | 这太疯狂了... | That's So Crazy... | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university | miskatonic_those_meddling_kids | 这些多管闲事的小鬼 | Those Meddling Kids | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university | miskatonic_field_trip | 实地考察 | Field Trip | action | 2 | 待补审 |  |  |  |  |
| 基地 | miskatonic_university | base_the_asylum | 庇护所 | The Asylum | base | 1 | 待补审 |  |  |  |  |
| 基地 | miskatonic_university | base_miskatonic_university_base | 米斯卡塔尼克大学 | Miskatonic University | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | madness | special_madness | 疯狂 | Madness | action | 30 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein | frankenstein_igor | 科学小怪蛋 | Igor | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein | frankenstein_lab_assistant | 实验室助手 | Lab Assistant | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein | frankenstein_the_monster | 怪物 | The Monster | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein | frankenstein_herr_doktor | 黑尔博士 | Herr Doktor | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein | frankenstein_german_engineering | 德国工程学 | German Engineering | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein | frankenstein_jolt | 震撼 | Jolt | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein | frankenstein_grave_situation | 死亡境地 | Grave Situation | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein | frankenstein_its_alive | 它活过来了！ | IT'S ALIVE! | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein | frankenstein_angry_mob | 愤怒的民众 | Angry Mob | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein | frankenstein_body_shop | 尸体商店 | Body Shop | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein | frankenstein_uberserum | 身体改造 | Überserum | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein | frankenstein_blitzed | 闪电攻击 | Blitzed | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein | frankenstein_the_bride | The Bride |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | frankenstein | base_laboratorium | 实验工坊 | Laboratorium | base | 1 | 待补审 |  |  |  |  |
| 基地 | frankenstein | base_golem_schloss | 魔像城堡 | Golem Schloß | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein_pod | frankenstein_igor_pod | 科学小怪蛋 | Igor | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein_pod | frankenstein_lab_assistant_pod | 实验室助手 | Lab Assistant | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein_pod | frankenstein_the_monster_pod | 怪物 | The Monster | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein_pod | frankenstein_herr_doktor_pod | 黑尔博士 | Herr Doktor | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein_pod | frankenstein_german_engineering_pod | 德国工程学 | German Engineering | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein_pod | frankenstein_jolt_pod | 震撼 | Jolt | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein_pod | frankenstein_grave_situation_pod | 死亡境地 | Grave Situation | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein_pod | frankenstein_its_alive_pod | 它活过来了！ | IT'S ALIVE! | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein_pod | frankenstein_angry_mob_pod | 愤怒的民众 | Angry Mob | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein_pod | frankenstein_body_shop_pod | 尸体商店 | Body Shop | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein_pod | frankenstein_uberserum_pod | 身体改造 | Überserum | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | frankenstein_pod | frankenstein_blitzed_pod | 闪电攻击 | Blitzed | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | werewolves | werewolf_howler | 咆哮者 | Howler | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | werewolves | werewolf_teenage_wolf | 青年狼人 | Teenage Wolf | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | werewolves | werewolf_loup_garou | 狼人 | Loup-Garou | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | werewolves | werewolf_pack_alpha | 阿尔法狼群 | Pack Alpha | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | werewolves | werewolf_full_moon | 满月 | Full Moon | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | werewolves | werewolf_frenzy | 狂怒 | Frenzy | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | werewolves | werewolf_marking_territory | 制造恐慌 | Marking Territory | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | werewolves | werewolf_chew_toy | 咀嚼玩具 | Chew Toy | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | werewolves | werewolf_leader_of_the_pack | 狼群领袖 | Leader of the Pack | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | werewolves | werewolf_unstoppable | 势不可挡 | Unstoppable | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | werewolves | werewolf_let_the_dog_out | 关门放狗 | Let the Dog Out | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | werewolves | werewolf_moontouched | 月之触 | Moontouched | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | werewolves | werewolves_great_wolf_spirit | 巨狼之灵 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | werewolves | base_moot_site | 集会场 | Moot Site | base | 1 | 待补审 |  |  |  |  |
| 基地 | werewolves | base_standing_stones | 巨石阵 | Standing Stones | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | werewolves_pod | werewolf_howler_pod | 咆哮者 | Howler | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | werewolves_pod | werewolf_teenage_wolf_pod | 青年狼人 | Teenage Wolf | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | werewolves_pod | werewolf_loup_garou_pod | 狼人 | Loup-Garou | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | werewolves_pod | werewolf_pack_alpha_pod | 阿尔法狼群 | Pack Alpha | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | werewolves_pod | werewolf_full_moon_pod | 满月 | Full Moon | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | werewolves_pod | werewolf_frenzy_pod | 狂怒 | Frenzy | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | werewolves_pod | werewolf_marking_territory_pod | 制造恐慌 | Marking Territory | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | werewolves_pod | werewolf_chew_toy_pod | 咀嚼玩具 | Chew Toy | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | werewolves_pod | werewolf_leader_of_the_pack_pod | 狼群领袖 | Leader of the Pack | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | werewolves_pod | werewolf_unstoppable_pod | 势不可挡 | Unstoppable | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | werewolves_pod | werewolf_let_the_dog_out_pod | 关门放狗 | Let the Dog Out | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | werewolves_pod | werewolf_moontouched_pod | 月之触 | Moontouched | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vampires | vampire_fledgling_vampire | 新生吸血鬼 | Fledgling Vampire | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | vampires | vampire_heavy_drinker | 渴血鬼 | Heavy Drinker | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | vampires | vampire_nightstalker | 夜行者 | Nightstalker | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | vampires | vampire_the_count | 吸血鬼伯爵 | The Count | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | vampires | vampire_dinner_date | 晚餐约会 | Dinner Date | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | vampires | vampire_big_gulp | 一大口 | Big Gulp | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vampires | vampire_opportunist | 投机主义 | Opportunist | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vampires | vampire_mad_monster_party | 疯狂怪物派对 | Mad Monster Party | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vampires | vampire_cull_the_weak | 剔除弱者 | Cull the Weak | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vampires | vampire_buffet | 自助餐 | Buffet | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vampires | vampire_crack_of_dusk | 破晓 | Crack of Dusk | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | vampires | vampire_summon_wolves | 召唤狼群 | Summon Wolves | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vampires | vampires_ancient_lord | 鲜血领主 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | vampires | base_castle_blood | 血堡 | Castle Blood | base | 1 | 待补审 |  |  |  |  |
| 基地 | vampires | base_crypt | 地窖 | Crypt | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | vampires_pod | vampire_the_count_pod | 吸血鬼伯爵 | The Count | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | vampires_pod | vampire_nightstalker_pod | 夜行者 | Nightstalker | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | vampires_pod | vampire_heavy_drinker_pod | 海量酒鬼 | Heavy Drinker | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | vampires_pod | vampire_fledgling_vampire_pod | 新生吸血鬼 | Fledgling Vampire | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | vampires_pod | vampire_wolf_pact_pod | 狼之契约 | Wolf Pact | fusion | 2 | 待补审 |  |  |  |  |
| 卡牌 | vampires_pod | vampire_big_gulp_pod | 一大口 | Big Gulp | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vampires_pod | vampire_buffet_pod | 自助餐 | Buffet | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vampires_pod | vampire_crack_of_dusk_pod | 破晓 | Crack of Dusk | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | vampires_pod | vampire_cull_the_weak_pod | 剔除弱者 | Cull The Weak | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vampires_pod | vampire_dinner_date_pod | 晚餐约会 | Dinner Date | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | vampires_pod | vampire_mad_monster_party_pod | 疯狂怪物派对 | Mad Monster Party | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | vampires_pod | vampire_stakeout_pod | 盯梢 | Stakeout | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants | giant_ant_worker | 工蚁 | Worker | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants | giant_ant_soldier | 兵蚁 | Soldier | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants | giant_ant_drone | 雄蜂 | Drone | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants | giant_ant_killer_queen | 杀手女皇 | Killer Queen | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants | giant_ant_who_wants_to_live_forever | 无人想要永生 | Who Wants to Live Forever? | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants | giant_ant_a_kind_of_magic | 如同魔法 | A Kind of Magic | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants | giant_ant_we_will_rock_you | 我们会摇文你 | We Will Rock You | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants | giant_ant_claim_the_prize | 夺图奖励 | Gimme the Prize | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants | giant_ant_under_pressure | 承受压力 | Under Pressure | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants | giant_ant_headlong | 奔撞 | Headlong | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants | giant_ant_the_show_must_go_on | 好戏还将继续 | The Show Must Go On | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants | giant_ant_we_are_the_champions | 我们乃最强 | We Are the Champions | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants | giant_ants_death_on_six_legs | 六足死神 |  | titan | 1 | 待补审 |  |  |  |  |
| 基地 | giant_ants | base_egg_chamber | 卵室 | Egg Chamber | base | 1 | 待补审 |  |  |  |  |
| 基地 | giant_ants | base_the_hill | 蚁丘 | The Hill | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants_pod | giant_ant_worker_pod | 工蚁 | Worker | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants_pod | giant_ant_soldier_pod | 兵蚁 | Soldier | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants_pod | giant_ant_drone_pod | 雄蜂 | Drone | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants_pod | giant_ant_killer_queen_pod | 杀手女皇 | Killer Queen | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants_pod | giant_ant_who_wants_to_live_forever_pod | 无人想要永生 | Who Wants to Live Forever? | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants_pod | giant_ant_a_kind_of_magic_pod | 如同魔法 | A Kind of Magic | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants_pod | giant_ant_we_will_rock_you_pod | 我们会摇文你 | We Will Rock You | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants_pod | giant_ant_gimme_the_prize_pod | 夺图奖励 | Gimme the Prize | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants_pod | giant_ant_under_pressure_pod | 承受压力 | Under Pressure | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants_pod | giant_ant_headlong_pod | 奔撞 | Headlong | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants_pod | giant_ant_the_show_must_go_on_pod | 好戏还将继续 | The Show Must Go On | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | giant_ants_pod | giant_ant_we_are_the_champions_pod | 我们乃最强 | We Are the Champions | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mermaids | mermaids_siren | 塞壬 | Siren | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | mermaids | mermaids_charmer | 迷人的人 | Charmer | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | mermaids | mermaids_temptress | 诱惑者 | Temptress | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | mermaids | mermaids_mermaid_queen | 人鱼女王 | Mermaid Queen | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | mermaids | mermaids_ultimate_song | 最后的歌声 | Ultimate Song | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mermaids | mermaids_captive_audience | 迷倒观众 | Captive Audience | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | mermaids | mermaids_becalmed_shores | 安静的海岸 | Becalmed Shores | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mermaids | mermaids_siren_song | 塞壬的歌声 | Siren Song | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mermaids | mermaids_toll_bay | 死亡海湾 | Toll Bay | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mermaids | mermaids_shipwreck_cove | 沉船湾 | Shipwreck Cove | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mermaids | mermaids_charmed | 魅惑 | Charmed | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | mermaids | mermaids_desert_island | 无人岛 | Desert Island | action | 1 | 待补审 |  |  |  |  |
| 基地 | mermaids | base_mermaid_pool | 人鱼水池 | Mermaid Pool | base | 1 | 待补审 |  |  |  |  |
| 基地 | mermaids | base_mermaid_reef | 人鱼暗礁 | Mermaid Reef | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | mermaids_pod | mermaids_charmed_pod | 魅惑 (POD) | Charmed | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | mermaids_pod | mermaids_desert_island_pod | 无人岛 (POD) | Desert Island | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mermaids_pod | mermaids_shipwreck_cove_pod | 沉船湾 (POD) | Shipwreck Cove | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mermaids_pod | mermaids_toll_bay_pod | 死亡海湾 (POD) | Toll Bay | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mermaids_pod | mermaids_siren_song_pod | 塞壬的歌声 (POD) | Siren Song | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mermaids_pod | mermaids_becalmed_shores_pod | 安静的海岸 (POD) | Becalmed Shores | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mermaids_pod | mermaids_captive_audience_pod | 迷倒观众 (POD) | Captive Audience | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | mermaids_pod | mermaids_ultimate_song_pod | 最后的歌声 (POD) | Ultimate Song | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | mermaids_pod | mermaids_siren_pod | 塞壬 (POD) | Siren | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | mermaids_pod | mermaids_charmer_pod | 迷人的人 (POD) | Charmer | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | mermaids_pod | mermaids_temptress_pod | 诱惑者 (POD) | Temptress | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | mermaids_pod | mermaids_mermaid_queen_pod | 人鱼女王 (POD) | Mermaid Queen | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | skeletons | skeletons_returned_one | 轮回者 | Returned One | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | skeletons | skeletons_revenant | 复仇者 | Revenant | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | skeletons | skeletons_gravetender | 守墓人 | Gravetender | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | skeletons | skeletons_lord_of_bones | 骸骨之王 | Lord of Bones | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | skeletons | skeletons_gravestones | 墓碑 | Gravestones | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | skeletons | skeletons_burst_forth | 墓地爆发 | Burst Forth | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | skeletons | skeletons_dig_em_up | 他们出来了 | Dig 'em Up | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | skeletons | skeletons_place_em_down | 往下埋 | Place 'em Down | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | skeletons | skeletons_graveyard | 墓园 | Graveyard | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | skeletons | skeletons_hearse_fleet | 灵车队伍 | Hearse Fleet | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | skeletons | skeletons_spooky_scary | 诡异。可怕。 | Spooky, Scary... | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | skeletons | skeletons_grave_goods | 殉葬品 | Grave Goods | action | 2 | 待补审 |  |  |  |  |
| 基地 | skeletons | base_boneyard | 埋骨地 | Boneyard | base | 1 | 待补审 |  |  |  |  |
| 基地 | skeletons | base_ossuary | 藏骨堂 | Ossuary | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | skeletons_pod | skeletons_spooky_scary_pod | 诡异。可怕。 | Spooky, Scary... | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | skeletons_pod | skeletons_grave_goods_pod | 殉葬品 | Grave Goods | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | skeletons_pod | skeletons_place_em_down_pod | 往下埋 | Place 'em Down | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | skeletons_pod | skeletons_graveyard_pod | 墓园 | Graveyard | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | skeletons_pod | skeletons_hearse_fleet_pod | 灵车队伍 | Hearse Fleet | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | skeletons_pod | skeletons_gravestones_pod | 墓碑 | Gravestones | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | skeletons_pod | skeletons_burst_forth_pod | 墓地爆发 | Burst Forth | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | skeletons_pod | skeletons_dig_em_up_pod | 他们出来了 | Dig 'em Up | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | skeletons_pod | skeletons_returned_one_pod | 轮回者 | Returned One | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | skeletons_pod | skeletons_revenant_pod | 复仇者 | Revenant | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | skeletons_pod | skeletons_gravetender_pod | 守墓人 | Gravetender | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | skeletons_pod | skeletons_lord_of_bones_pod | 骸骨之王 | Lord of Bones | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_sheriff | 警长 | Sheriff | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_aramis | 阿拉密斯 | Aramis | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_stoneford | 斯坦福 | Stoneford | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_akye_the_turtle | 阿克耶海龟 | Akye the Turtle | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_diva | 女主角 | Diva | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_shield_maiden | 盾牌少女 | Shield Maiden | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_calicoin | 金币猫 | Calicoin | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_mummy | 木乃伊 | Mummy | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_rainbow_girl | 彩虹女孩 | Rainbow Girl | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_samurai_chan | 武士 陈 | Samurai-Chan | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_bewitched | 着魔 | Bewitched | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_eh | 嗯？ | Eh? | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_fast_as_lightning | 快如闪电 | Fast as Lightning | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_fighting_spirit_prize | 战斗精神奖 | Fighting Spirit Prize | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_high_speed_chase | 高速追逐 | High-Speed Chase | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_its_blitzin_time | 现在是闪电时间！ | It's Blitzin' Time! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_kaiju_conflict | 怪兽冲击 | Kaiju Conflict | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_mouse_bird_and_sausage | 老鼠、鸟和香肠 | Mouse, Bird and Sausage | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_shark_tattoo | 鲨鱼纹身 | Shark Tattoo | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | world_champs | world_champs_smart_set_up | 聪明Set-Up | Smart Set-Up | action | 1 | 待补审 |  |  |  |  |
| 基地 | world_champs | base_arena | 竞技场 | Arena | base | 1 | 待补审 |  |  |  |  |
| 基地 | world_champs | base_hall_of_fame | 名人堂 | Hall of Fame | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | sheep | sheep_flock | 羊群 | Flock | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | sheep | sheep_black_sheep | 黑色牧羊 | Black Sheep | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | sheep | sheep_ram | 公羊 | Ram | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | sheep | sheep_little_bo_peep | 小小牧羊女 | Little Bo Peep | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | sheep | sheep_counting_sheep | 数羊 | Counting Sheep | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sheep | sheep_hello_dolly | 你好，多莉！ | Hello, Dolly! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sheep | sheep_to_follow_or_not | 是不是要跟着？ | To Follow, or Not? | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | sheep | sheep_on_the_lamb | 一块羊肉 | On the Lamb | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sheep | sheep_shearing | 剪羊毛 | Shearing | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sheep | sheep_wood_for_sheep | 木材换羊 | Wood for Sheep | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | sheep | sheep_ewe_shall_pass | 母羊放行 | Ewe Shall Pass | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | sheep | sheep_in_sheeps_clothing | 绵羊装 | In Sheep's Clothing | action | 1 | 待补审 |  |  |  |  |
| 基地 | sheep | base_the_pasture | 牧场 | The Pasture | base | 1 | 待补审 |  |  |  |  |
| 基地 | sheep | base_sheep_shrine | 绵羊神社 | Sheep Shrine | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_gelf | 基因工程生命体 | G.E.L.F. | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_granny | 老奶奶 | Granny | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_king_rex | 霸王龙国王 | King Rex | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_ensign | 少尉 | Ensign | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_puck | 小精灵 | Puck | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_lab_assistant | 实验室助理 | Lab Assistant | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_imperial_dragon | 帝国龙 | Imperial Dragon | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_sprout | 幼苗 | Sprout | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_fan | 仰慕者 | Fan | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_servitor_of_cthulhu | 克苏鲁仆从 | Servitor of Cthulhu | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_square_deal | 公正待遇 | Square Deal | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_favor_of_dionysus | 狄俄尼索斯的青睐 | Favor of Dionysus | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_seeing_stars | 看星星 | Seeing Stars | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_begin_the_summoning | 开始召唤 | Begin the Summoning | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_ghostly_arrival | 幽灵般的到来 | Ghostly Arrival | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_friendship_power | 友情的力量 | Friendship Power | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_non_infinite_loop | 非无穷循环 | Non-Infinite Loop | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_full_moon | 满月 | Full Moon | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_its_astounding | 令人惊叹 | It's Astounding | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars | all_stars_prepare_for_battle | 准备战斗 | Prepare for Battle | action | 1 | 待补审 |  |  |  |  |
| 基地 | all_stars | base_locker_room | 更衣室 | Locker Room | base | 1 | 待补审 |  |  |  |  |
| 基地 | all_stars | base_stadium | 体育场 | Stadium | base | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_seeing_stars_pod | 手里剑 | Seeing Stars | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_begin_the_summoning_pod | 开始召唤 | Begin the Summoning | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_its_astounding_pod | 真是惊人 | It's Astounding | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_full_moon_pod | 满月 | Full Moon | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_non_infinite_loop_pod | 非无限循环 | Non-Infinite Loop | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_friendship_power_pod | 友谊之力 | Friendship Power | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_ghostly_arrival_pod | 幽灵抵达 | Ghostly Arrival | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_square_deal_pod | 公平交易 | Square Deal | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_favor_of_dionysus_pod | 狄俄尼索斯的恩惠 | Favor of Dionysus | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_prepare_for_battle_pod | 准备战斗 | Prepare for Battle | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_servitor_of_cthulhu_pod | 克苏鲁仆从 | Servitor of Cthulhu | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_fan_pod | 粉丝 | Fan | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_sprout_pod | 萌芽 | Sprout | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_ensign_pod | 少尉 | Ensign | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_puck_pod | 帕克 | Puck | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_lab_assistant_pod | 实验室助手 | Lab Assistant | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_imperial_dragon_pod | 帝王龙 | Imperial Dragon | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_gelf_pod | G.E.L.F. | G.E.L.F. | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_granny_pod | 老奶奶 | Granny | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | all_stars_pod | all_stars_king_rex_pod | 雷克斯王 | King Rex | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | superheroes | superheroes_awesome_guy | 超赞男 | Awesome Guy | minion | 1 | 补审完成 | cards/longzu 第 12 格（从 0 开始）持续：其他玩家不能消灭你在这里的随从。 | `superheroesAwesomeGuyProtection` | `abilities/superheroes.test.ts:970` 超赞男会让其他玩家的真实消灭行动无法选择同基地己方受保护随从 | 已补双语规则文字，领域测试通过。 |
| 卡牌 | superheroes | superheroes_mild_mannered_citizen | 温和市民 | Mild Mannered Citizen | minion | 5 | 补审完成 | cards/longzu 第 13 格（从 0 开始）持续：你的回合开始时，你可以消灭本随从，从牌库搜寻一个力量 5 或更高的随从，将其作为额外随从打出到这里，然后洗牌。 | `superheroesMildManneredCitizenTrigger` | `abilities/superheroes.test.ts:870` 温和市民会在你的回合开始时可自毁，并把牌库中力量 5+ 的随从额外打到这里 | 已补双语规则文字，领域测试通过。 |
| 卡牌 | superheroes | superheroes_mind_lady | 心灵女士 | Mind Lady | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | superheroes | superheroes_captain_amazing | 惊奇队长 | Captain Amazing | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | superheroes | superheroes_the_burst | 爆发 | The Burst | minion | 1 | 补审完成 | cards/longzu 第 18 格（从 0 开始）持续：一个随从打出到一个基地后，你可以将本随从移动到该基地。 | `superheroesTheBurstTrigger` | `abilities/superheroes.test.ts:721` 爆发会在别的基地打出随从后让其控制者可把爆发移动过去 | 已补双语规则文字，领域测试通过。 |
| 卡牌 | superheroes | superheroes_not_really_dead | 并没真死 | Not Really Dead | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | superheroes | superheroes_justice_friends | 正义伙伴 | Justice Friends | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | superheroes | superheroes_golden_age | 黄金时代 | Golden Age | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | superheroes | superheroes_sidekick | 助手 | Sidekick | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | superheroes | superheroes_expanded_power | 强化能力 | Expanded Power | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | superheroes | superheroes_radioactive_exposure | 放射暴露 | Radioactive Exposure | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | superheroes | superheroes_secret_base | 秘密基地 | Secret Base | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | superheroes | superheroes_my_only_weakness | 我唯一的弱点 | My Only Weakness! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | superheroes | superheroes_the_everything_glove | 全能手套 | The Everything Glove | titan | 1 | 待补审 |  |  |  |  |
| 基地 | superheroes | base_converted_cave | 改造洞穴 | Converted Cave | base | 1 | 补审完成 | base/shayu 第 7 格（从 0 开始）这里力量 2 或更低的随从只能被其控制者消灭。 | `superheroesConvertedCaveProtection` | `abilities/superheroes.test.ts:1057` 改造洞穴会保护这里力量 2 或以下的随从不被非控制者消灭 | 已补双语规则文字，领域测试通过。 |
| 基地 | superheroes | base_crystal_fortress | 水晶堡垒 | Crystal Fortress | base | 1 | 补审完成 | base/shayu 第 10 格（从 0 开始）你打出一个随从到这里后，你可以将弃牌堆中的一个随从放到你的牌库底。 | `baseAbilities_expansion.ts:870,1752` | `abilities/superheroes.test.ts:609` 水晶堡垒会在你打出随从后让你可把弃牌堆中的一个随从放到牌库底 | 已补双语规则文字，领域测试通过。 |
| 卡牌 | superheroes_pod | superheroes_not_really_dead_pod | 并没真死 | Not Really Dead | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | superheroes_pod | superheroes_justice_friends_pod | 正义伙伴 | Justice Friends | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | superheroes_pod | superheroes_my_only_weakness_pod | 我唯一的弱点 | My Only Weakness! | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | superheroes_pod | superheroes_golden_age_pod | 黄金时代 | Golden Age | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | superheroes_pod | superheroes_secret_base_pod | 秘密基地 | Secret Base | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | superheroes_pod | superheroes_radioactive_exposure_pod | 放射暴露 | Radioactive Exposure | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | superheroes_pod | superheroes_expanded_power_pod | 强化能力 | Expanded Power | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | superheroes_pod | superheroes_sidekick_pod | 助手 | Sidekick | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | superheroes_pod | superheroes_mild_mannered_citizen_pod | 温和市民 | Mild Mannered Citizen | minion | 5 | 待补审 |  |  |  |  |
| 卡牌 | superheroes_pod | superheroes_the_burst_pod | 爆发 | The Burst | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | superheroes_pod | superheroes_captain_amazing_pod | 惊奇队长 | Captain Amazing | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | superheroes_pod | superheroes_mind_lady_pod | 心灵女士 | Mind Lady | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | superheroes_pod | superheroes_awesome_guy_pod | 超赞男 | Awesome Guy | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university_pod | miskatonic_professor_pod | 教授 | Professor | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university_pod | miskatonic_librarian_pod | 图书管理员 | Librarian | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university_pod | miskatonic_psychologist_pod | 心理学家 | Psychologist | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university_pod | miskatonic_researcher_pod | 研究员 | Researcher | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university_pod | miskatonic_jinkies_pod | 金克丝! | Jinkies! | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university_pod | miskatonic_it_just_might_work_pod | 它可能有用 | ...It Just Might Work | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university_pod | miskatonic_old_man_jenkins_pod | 老詹金斯!? | Old Man Jenkins!? | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university_pod | miskatonic_eldritch_gate_pod | 通往超凡的门 | Eldritch Gate | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university_pod | miskatonic_things_best_not_known_pod | 最好不知道的事 | Things Best Not Known | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university_pod | miskatonic_thats_so_crazy_pod | 这太疯狂了... | That's So Crazy... | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university_pod | miskatonic_those_meddling_kids_pod | 这些多管闲事的小鬼 | Those Meddling Kids | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | miskatonic_university_pod | miskatonic_field_trip_pod | 实地考察 | Field Trip | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | ninjas_pod | ninja_master_pod | 忍者大师 | Ninja Master | minion | 1 | 待补审 |  |  |  |  |
| 卡牌 | ninjas_pod | ninja_tiger_assassin_pod | 猛虎刺客 | Tiger Assassin | minion | 2 | 待补审 |  |  |  |  |
| 卡牌 | ninjas_pod | ninja_shinobi_pod | 影舞者 | Shinobi | minion | 3 | 待补审 |  |  |  |  |
| 卡牌 | ninjas_pod | ninja_acolyte_pod | 忍者侍从 | Ninja Acolyte | minion | 4 | 待补审 |  |  |  |  |
| 卡牌 | ninjas_pod | ninja_way_of_deception_pod | 诈术 | Way of Deception | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ninjas_pod | ninja_smoke_bomb_pod | 烟幕弹 | Smoke Bomb | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ninjas_pod | ninja_assassination_pod | 暗杀 | Assassination | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ninjas_pod | ninja_hidden_ninja_pod | 便衣忍者 | Hidden Ninja | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | ninjas_pod | ninja_seeing_stars_pod | 手里剑 | Seeing Stars | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ninjas_pod | ninja_disguise_pod | 伪装 | Disguise | action | 1 | 待补审 |  |  |  |  |
| 卡牌 | ninjas_pod | ninja_infiltrate_pod | 渗透 | Infiltrate | action | 2 | 待补审 |  |  |  |  |
| 卡牌 | ninjas_pod | ninja_poison_pod | 下毒 | Poison | action | 2 | 待补审 |  |  |  |  |
