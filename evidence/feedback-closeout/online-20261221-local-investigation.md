# 2026-12-21 线上反馈本地处理记录

真实源：生产 Mongo/SSH feedbacks；源端排除 external- 及外部游戏名称；状态 open/in_progress；读取时间 2026-12-21T04:35:03.836Z。本轮原始清单 15 条，全部 reporterType=system，真人 0 条/0 代表项。原文逐字来自本轮真实读取，不使用分诊包压缩文本代替。

## 目标与边界

问题对象为线上开放记录；修复环境为当前 BoardGame 工作区；验收为对应原始命令路径的本地行为与适用真实浏览器闭环、真实源状态回读和镜像一致。未提交或部署。保留开工时已有用户改动。

## 本轮实现与验证

1. 王权骰铸攻击重选事件清除了 pendingAttack，却未结束与原攻击绑定的续接帧及 flowHalted。随后 SYS_INTERACTION_CONFIRM 试图恢复旧攻击并抛错。已在续接 owner 消费同玩家、同原能力的权威 ABILITY_RESELECTION_REQUIRED，结束旧帧并撤销旧阶段退出；无事件的攻击错配仍严格报错。
2. 多步交互确认后本地选择预览仍留存；权威 completedDieIds 先到时同一骰同时出现在“已完成”与“待提交”，触发 already_completed。手动和自动确认均在派发前释放已提交预览，保留确认去重和原子命令批次。
3. 两条正式命令红测在修复前均复现同样 pendingAttack 错配，修复后通过；继续到重新选择能力和伤害结算，验证治疗/移除不重复执行。
4. 定向七个测试文件 75/75 通过（temp/feedback-closeout/online-20261221-current/targeted-regression.log）；eslint 0 错误，5 警告（含既有 hook effect 警告）；测试结构门禁通过。
5. 扩展炽天使行为共 63 条中 2 条圣洁光辉用例失败；使用 HEAD 原始续接模块的隔离 mock 基线也同样失败，见 baseline.log，故未用新期望覆盖失败。没有宣称全角色测试通过。
6. 真实在线双人 E2E 已通过（用例 33.7 秒、整跑 40.9 秒）。从管理员私密回放的原始未重掷前态进入正式房间，真实点击“海盗选择对手第5颗骰子→确认重掷→炽天使重新确认骰面”；权威状态确认原交互、旧 pendingAttack 和续接帧均结束，进攻阶段仍保留，重新确认成功，海盗页面 errors=[]。这不等于整局自然回放或全部 UI 验收。
7. 早期入口差异分别是归档撤回历史超过注入体积、缺可推导注入字段、历史表现事件回播及已宣告技能特写遮罩。最终保留房间自身撤回和事件队列，从座位/activePlayerId 补入口必填字段，沿真实“继续”关闭特写；不预置结果、不隐藏遮罩、不 force 点击。曾因可用内存不足等待门禁，内存恢复后通过，未杀其它进程或绕过门禁。
8. 浏览器证据：temp/feedback-closeout/online-20261221-current/骰面重选-1797828183233/ 内三张截图及行为结果.json。sourceRevision=f1e81c59c4127caa1aad92c77bf210a7c719396d8ea064aedd836f1c3099fc53，完整 sourceIdentity 文件列表保存在行为结果中。三图均已打开审查：第一张为海盗原牌桌/抬一手与对手五骰；第二张第5骰选中；第三张选骰提示消失、旧交互关闭，进攻阶段显示等待对手。随机重掷数值可与原值相同，不据此认定失败。最终结果以权威状态与真实点击链共同确认。

## 源头与录入消费

- 抬一手完整正式图集卡面：public/assets/i18n/zh-CN/dicethrone/images/cursed/compressed/ability-cards.webp，ability-cards-cursed_pirate.atlas.json 第4槽；亲读原文“选择对手的1颗骰子，强制他重掷该骰子。”，橙色/1CP/掷骰阶段行动。第一次用原始未压缩图搭配压缩 atlas 的裁片错位，已判无效；正确卡面为 temp/feedback-closeout/online-20261221-current/抬一手正式图集卡面.png。
- 神圣净化基础完整玩家板亲读：选择1名玩家，对手造成5不可防御伤害，否则治疗4，此外可移除该玩家1个状态；public/assets/i18n/zh-CN/dicethrone/images/tianshi/player-board.png。线上现场是 II，6/5 合同见 src/games/dicethrone/rule/炽天使录入核对.md 第107行；升级完整图面已补核，逐字原文和来源见文末。
- 重选依据：src/games/dicethrone/rule/王权骰铸规则.md 步骤3：“根据新的骰面结果，宣告发动另一个不同的进攻能力”或“返回步骤1”。本轮不修改原有卡牌合法时机/数值/录入/资源映射。
- 数据消费：heroes/cursed_pirate/cards.ts 的 card-give-hand→atlas index4；commonCards.ts 事件→domain/reroll.ts→ABILITY_RESELECTION_REQUIRED→reduceCombat.ts 清原攻击→attackEffectContinuation.ts 结束原游标；UI 统一 useMultistepInteraction→diceInteractionContract.ts，严格校验保留。
- 漏审：旧攻击续接合同只覆盖完成信号和嵌套阻塞，缺“原攻击先因重选撤销”；旧多步 hook 测试只断派发批次，缺派发后预览释放与重复确认。既有规范已要求完整生命周期、同路径红测和最终结果，不新增重复规范。

