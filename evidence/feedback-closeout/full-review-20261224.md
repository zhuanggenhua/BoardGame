# Fate 与召唤师战争真人反馈全量复审

> 后续状态：2026-12-24T12:50:10.916Z，用户明确要求结束剩余历史记录后，原4条open已分别写入具体原因并改closed；真实源与镜像19/19回读一致，现为13 resolved、6 closed、0 open。下文保留此前调查阶段的结论与状态时间线，最新收尾见[按用户决定关闭记录](user-requested-close-20261224.md)。

来源：2026-12-24T03:07:47Z 生产 Mongo/SSH；Fate 与召唤师战争游戏标记、全部状态；源端排除外部游戏。原始19条真人 content 已逐条读取，保存在 `temp/feedback-closeout/full-review-20261224/human-originals.json`。原调查阶段授权调查、本地修复、验证与反馈状态收口；用户随后明确要求 Sol 子代理提交部署，同时继续还原现场并加强反馈采集。发布结果按实际批次另行核对。

## 写入前范围

目标是19条原始记录对应的问题；既有规则、合法交互及无关工作树改动保留。复用原游戏配置、领域、UI/传输 owner 和反馈状态写入脚本；不建第二套规则或状态。规则与卡面核对后才改实现；纯历史证据不足项不冒充新修复。

## 新发现的录入合同（先锁后改）

`6a570b6df698bc92be479017` 原文：“命令没消灭目标”。原场景为莫古，卡面源 `public/assets/i18n/zh-CN/summonerwars/hero/mogu/cards.jpg`，运行 WebP 同一图集 slot1，完整卡面已读。

- 牌名：命令；**普通事件，攻击阶段**，费用0；一枚与托恩相同的牌组符号，当前莫古正式映射为 `DECK_SYMBOLS.SPORE`。
- 效果原文：“指定你的召唤师3个区格以内的一个友方士兵为目标。目标可以进行一次额外的攻击。然后将目标消灭。”
- 当前输入 `config/factions/mogu.ts` 错录为 `legendary` 且 `deckSymbols: []`；旧静态测试也把这个错误当期望。事件类型和符号被牌组构建的普通事件张数与符号限制消费，属于同卡真实录入缺陷。
- 本次修正此录入合同；它与“额外攻击后未消灭”的历史消费链分开验证，不把类型/符号修正冒充历史死亡症状的根因。

逐条结论、验证和真实源回读见下文。


## 释放菌袍零张合同补核

对象：`6a583becf698bc92be47a50a`，原文“释放菌子打不出”。目标环境为当前本地规则与真实在线页面；验收是原卡魔力阶段、费用0时，没有可用疫病体也能选择零张并正常弃置事件牌，不创建无候选的死交互。

完整原卡已再次单独裁读：`temp/feedback-closeout/full-review-20261224/release-spores-full-card.png`，来源 `public/assets/i18n/zh-CN/summonerwars/hero/mogu/cards.jpg` slot8，传奇事件、魔力阶段、费用0。原文：“從你的棄牌堆中拿取至多兩張疫病體單位，放置到你的召喚師相鄰的區格。”