## 6af67cd624b60c04d6ba701f

反馈原文：

[system][infra-cpu-watch] environment=production host=iZn4a2rxxj7cvcamv233nvZ game-server CPU sustained high: average=98.56% highSamples=3/3 threshold=80% decision=restarted restarted=yes

发现的问题与处理方式：

已核对历史对应采样与本轮真实原文。快照只有 averageCpu；私密回放未附带。旧采样指向状态序列化/快照/GC，但缺房间、命令和输入状态；现有直接证据不能建立故障本体回归。最小补证是对应对局状态与命令关联，现有源未附带。保持 open。

当前真实状态：open。

## 6af816f3205360545acbda0b

反馈原文：

[system][infra-cpu-watch] environment=production host=iZn4a2rxxj7cvcamv233nvZ game-server CPU sustained high: average=94.96% highSamples=3/3 threshold=80% decision=restarted restarted=yes

发现的问题与处理方式：

已核对两次历史采样；骰铸 AI 评分热点与大段 idle 并存，未证明持续高 CPU 的唯一原因。缺事故对局和输入，未附私密回放。保持 open。

当前真实状态：open。

## 6afc4f01f6f035b1676b3438

反馈原文：

[auto][window.error] Minified React error #520; visit https://react.dev/errors/520 for the full message or use the non-minified dev environment for full errors and additional helpful warnings.

发现的问题与处理方式：

已读取本轮原文、summon 状态及事件数量；React 包装异常未保留原始 cause/组件堆栈，私密回放未附带。当前诊断源不能还原抛错组件及操作，不以相邻渲染修复结案。保持 open。

当前真实状态：open。

## 6affe67f9c13c85c1b1e93d7

反馈原文：

[auto][window.error] undefined is not an object (evaluating 'a.tagName.match')

发现的问题与处理方式：

已读原文和现场包；无页面、脚本位置、堆栈或状态，私密回放未附带。不能归因为项目代码或外部注入。保持 open。

当前真实状态：open。

## 6b0692c0315248a98dd7767a

反馈原文：

[system][infra-cpu-watch] environment=production host=iZn4a2rxxj7cvcamv233nvZ game-server CPU sustained high: average=98.11% highSamples=3/3 threshold=80% decision=restarted restarted=yes

发现的问题与处理方式：

同 captureId 历史 profile 已指向奇幻国度 AI 盲抽搜索评分。本地 scoring.ts 已有避免候选逐牌明细的优化；该事实不能证明事故输入恢复。原始对局/手牌/请求关联缺失，私密回放未附带。保持 open。

当前真实状态：open。

## 6b100a3be4c0e8d91d45ed81

反馈原文：

[auto][board-render-error] Cannot read properties of undefined (reading 'reservedCardIds')

发现的问题与处理方式：

本轮确认是 reservedCardIds 读取 undefined 的自动记录；已有旧教程席位残留重建修复，但无此事故当时 playerID、原始状态及动作链，不能证明同一根因。私密回放未附带。保持 open。

当前真实状态：open。

## 6b1dfd0aa6a0abb30597a640

反馈原文：

[system][infra-cpu-watch] environment=production host=iZn4a2rxxj7cvcamv233nvZ game-server CPU sustained high: average=98.40% highSamples=3/3 threshold=80% decision=restarted restarted=yes

发现的问题与处理方式：

已核对历史 20261213T020253Z V8 采样记录；缺触发输入和事故房间。结构化包 unreplayable，私密回放未附带；CPU 重启仅证明止血。保持 open。

当前真实状态：open。

## 6b1e6291a6a0abb30597c6f1

反馈原文：

[auto][window.error] Failed to execute 'replaceState' on 'History': Attempt to use history.replaceState() more than 100  times per 30 seconds

发现的问题与处理方式：

已读原文并核对历史公开构建位置是通用 replaceState 包装器；无调用方堆栈/页面动作，私密回放未附带。不能仅凭 history 限频修改路由或屏蔽报错。保持 open。

当前真实状态：open。

## 6b1fef20a6a0abb305980770

反馈原文：

[system][infra-cpu-watch] environment=production host=iZn4a2rxxj7cvcamv233nvZ game-server CPU sustained high: average=142.65% highSamples=3/3 threshold=80% decision=restarted restarted=yes

发现的问题与处理方式：

历史同 captureId profile 的 GC/record 热点和慢恢复已经登记，但采样期间关联日志缺口未补回。无原始对局输入，私密回放未附带。保持 open。

当前真实状态：open。

## 6b200ca77c699ca6723ea52e

反馈原文：

[auto][window.error] undefined is not an object (evaluating 'a.tagName.match')