二版原始规则书第18页术语原文：`UP TO: Up to includes 0.` [PDF镜像](https://cdn.1j1ju.com/medias/d7/25/ba-summoner-wars-second-edition-rulebook.pdf#page=18)。项目现有中文规则md漏了此术语，不能用实现的非零候选门槛代替规则。本轮不采用网页派系二次抄录的召唤阶段描述，阶段以项目完整原卡的魔力阶段为准。

发现校验、UI激活判断与交互创建三处均带非零候选门槛。先补“无弃牌”和“无空位”零张结算反例，再同时修正式消费入口；有候选时保留现有0/1/2选择。旧结案“无候选应禁打”的说法撤销。

## 逐条复审记录

初始19条均为历史终态（13 resolved、6 closed，原开放数0），本轮仍逐条重新核对，先恢复5条待调查；后续从同局权威归档补齐其中1条的施放前后态，按规则合法关闭。真实源与镜像已于 2026-12-24T07:23:00.220Z 逐ID回读一致：13 resolved、2 closed、4 open、0 in_progress。本轮新完成规则代码修复2条，其余11条 resolved 是既有修复的独立复核，不冒充本轮新修。首批规则/UI修复已按133eb9867上线，服务器和OTA802已核对；反馈采集批已按a82bfd6c8d上线服务器和Android stable OTA 803，完整验证见续查报告。

原始content全文见 `temp/feedback-closeout/full-review-20261224/human-originals.json`；仅图片原文的二进制内容保留在原始导出，以下列独立原图而不重复base64。

### 1. 69d0d5bfccdbf2785a55af79

反馈原文：

> 召唤师战争开房间自动进ai

效果原文不适用，原因与替代真相源见下一行。

来源与消费映射：卡面不适用；房间 setupData.seatControllers 和在线AI席位识别为真相源。

发现的问题：在线席位识别曾错误继承本地模式的默认AI偏好，开房没有配置AI也会创建AI。

处理方式 / 修复结果：现有修复只读取在线房间明确配置的席位控制器；在线未配置AI时保持真人席位。此次18个在线席位相关回归通过，没有再改游戏规则。

验证：`temp/feedback-seats-log-20261224.log`。

证据：`evidence/feedback-69d0d5bfccdbf2785a55af79-closeout-2026-04-05.md`；`evidence/feedback-closeout/full-review-20261224.md`。

状态：原 resolved → 真实源回读 resolved。

### 2. 69db182809efdb7249bd536d

反馈原文：

> 反复在单位（例如冰霜法师）攻击后出现”游戏加载失败“提示并且重新加载页面，导致游戏无法正常推进

效果描述原文 / 卡面数值：

> 本单位相邻每有一个友方建筑，则获得战力+1。

来源与消费映射：冰霜法师完整卡面：public/assets/i18n/zh-CN/summonerwars/hero/frost/compressed/cards.webp slot0；正式骰子与日志UI为本问题消费源。

发现的问题：旧结案把骰子日志渲染缺少数据保护列为“根因倾向”，没有原始报错堆栈，也没有证明该玩家错误由此导致。

处理方式 / 修复结果：保留已存在的日志数据校验；本轮从原撤回点进入移动→建造→攻击，实际点击冰霜法师攻击并显示骰子、关闭后继续操作，未见页面错误。当前仍无法重现历史“游戏加载失败”，不把未复现当作修复，恢复待处理。

未解决的现实后果、直接证据与最小补证：缺少原始“游戏加载失败”的错误堆栈和当次失败请求/资源。当前原撤回点实际攻击成功，不能反推出旧崩溃根因。最小补证是发生错误时的诊断包（含堆栈与失败时序），已有附件不含该信息。

验证：`temp/feedback-sw-acceptance-final-20261224.log`；`temp/feedback-closeout/full-review-20261224/probes/69db182809efdb7249bd536d/summary.json`。

证据：`temp/feedback-closeout/full-review-20261224/probes/69db182809efdb7249bd536d/summary.json`；`evidence/feedback-closeout/full-review-20261224.md`。

状态：原 resolved → 真实源回读 open。

### 3. 69e2315bfa0a796a40c9e05c

反馈原文：

> ai召唤阶段被强制跳过

效果原文不适用，原因与替代真相源见下一行。

来源与消费映射：卡面不适用；正式召唤阶段、在线权威状态和AI调度器。

发现的问题：历史根因是AI席位仍停留上一拍抽牌阶段时，8秒保护分支把真实召唤阶段直接跳过；历史修复却被标成关闭。

处理方式 / 修复结果：历史浏览器AI执行器的旧状态保护分支曾跳过真实召唤。当前在线AI已经由服务端权威执行，浏览器旧副本只供观察，不再负责跳阶段。本轮重写过时的8秒浏览器计时验收：让观察副本维持draw，正式AI席位仍在合法召唤态，确认服务端实际发出UNIT_SUMMONED、新单位实例落盘并在页面可见。保留已修复结论，不把真实缺陷归为无须修复。

验证：`temp/feedback-sw-ai-authority-final-20261224.log`。

证据：`evidence/feedback-closeout/lane-hc-closeout-2026-04-22.md`；`evidence/feedback-closeout/full-review-20261224.md`。

状态：原 closed → 真实源回读 resolved。

### 4. 69ec24919087da2a55c91021

反馈原文：

> 祖灵法师先给队友加了能量，然后又弹出只能充能自身给自己再次充能，问题很严重

效果描述原文 / 卡面数值：

> 在本单位移动之后，将其充能，或者消耗1点充能以将其3个区格以内的一个友方单位充能。

来源与消费映射：祖灵法师完整卡面：public/assets/i18n/zh-CN/summonerwars/hero/barbaric/compressed/cards.webp slot1；barbaric.ts→spirit_bond→移动后正式交互。

发现的问题：祖灵交流的充能分支曾重复触发，转移充能后又继续要求自身充能。

处理方式 / 修复结果：当前移动后只创建一个祖灵交流选择，转移和自身充能共用同次能力使用记录。本轮野蛮人61项回归通过，保留单次结算修复。

验证：`temp/feedback-current-regression-20261224.log`。

证据：`src/games/summonerwars/__tests__/abilities-barbaric.test.ts`；`evidence/feedback-closeout/full-review-20261224.md`。

状态：原 resolved → 真实源回读 resolved。

### 5. 6a00549bd5153682969e59d3

反馈原文：

> 维京人地图，长舟，放置随从报错，提示命令执行异常

效果描述原文 / 卡面数值：

> 玩家每回合首次打出随从至此后时，可以展示另一位玩家牌库顶的牌。

来源与消费映射：德拉卡尔号完整卡面：temp/feedback-closeout/full-review-20261224/drakkar-full-card.png；官方中文base/aiji_base图集slot6，与atlasCatalog.ts BASE5及base_drakkar映射一致。此处只裁定合法打随从不应抛异常，不改相邻阈值语义。

发现的问题：历史误标为召唤师战争；此前用户已澄清为大杀四方。长舟是德拉卡尔号基地，合法打随从曾被不完整的效果合同声明拦截。

处理方式 / 修复结果：按真实游戏和基地复审，保留旧合同移除后的正式触发链；本轮德拉卡尔号4项回归通过。没有把它归到召唤师召唤格或修改无关规则。

验证：`temp/feedback-drakkar-current-20261224.log`。

证据：`evidence/transport-command-error-full-chain-fix-2026-05-10.md`；`evidence/feedback-closeout/full-review-20261224.md`。

状态：原 resolved → 真实源回读 resolved。

### 6. 6a51a1ee9bf1b4b7b2af77b6

反馈原文：

> ai卡死

效果描述原文 / 卡面数值：

> 在本单位攻击一个友方士兵或英雄之前，你可以从你的手牌弃除一张卡牌。

来源与消费映射：圣殿牧师完整卡面：public/assets/i18n/zh-CN/summonerwars/hero/paladin/compressed/cards.webp slot1；systems.ts攻击前healing目标条件与execute.ts治疗分支。

发现的问题：圣殿牧师攻击敌人曾错误进入只能用于友方目标的治疗弃牌交互，导致AI无法继续。

处理方式 / 修复结果：保留攻击前治疗只适用于友方士兵/英雄的条件。原快照的真人点击链验证实际攻击骰子和继续操作；独立原快照在线AI链确认牧师确实发出UNIT_ATTACKED、未创建治疗交互，随后交还真人回合。两种验证分别覆盖规则/UI与AI调度，治疗规则4项回归亦通过。

验证：`temp/feedback-sw-acceptance-final-20261224.log`；`temp/feedback-sw-ai-authority-final-20261224.log`；`temp/feedback-closeout/full-review-20261224/probes/6a51a1ee9bf1b4b7b2af77b6/ai-summary.json`。

证据：`temp/feedback-closeout/full-review-20261224/probes/6a51a1ee9bf1b4b7b2af77b6/summary.json`；`evidence/feedback-closeout/full-review-20261224.md`。

状态：原 resolved → 真实源回读 resolved。

### 7. 6a51fe4368db3420d35cf69f

反馈原文：

> 召唤师骰子攻击出错

效果原文不适用，原因与替代真相源见下一行。

来源与消费映射：卡面不适用；本反馈是日志事件分类错误，真相源为正式UNIT_ATTACKED与抽牌事件，不修改攻击规则。

发现的问题：派生的抽牌事件曾被误格式化成没有攻击者与骰子的空攻击记录。

处理方式 / 修复结果：保留按UNIT_ATTACKED事实生成攻击日志的修复，派生抽牌不再产生空攻击行。本轮actionLog相关13项回归通过。

验证：`temp/feedback-current-regression-20261224.log`。

证据：`src/games/summonerwars/__tests__/actionLogFormat.test.ts`；`evidence/feedback-closeout/full-review-20261224.md`。

状态：原 resolved → 真实源回读 resolved。

### 8. 6a531cf07c3e610056ff5f5b

反馈原文：

> 召唤师攻击时会触发技能 但技能触发后攻击会消失 没有攻击判定环节

效果描述原文 / 卡面数值：

> 在本单位攻击一个敌方单位之后，如果战场上有一个或更多友方城塞单位，则你可以从你的弃牌堆中拿取一张城塞单位，展示并且加入你的手牌。

来源与消费映射：瑟拉完整卡面：public/assets/i18n/zh-CN/summonerwars/hero/paladin/compressed/hero.webp slot0；fortress_power→正式弃牌选择；Board/useGameEvents骰子状态消费。

发现的问题：攻击后城塞之力等交互曾导致骰子结果被提前关闭，玩家看不到攻击判定。

处理方式 / 修复结果：保留骰子展示与后续城塞之力选择分别消费的既有修复。原包是攻击后态，无撤回点，且旧版城塞卡缺少当前正式citadel标签；本轮以同一瑟拉、目标位置和弃牌候选建立合法前态，使用当前正式卡牌定义，重置该次攻击/使用记录与旧选中态，仅验证消费链，明确不冒充原始攻击前态。

验证：`temp/feedback-sw-acceptance-final-20261224.log`；`temp/feedback-closeout/full-review-20261224/probes/6a531cf07c3e610056ff5f5b/summary.json`。

证据：`src/games/summonerwars/ui/useGameEvents.ts`；`evidence/feedback-closeout/full-review-20261224.md`。

状态：原 resolved → 真实源回读 resolved。

### 9. 6a536b497c3e610056ff623f

反馈原文：

> 攻击动画好卡，卡到整个画面都动不了。

效果原文不适用，原因与替代真相源见下一行。

来源与消费映射：卡面不适用；问题是性能和输入响应，真相源为原设备、完整特效实际分支与帧/长任务采样。

发现的问题：旧关闭理由仅指出存在低成本特效选项，不能证明“整个画面都动不了”已修复。原设备是Android16 Realme RMX5071 WebView Chrome138，附件没有当时帧耗时和性能剖析。

处理方式 / 修复结果：先前800×360桌面原快照实际攻击采样31帧、P95 100ms、最大183.4ms，未覆盖原设备。后续DPR3/触控/CPU6倍压力三次合法前态重注入并实际攻击、推进魔力阶段，开发模式P95约1183/967/983ms且剖析受jsxDEV和截图影响。再用当前生产dist JS/CSS、完整特效、无采样期截图重复两组各三次攻击，均能实际推进；第二组独立runtime的P95约533/383/317ms、最大600/417/367ms，jsxDEV采样0。最长长帧598ms，React公开构建入口脚本502ms，其中强制布局143ms，保留源字符位置184070和CPU剖析；measureScroll/getPropertyValue为当前压力样本线索，不能等同原手机根因。不降特效，不把未冻结或压力指标称为已修复，保持开放。

未解决的现实后果、直接证据与最小补证：原Android16 Realme RMX5071 WebView Chrome138故障时性能剖析、输入响应时序未保留；生产构建的桌面CPU6倍/触控模拟已取得脚本与布局线索，仍不等于原硬件持续冻结。最小补证是在原设备生产完整特效下对齐帧/长任务、输入与脚本位置，再以CPU调用链区分渲染提交、强制布局和特效耗时。本轮正式反馈已接通帧/长任务及公开构建位置存储；143ms强制布局与完整CPU调用链是本地补充剖析，未宣称新增正式反馈字段包含这两个子项。

验证：`temp/feedback-sw-acceptance-final-20261224.log`；`temp/feedback-closeout/full-review-20261224/probes/6a536b497c3e610056ff623f/summary.json`；`temp/feedback-original-continuation-final-20261224.log`；`temp/feedback-production-mobile-probe-20261224.log`；`temp/feedback-production-mobile-probe-r2-20261224.log`。

证据：`temp/feedback-closeout/full-review-20261224/probes/6a536b497c3e610056ff623f/summary.json`；`evidence/feedback-closeout/full-review-20261224.md`；`temp/feedback-closeout/full-review-20261224/production-probes/6a536b497c3e610056ff623f/production-summary.json`；`temp/feedback-closeout/full-review-20261224/production-probes-r2/6a536b497c3e610056ff623f/production-summary.json`。

状态：原 closed → 真实源回读 open。

### 10. 6a55a4c8f48e169cd48103cc

反馈原文：

> 魔力费用显示出错 怪物召唤不出

效果描述原文 / 卡面数值：

> 托恩费用6；鲜血萨满费用1。

来源与消费映射：public/assets/i18n/zh-CN/summonerwars/hero/mogu/cards.jpg slot0/6完整卡面数值；config/factions/mogu.ts→召唤校验→正式配置审查adapter。

发现的问题：莫古卡牌费用曾错录，影响显示和可召唤性。

处理方式 / 修复结果：完整卡图复核费用并对照正式构筑及召唤消费：托恩6、鲜血萨满1，保留现有录入修正；本轮莫古30项回归通过。

验证：`temp/feedback-domain-ai-final-20261224.log`；`temp/feedback-closeout/full-review-20261224/config-source-consumption.json`。

证据：`evidence/summonerwars/summonerwars-mogu-reentry-audit-2026-07-14.md`；`evidence/feedback-closeout/full-review-20261224.md`。

状态：原 resolved → 真实源回读 resolved。

### 11. 6a55df19f48e169cd4810561

反馈原文：

> 鲜血萨满魔力值出错  需要3魔力才能打出

效果描述原文 / 卡面数值：

> 鲜血萨满费用1。

来源与消费映射：public/assets/i18n/zh-CN/summonerwars/hero/mogu/cards.jpg slot6完整卡面；COMMON_UNITS_MOGU的cost及召唤校验。

发现的问题：鲜血萨满费用曾由1错录成3，旧反馈甚至曾用错误数值作为关闭理由。

处理方式 / 修复结果：再次独立核对该卡费用为1，保留正式配置费用修正；低魔力召唤及移动后充能链当前回归通过，费用显示和召唤校验读取同一配置。

验证：`temp/feedback-domain-ai-final-20261224.log`；`temp/feedback-closeout/full-review-20261224/config-source-consumption.json`。

证据：`evidence/summonerwars/summonerwars-mogu-reentry-audit-2026-07-14.md`；`evidence/feedback-closeout/full-review-20261224.md`。

状态：原 resolved → 真实源回读 resolved。

### 12. 6a570b6df698bc92be479017

反馈原文：

> 命令没消灭目标

效果描述原文 / 卡面数值：

> 指定你的召唤师3个区格以内的一个友方士兵为目标。目标可以进行一次额外的攻击。然后将目标消灭。

来源与消费映射：public/assets/i18n/zh-CN/summonerwars/hero/mogu/cards.jpg slot1完整卡面；规则书后续效果立即结算条款；config→eventCards→EXTRA_ATTACK_GRANTED→正式交互→DECLARE_ATTACK或消灭→共享死亡后处理。

发现的问题：新确认的漏分支：只在普通攻击后消灭目标，放弃额外攻击可以让目标继续存活；治疗攻击也会提前退出。另发现命令类型和符号错录。

处理方式 / 修复结果：本轮新修：选定单位后立即进入额外攻击或放弃选择；无可攻击目标和放弃均立即消灭；普通攻击、治疗攻击、等待掷骰恢复后均消灭，并共享完整死亡后处理。等待掷骰禁止取消，防止遗留未完成攻击。命令按原卡改为普通事件并补孢子符号。5个即时结算合同覆盖上述分支和死亡连锁，真实页面攻击/放弃两链已验证。

验证：`temp/feedback-domain-ai-final-20261224.log`；`temp/feedback-sw-acceptance-final-20261224.log`。

证据：`src/games/summonerwars/__tests__/mogu-command-resolution.test.ts`；`evidence/feedback-closeout/full-review-20261224.md`。

状态：原 closed → 真实源回读 resolved。

### 13. 6a571f00f698bc92be4791ed

反馈原文：

> 释放菌子的技能错误 只能召唤出一个单位

效果描述原文 / 卡面数值：

> 從你的棄牌堆中拿取至多兩張疫病體單位，放置到你的召喚師相鄰的區格。

来源与消费映射：public/assets/i18n/zh-CN/summonerwars/hero/mogu/cards.jpg slot8完整卡面；正式isMoguSporePlagueBodyCard候选→多选配对与落位。

发现的问题：此前只有事后空弃牌堆不能倒推施放前数量，故恢复开放；本轮补查同局权威归档后，原施放前态直接证明只有1张可用疫病体，召1符合规则。

处理方式 / 修复结果：释放菌袍写的是“從你的棄牌堆中拿取至多兩張疫病體單位，放置到你的召喚師相鄰的區格。”可以拿取的牌必须已经在你的弃牌堆。本次补查该局完整对局归档：你在05:46:10至05:47:05这次施放前，弃牌堆只有1张菌袍疫病体，召唤师旁有3个空位；施放后该牌正确入场，棋盘与提交反馈的现场一致。因此这次召出1个符合卡面，不需要修改成凭空产生第二张。此前仅有施放后快照时，我们重新开放了反馈；现在补齐了施放前后的直接依据。同局后来弃牌中有3张时，一次也实际召出了2个。卡面来源：莫古完整卡图cards.jpg slot8；判断依据：同局权威归档176至178条命令，当前正式两张候选页面链亦已复核。

验证：`temp/feedback-closeout/full-review-20261224/spores-archive-inspection.json`；`temp/feedback-spores-archive-inspect-20261224.log`；`temp/feedback-sw-acceptance-followup-20261224.log`。

证据：`temp/feedback-closeout/full-review-20261224/continued-source-supplements.json`；`evidence/feedback-closeout/capture-strengthening-20261224.md`；`evidence/feedback-closeout/full-review-20261224.md`。

状态：原 closed → 真实源回读 closed。

### 14. 6a583becf698bc92be47a50a

反馈原文：

> 释放菌子打不出

效果描述原文 / 卡面数值：

> 從你的棄牌堆中拿取至多兩張疫病體單位，放置到你的召喚師相鄰的區格。另原始二版规则书第18页：“UP TO: Up to includes 0.”

来源与消费映射：完整原卡：public/assets/i18n/zh-CN/summonerwars/hero/mogu/cards.jpg slot8，传奇事件/魔力阶段/0费用；独立裁图 release-spores-full-card.png；规则书 https://cdn.1j1ju.com/medias/d7/25/ba-summoner-wars-second-edition-rulebook.pdf#page=18。

发现的问题：新确认的规则入口错误：把“至多两张”错误加成“至少要有一张可用弃牌且有空位”，因此原快照无疫病体弃牌时打不出；旧处理把禁打当作修复，方向相反。

处理方式 / 修复结果：本轮新修：原卡魔力阶段费用0，至多两张包含0。UI和领域校验允许合法零张施放；无弃牌或无空位时经正式PLAY_EVENT正常弃置事件、零召唤，不留下空交互；有候选时保留0/1/2选择。新增无弃牌/无空位合同及AI边界回归。AI策略不主动选择零收益空施放，人类合法选项仍保留。

验证：`temp/feedback-domain-ai-final-20261224.log`；`temp/feedback-sw-acceptance-final-20261224.log`；`temp/feedback-sw-acceptance-followup-20261224.log`；`temp/feedback-closeout/full-review-20261224/probes/6a583becf698bc92be47a50a/summary.json`。

证据：`src/games/summonerwars/__tests__/mogu-release-spores-empty.test.ts`；`evidence/feedback-closeout/full-review-20261224.md`。

状态：原 resolved → 真实源回读 resolved。

### 15. 6a70770e522e05bf0f0aecd3

反馈原文：

> 我建议批量修正这 1 个配置字段：

效果描述原文 / 卡面数值：

> 祖灵法师攻击3；射程3。

来源与消费映射：public/assets/i18n/zh-CN/summonerwars/hero/barbaric/compressed/cards.webp slot1；原configProposal.fieldPath=legacy.summonerwars.cardRegistry.barbaric-spirit-mage.strength；barbaric.ts正式配置。

发现的问题：原结构化提案明确修改祖灵法师strength（攻击）1→3，旧处理曾误解成射程，遗留rejected提案标记。

处理方式 / 修复结果：独立核对完整原卡攻击3、射程3；当前正式配置和配置表adapter读取strength=3、attackRange=3。保留既有攻击修正；反馈说明按攻击字段重写，不改射程；同步纠正旧提案审查状态。

验证：`temp/feedback-closeout/full-review-20261224/config-source-consumption.json`；`temp/feedback-current-regression-20261224.log`。

证据：`src/games/summonerwars/config/factions/barbaric.ts`；`evidence/feedback-closeout/full-review-20261224.md`。

状态：原 resolved → 真实源回读 resolved。

### 16. 6acb638ebf10328b672343e1

反馈原文：

> 
> 
> ![Screenshot]([原图载荷见原始导出])

![原反馈唯一图片](../../temp/feedback-closeout/full-review-20261224/6acb638ebf10328b672343e1-original-1.jpg)

效果描述原文 / 卡面数值：

> 在本单位攻击之后，或者作为本单位攻击的替代，你可以将本单位2个区格以内的一个士兵或英雄单位推拉1个区格。

来源与消费映射：风法师完整卡面：public/assets/i18n/zh-CN/summonerwars/hero/trickster/compressed/cards.webp slot5；原截图已提取核对；getForceDestinations→念力候选→AI正式选项。

发现的问题：原content只有一张截图，没有文字。截图同时显示等待对手与卡牌发黑；旧结案直接把它解释成念力AI卡死，缺少原报告对象与根因的对应证据。

处理方式 / 修复结果：已核对原图、原状态、部分诊断包及当前念力候选修复；50+33项能力回归支持无落点候选已被排除，但附件没有原始前后态、资产失败记录或明确问题描述，不能把相邻念力修复当作该截图全部问题已解决。恢复待处理，需补充截图具体报告的现象及相应失败现场。

未解决的现实后果、直接证据与最小补证：原文仅截图，既有等待对手又有黑色卡纹，缺少所报告的具体异常；部分诊断包无前后态关联、无失败资源记录，且未附私密回放。最小补证是明确截图中报告的现象，以及对应前后态或失败资源信息，才能选择正确修复对象。

验证：`temp/feedback-current-regression-20261224.log`。

证据：`temp/feedback-closeout/full-review-20261224/6acb638ebf10328b672343e1-original-1.jpg`；`evidence/feedback-closeout/full-review-20261224.md`。

状态：原 resolved → 真实源回读 open。

### 17. 6b17dde6197f115c24fb9c57

反馈原文：

> 玩家3卡在行动中

效果原文不适用，原因与替代真相源见下一行。

来源与消费映射：卡面不适用；本问题是在线阶段/AI调度。真相源为私密前后态、公开行动日志、原房间元数据和正式在线AI入口。私密手牌、种子和原始包不落盘。

发现的问题：原反馈私密包附的是0→1命令前后态，报告时是revision2玩家3准备阶段；原记录的关闭理由没有证明历史阻塞原因。

处理方式 / 修复结果：只在内存恢复私密包，并按公开日志补放玩家2结束准备，重建到玩家3现场。当前领域可推进，正式在线AI也已推进到部署阶段。原房间mQTzlGMx52u在生产matches中不存在，当前游戏容器创建于12月21日，原12月8日运行日志未找到；无法追溯当时调度/连接状态，不把当前能走当作历史根因已修复，恢复待处理。

未解决的现实后果、直接证据与最小补证：私密包可重建规则态，但原房间mQTzlGMx52u已不存在，原12月8日AI席位控制器/连接/调度现场与日志未保留，现容器创建于12月21日。最小补证是发生卡住时同房间stateId、AI控制器、decisionEpoch/实际响应方和连接/调度记录；当前两AI房能推进不能定位旧阻塞。

验证：`temp/fate-inspect-current.log`；`temp/feedback-fate-final-20261224.log`；`temp/feedback-closeout/full-review-20261224/probes/6b17dde6197f115c24fb9c57/summary.json`。

证据：`temp/feedback-closeout/full-review-20261224/fate-original-room-source.json`；`evidence/feedback-closeout/full-review-20261224.md`。

状态：原 closed → 真实源回读 open。

### 18. 6b2a1d91a03abc3f5c96803e

反馈原文：

> 慎2的能力不是换从者吗，为什么换的是御主？

效果描述原文 / 卡面数值：

> 替代品一：当你第一次失去所有令咒时，在该回合结束时，将你的御主替换为【间桐樱】。重置你的魔力，获得2令咒，保持战果不变。

来源与消费映射：temp/fate-domination-intake/chm-images/图包/ScreenShot_2025-10-30_194540_736.png；在场分支另图194545_992.png；master-shinji规则与回放分支。

发现的问题：慎二的两张伪臣之书按间桐樱是否在场执行不同替换。原私密回放中樱不在场，换御主符合对应原卡。

处理方式 / 修复结果：逐条复核两张完整卡面与回放分支，保留合法规则行为，不改成无条件换从者。当前慎二8项回归通过。

验证：`temp/feedback-core-regression-r4-20261224.log`。

证据：`src/games/fate-domination/__tests__/master-shinji.test.ts`；`evidence/feedback-closeout/full-review-20261224.md`。

状态：原 closed → 真实源回读 closed。

### 19. 6b2a200da03abc3f5c968428

反馈原文：

> 为什么突然需要出三张牌还提示出牌选择已失效，请重新选择

效果描述原文 / 卡面数值：

> 你拥有无限魔力（此状态下无法获得或失去魔力）。每回合常规攻击可以多打一张牌。

来源与消费映射：temp/fate-domination-intake/chm-images/图包/ScreenShot_2025-10-30_183138_193.png完整卡面；attackSelection.ts→确认校验→手牌提示与AI。

发现的问题：污染圣杯曾把可额外多打一张实现为必须出三张，两张手牌会被旧选择校验拒绝。

处理方式 / 修复结果：保留已修复的2至3张选择合同，普通确认、复制/额外牌判断和AI读取一致范围；已有两张手牌真实页面确认链和当前17项常规攻击回归，不再强制第三张。

验证：`src/games/fate-domination/__tests__/normal-attacks.test.ts`。

证据：`e2e/fate-domination/corrupted-grail-optional-attack.e2e.ts`；`evidence/feedback-closeout/full-review-20261224.md`。

状态：原 resolved → 真实源回读 resolved。

## 独立来源能力与消费边界

下表仅说明原材料能力，不能替代上文修复证据。私密回放只在进程内解码，没有保存随机种子、隐藏手牌或原始压缩包。结构化包为partial不等于整条反馈不可调查；已独立核对旧快照、原日志及私密回放。

| 反馈ID | 结构化现场包 | 私密回放检查 | 本轮消费方式 |
| --- | --- | --- | --- |
| 69d0d5bfccdbf2785a55af79 | 记录未附结构化包（另有旧快照/日志时已单独核对） | not-attached | 同源数据/领域/日志回归或已注明的可靠既有链 |
| 69db182809efdb7249bd536d | 记录未附结构化包（另有旧快照/日志时已单独核对） | not-attached | 原旧快照或对应代表态，真实鼠标/命中核验；详见逐条边界 |
| 69e2315bfa0a796a40c9e05c | 记录未附结构化包（另有旧快照/日志时已单独核对） | not-attached | 同源数据/领域/日志回归或已注明的可靠既有链 |
| 69ec24919087da2a55c91021 | 记录未附结构化包（另有旧快照/日志时已单独核对） | not-attached | 同源数据/领域/日志回归或已注明的可靠既有链 |
| 6a00549bd5153682969e59d3 | 记录未附结构化包（另有旧快照/日志时已单独核对） | not-attached | 同源数据/领域/日志回归或已注明的可靠既有链 |
| 6a51a1ee9bf1b4b7b2af77b6 | 记录未附结构化包（另有旧快照/日志时已单独核对） | not-attached | 原旧快照或对应代表态，真实鼠标/命中核验；详见逐条边界 |
| 6a51fe4368db3420d35cf69f | 记录未附结构化包（另有旧快照/日志时已单独核对） | not-attached | 同源数据/领域/日志回归或已注明的可靠既有链 |
| 6a531cf07c3e610056ff5f5b | 记录未附结构化包（另有旧快照/日志时已单独核对） | not-attached | 原攻击后态重建合法前态，当前正式城塞标签，非历史原攻击前态 |
| 6a536b497c3e610056ff623f | 记录未附结构化包（另有旧快照/日志时已单独核对） | not-attached | 原旧快照或对应代表态，真实鼠标/命中核验；详见逐条边界 |
| 6a55a4c8f48e169cd48103cc | 记录未附结构化包（另有旧快照/日志时已单独核对） | not-attached | 同源数据/领域/日志回归或已注明的可靠既有链 |
| 6a55df19f48e169cd4810561 | 记录未附结构化包（另有旧快照/日志时已单独核对） | not-attached | 同源数据/领域/日志回归或已注明的可靠既有链 |
| 6a570b6df698bc92be479017 | 记录未附结构化包（另有旧快照/日志时已单独核对） | not-attached | 原旧快照或对应代表态，真实鼠标/命中核验；详见逐条边界 |
| 6a571f00f698bc92be4791ed | 记录未附结构化包（另有旧快照/日志时已单独核对） | not-attached | 同局completed归档176→178完整原施放链，棋盘匹配反馈；原附件无私密回放与此独立来源并列记录 |
| 6a583becf698bc92be47a50a | 记录未附结构化包（另有旧快照/日志时已单独核对） | not-attached | 原旧快照或对应代表态，真实鼠标/命中核验；详见逐条边界 |
| 6a70770e522e05bf0f0aecd3 | 记录未附结构化包（另有旧快照/日志时已单独核对） | not-attached | 同源数据/领域/日志回归或已注明的可靠既有链 |
| 6acb638ebf10328b672343e1 | "partial" | not-attached | 同源数据/领域/日志回归或已注明的可靠既有链 |
| 6b17dde6197f115c24fb9c57 | "partial" | available | 内存恢复私密包+公开日志重建revision2，当前两AI房和当前容量运行；原调度现场缺失 |
| 6b2a1d91a03abc3f5c96803e | "partial" | available | 私密分支摘要+原卡+当前回归 |
| 6b2a200da03abc3f5c968428 | "partial" | available | 同源数据/领域/日志回归或已注明的可靠既有链 |

## 本轮测试与证据核验

- 新修与关联领域合同：`temp/feedback-domain-ai-final-20261224.log`，6文件100/100；覆盖命令5条即时结算、释放菌袍零张3条、莫古30、校验56和AI6。红例分别保存在命令与释放零张/AI的red日志；先失败、改正式消费点后通过。
- 独立回归：`temp/feedback-core-regression-r4-20261224.log` 83/83；`temp/feedback-seats-log-20261224.log` 20通过、138按定向筛选跳过；`temp/feedback-drakkar-current-20261224.log` 4/4；配置正式源与实际表格adapter读取检查 `config-source-consumption.json` 通过。
- 实际鼠标验收第一跑 `temp/feedback-sw-acceptance-final-20261224.log`：**8通过2失败**，通过的是原现场Frost/牧师/释放零张/性能各1、代表态瑟拉1、命令攻击/放弃2、释放空选1。两失败为测试误点被召唤师遮挡的格和旧AI测试未启用harness，未写成全绿。
- 跟进跑 `temp/feedback-sw-acceptance-followup-20261224.log`：**2通过2失败**，释放两张与跳过已通过；另两失败为已过时浏览器AI8秒契约、以及回合切换后hasAttacked重置造成的错误断言，未当产品根因或性能证据。
- 最终AI `temp/feedback-sw-ai-authority-final-20261224.log`：**2/2通过**。权威AI召唤以实际UNIT_SUMMONED、新实例和页面可见为验收；原牧师AI以实际UNIT_ATTACKED和交还真人为验收。
- Fate `temp/feedback-fate-final-20261224.log`：**1/1通过**，重建玩家3准备→当前AI推进→真人工房落位→AI部署→行动；原房间控制器缺失，仍open。
- `temp/feedback-typecheck-final-20261224.log`，完整类型检查exit0。最终规范lint（temp/feedback-spec-lint-final-20261224.log）通过；限定召唤师修改的diff检查（temp/feedback-diff-check-final-20261224.log）无空白错误，仅LF/CRLF提示。
- 扩大回归 `temp/feedback-current-regression-20261224.log` 并非全绿：召唤师191条通过，整个批次341通过、3个既有Home用例因缺QueryClient失败，已单独定向复核席位与日志。不修改无关Home代码、不隐去失败。

此次临时原快照/私密诊断用例执行后按原文归档在 `temp/feedback-closeout/full-review-20261224/diagnostics/`（保留原执行路径映射）；正式回归保留在莫古、在线AI E2E及领域合同测试，不让常规测试依赖私人反馈导出。旧合成MouseEvent辅助器的跑次均不用于本轮真实点击结论，新验收显式检查elementFromPoint并调用page.mouse.click。

## 漏审原因与前置拦截

本轮两项独立规则缺陷按两个根因组处理，不能合并成一个“莫古已通过”结论，也不由19条反馈推断全游戏规则审计完成。

1. **命令即时结算与死亡后处理**：旧用例只覆盖普通攻击后消灭，没有锁定“可以攻击，然后消灭”的即时序列，类型/符号静态断言还复制了错误配置。修复位于原eventCards→系统交互→DECLARE_ATTACK→死亡结算owner；复用原攻击前能力与完整死亡后处理，不新增影子状态。5个端到端领域合同拦截放弃、无目标、治疗、等待掷骰和死亡连锁的漏分支；卡牌类型/符号独立锁定普通事件与SPORE。
2. **释放菌袍的至多零张语义**：旧测试与旧结案把“至少有候选”误当规则，将错误同时固化在UI、校验与交互创建。原卡及原始二版规则书明确至多包含0；现在改原三个消费点，无候选走正式PLAY_EVENT，有候选仍用原0/1/2交互。新增无弃牌、无落点、AI策略零收益过滤及有收益候选合同。AI策略筛选与人类合法性分别验证，不为机器策略修改人类规则。

审计范围裁决：命令影响原攻击前交互/治疗/待掷骰/死亡连锁，已按共享owner检查并回归；释放影响同卡激活、验证、交互创建和AI候选，已核完整消费链。暂未发现需要扩展成全游戏或全牌组重录的证据。旧流程错误属于已有feedback-closeout、card-effect-authoring及数据录入规范未被执行，既有规范已要求原图/原文和历史终态复审；本轮不再复制一套规范。最小长期防错落在正式配置和可重复运行的行为合同，不靠追加文字规则。

## 最终来源回读与交付边界

真实入口：生产Mongo受限SSH，沿用feedback-status-writer的源端外部游戏排除规则。第一阶段按19个ID写入并逐字核对content；续查后只把原归档已补齐的一条open改closed，再独立读回19条。最新回读时间：2026-12-24T07:23:00.220Z。

真实源与本地镜像 `temp/feedback-closeout/status-board.json` 逐ID核对状态、resolvedMethod、closedReason一致（19/19）。早一阶段纠正长舟记录为smashup（保留原clientContext），祖灵法师仅纠正已核准strength 1→3提案审查状态accepted，保留原字段路径/数值/说明，未改射程或正式生产游戏配置。第一阶段结果见 `final-writeback.json`、`final-source-readback.json`、`final-summary.json`；归档补证阶段写入及当时回读见 `continued-writeback.json`、`continued-source-readback.json`、`continued-summary.json`，保留时间顺序。

13 resolved含本轮新修2和旧修复复核11；2 closed为慎二规则合法及已补原档的释放一张合法；4 open的具体缺口与最小补证均在对应原文后。读取19、逐条汇报19、遗漏0。首批规则/UI已提交推送并按133eb9867上线生产与OTA802，采集增强后续批与本条规则判定分开记录。

交付前再次只读回查：`delivery-source-readback.json`与`delivery-summary.json`，2026-12-24T07:23:00.220Z逐ID核对生产真实源、状态镜像和本地19条状态一致，没有再次远端写入或改写镜像。生产构建补充剖析及分批发布证据见`evidence/feedback-closeout/capture-strengthening-20261224.md`。

反馈采集批正式发布：远端main、运行web/game容器与镜像revision、OTA sourceRef均为`a82bfd6c8d75f4558b2da78d916bbc379f689798`。Docker直传workflow [51531265403](https://github.com/zhuanggenhua/BoardGame/actions/runs/51531265403)和Android stable OTA workflow [51535282098](https://github.com/zhuanggenhua/BoardGame/actions/runs/51535282098)最终均success。OTA公开清单displayVersion=803，publishedAt=2026-12-24T07:25:20.970Z；服务器再次核对时间2026-12-24T07:27:53Z。容器创建时间、镜像ID及发布过程边界见续查报告，本结论不代表手机实机已安装该包。