发现的问题与处理方式：

已核对本轮原文、公开构建位置及历史 React autoFocus 附近的调查；没有原始堆栈/页面/动作。不能据打包位置断言是谁访问 tagName。保持 open。

当前真实状态：open。

## 6b25139df1ac02208b867745

反馈原文：

[auto][window.error] Minified React error #520; visit https://react.dev/errors/520 for the full message or use the non-minified dev environment for full errors and additional helpful warnings.

发现的问题与处理方式：

已读 React #520 原文及 causeLocation=vendor-i18n-CIlQTizK.js:2:15259，与下一条原始 TypeError 位置一致；仅归并为同根因候选。当前同名 dist 片段落在翻译 namespace 解析附近，仍缺触发参数/调用堆栈/动作，不能定位根因。保持 open。

当前真实状态：open。

## 6b2513d8f1ac02208b867780

反馈原文：

[auto][react.error_boundary] Cannot read properties of null (reading '0')

发现的问题与处理方式：

已读原始 TypeError 和 location，与上一条包装异常相同。私密回放未附带，现场不可回放；本轮未猜测修改语言库，保留 open。

当前真实状态：open。

## 6b26a95a28777c66be6dbaa4

反馈原文：

[system][player-command-failure] SYS_INTERACTION_CONFIRM pipeline_error

发现的问题与处理方式：

已复现原始重掷前态的权威命令失败。修复原攻击被权威重选事件撤销后仍残留的续接帧和 flowHalted，保留无事件错配严格校验；七文件75项回归及真实双人浏览器点击链通过。治疗与移除不重复，重选后可继续到伤害结算。本地修复完成，未部署；终态回写和回读结果见最终核对节。

当前真实状态：resolved（本地修复完成，未部署）。

## 6b26a95b28777c66be6dbaa7

反馈原文：

[auto][board-render-error] [DiceThrone] Invalid current die selection (already_completed; selected=1; completed=1; remaining=0; candidates=5): dt-dice-select-card-give-hand-1797695827586

发现的问题与处理方式：

已确认确认后本地预览仍保留，权威已完成骰到达时同一骰重复消费。手动及自动确认在派发前释放已提交预览，保留严格选骰校验、确认去重和原子批次。七文件75项回归及真实双人浏览器点击链通过，重掷交互关闭且可重新确认骰面。本地修复完成，未部署；终态回写和回读结果见最终核对节。

当前真实状态：resolved（本地修复完成，未部署）。

## 6b27fcc428777c66be6df4dd

反馈原文：

[system][infra-cpu-watch] environment=production host=iZn4a2rxxj7cvcamv233nvZ game-server CPU sustained high: average=98.17% highSamples=3/3 threshold=80% decision=restarted restarted=yes

发现的问题与处理方式：

本轮定向读取该记录最后 captureId 对应 20261220T161431Z 日志/profile，8.402 秒采样仍指向 fantasyrealms 盲抽→最佳弃牌→最佳计分搜索。高 CPU 与 V8 时间窗都无慢命令；最近决策日志为空。聚合前一次 20261220T160412Z 样本单独核对，最近有 fantasyrealms stateId=8 决策开始但未完成。按该次 matchID 定向读取 matches 返回空，无法恢复输入；不把不同采样拼成同一链。不关闭/重启生产。保持 open。

当前真实状态：open。


## 升级卡源头补核

已直接打开完整神圣净化 II 卡面。原文：“选择1名玩家：如果那名玩家是对手，造成6不可防御伤害。否则该玩家被治疗5。此外，你可以从该玩家身上移除1个状态效果。” 来源 public/assets/i18n/zh-CN/dicethrone/images/tianshi/cards.png 的第21物理槽，按 atlas 标定尺寸缩放坐标取完整卡面，读取图为 temp/feedback-closeout/online-20261221-current/神圣净化升级完整卡面.png。首次未缩放 atlas 坐标截到了相邻卡片，判无效，不用于规则结论。

本轮未改素材及规则数值。两条故障属同一事件/选择生命周期根因组，不因对象同游戏触发全牌库审计。共享 useMultistepInteraction 的普通一次确认、分批确认、固定值自动确认、any/adjust、重复确认分别复用现役测试；领域帧正常完成、错误玩家重选、无事件的 pendingAttack 错配与普通效果续接皆验证。


## 最终真实源与镜像核对

2026-12-21T04:47:50.712Z：经正式 update-feedback-status.mjs 串行写回两条已验证记录，再用 readProductionFeedback 对本轮15个目标ID读取 open/in_progress/resolved/closed 全状态；源端仍排除外部游戏。两条为 resolved，原文对应的 resolvedMethod 与本地镜像逐字相同；其余13条维持 open。全部记录 status、lastFetchedStatus、resolvedMethod、closedReason 与镜像一致，无本轮 in_progress 停车项。核对明细：temp/feedback-closeout/online-20261221-current/final-status-readback.json。正式记录写明本地修复、未部署及验证边界，没有把发布或整局自然重放当作已完成。
