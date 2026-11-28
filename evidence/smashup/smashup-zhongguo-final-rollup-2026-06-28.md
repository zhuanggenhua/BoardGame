# Smash Up `zhongguo` 四派系最终收口总表（2026-06-28）

## 2026-11-22 回写：原“彻底完成”结论已失效

下文 2026-06-28 的 `64/64` representative 结论是历史结论，现已被补审证据推翻，不能作为当前状态或玩家效果证明。卡牌原图索引 42 的《节拍一转》底标为「迪厅舞王」，旧实现误归「卡车车神」；`truckers_rally` 还遗漏普通出牌模式、错误只计己方行动卡。本轮已修正代码、定义与针对性测试，并在 [`smashup-zhongguo-faction-audit-2026-06-23.md`](smashup-zhongguo-faction-audit-2026-06-23.md) 保留效果原文、来源和修复说明。此前对“卡车车神 13 / 迪厅舞王 13”的数量结论也失效：当前分别为 12 / 14 个定义，牌组拷贝数仍各为 20。

这四派系按当前 `SMASHUP_FACTION_IMPLEMENTATION_STATUS` 属于未标记对象，因此纳入用户指定的 152 派系补审批次；旧代表链截图不等于此次补审完成。全批覆盖进度以 [`smashup-supplemental-audit-coverage-2026-11-22.md`](smashup-supplemental-audit-coverage-2026-11-22.md) 为准，该矩阵当前仍在逐项补证。

## 结论

截至当前工作区真实状态，`zhongguo` 四个新派系已经达到下面这一级别：

1. 对象级 `L2` 待补证已清空
2. 机械审计已确认 `64` 个预期对象都能命中 `zhongguo` 对应的 E2E 文件与 evidence screenshot 目录
3. 已人工核图并写入审计底稿的 representative 条目共 `64` 条
4. 四派系 `64` 个对象都已经升级成“`e2e 文件 + 主收口图 + 看图结论`”粒度的最终证据

因此，**这批 `zhongguo` 四派系现在可以按对象级 representative 口径写成“彻底完成”**。  
当前最准确的状态是：**实现、E2E、人工核图、最终总表四层都已收口。**

## 真相源

- 四派系定义与对象清单：`src/games/smashup/data/factions/zhongguo.ts`
- intake 合同：`src/games/smashup/__tests__/zhongguoFactionIntake.test.ts`
- 当前实施审计底稿：[smashup-zhongguo-faction-audit-2026-06-23.md](D:/gongzuo/webgame/BoardGame/evidence/smashup/smashup-zhongguo-faction-audit-2026-06-23.md)

## 当前可证明范围

### 一、机械命中覆盖

- 预期对象总数：`64`
- `zhongguo` 相关 E2E 文件数：`63`
- 机械审计结论：`64` 个预期对象都能命中：
  - 对应 `zhongguo` E2E 文件
  - 对应 evidence screenshot 目录

这里的“机械命中”只证明：
- 对象没有裸缺失
- 对象至少能对到某条 E2E / screenshot 证据链

这里**不自动等于**：
- 每个对象都已人工逐张核图
- 每个对象都已写成最终 representative 结论

### 二、人工核图 representative 覆盖

当前已在底稿中展开到“`e2e 文件 + 主收口图 + 看图结论`”粒度的 representative 条目：

- 功夫斗士：`14`
- 侠义义警：`20`
- 卡车车神：`15`
- 迪厅舞王：`15`

合计：`64`

## 已人工核图 representative 统计

### 功夫斗士

- `14 / 14` 个对象已升级为 representative 证据
- 当前这派在 representative 口径下已无缺口

主代表证据示例：
- `掌握时机`
  - `D:\gongzuo\webgame\BoardGame\test-results\evidence-screenshots\smashup\smashup-zhongguo-expert-timing-before-scoring.e2e\计分前从真实响应窗口打出掌握时机，并把基地持续战术上的标记转给随从同时授予额外天赋\zhongguo-expert-timing-final-state.png`
- `神龙武者`
  - `D:\gongzuo\webgame\BoardGame\test-results\evidence-screenshots\smashup\smashup-zhongguo-dragon-warrior-talent.e2e\真实点击神龙武者后，应转移指定数量的力量指示物并完成结算清理\zhongguo-dragon-warrior-resolved.png`

### 侠义义警

- 当前 representative：`20 / 20`
- 已人工核图 representative：
  - `复仇`
  - `直面恐惧`
  - `猛龙怪客`
  - `铁杆神探`
  - `狐狸翠`
  - `咬紧牙关`
  - `谁爱你，小老弟？`
  - `一天的快乐`
  - `神探布洛杰克`
  - `觉得运气不错？`
  - `凶恶百倍`
  - `破萝飞龙`
  - `杰基比尔`
  - `街头正义`
  - `打到穿越`
  - `藏身处`
  - `不屑一顾`
  - `瞌睡的亨利`
  - `做个了断吧`
  - `险恶街区`

主代表证据示例：
- `复仇`
  - `D:\gongzuo\webgame\BoardGame\test-results\evidence-screenshots\smashup\smashup-zhongguo-the-revenge.e2e\计分后从真实响应窗口打出复仇，并把计分基地己方随从移到其他基地\zhongguo-the-revenge-final-state.png`
- `直面恐惧`
  - `D:\gongzuo\webgame\BoardGame\test-results\evidence-screenshots\smashup\smashup-zhongguo-scared-straight.e2e\打出直面恐惧后，应移动对手随从并立刻获得一次可实际打出的额外战术\zhongguo-scared-straight-resolved.png`
- `神探布洛杰克`
  - `D:\gongzuo\webgame\BoardGame\test-results\evidence-screenshots\smashup\smashup-zhongguo-im-so-excited-brojak.e2e\打出我很亢奋后，应移动己方随从、抓牌，并让神探布洛杰克跟随到同一基地获得-+1-临时战力\zhongguo-im-so-excited-brojak-resolved.png`

当前这派在 representative 口径下已无缺口。

### 卡车车神

- 当前 representative：`15 / 15`
- 已人工核图 representative：
  - `装甲卡车`
  - `车队`
  - `好伙伴`
  - `车友聚会`
  - `节拍一转`
  - `短路点火`
  - `暴走卡车`
  - `高速追逐战`
  - `皮包骨米妮`
  - `平头彼特`
  - `橡皮鸡`
  - `埃尔班迪多`
  - `修理`
  - `廉价小饭馆`
  - `卡车服务站`

主代表证据示例：
- `高速追逐战`
  - `D:\gongzuo\webgame\BoardGame\test-results\evidence-screenshots\smashup\smashup-zhongguo-high-speed-chase.e2e\真实点击高速追逐战后，应移动自身和己方随从到另一基地并给该随从-+3-临时战力\zhongguo-high-speed-chase-resolved.png`
- `平头彼特`
  - `D:\gongzuo\webgame\BoardGame\test-results\evidence-screenshots\smashup\smashup-zhongguo-cab-over-pete-talent.e2e\真实点击平头彼特后，应移动自身到另一基地并把同基地另一张己方战术一起移动过去\zhongguo-cab-over-pete-resolved.png`
- `埃尔班迪多`
  - `D:\gongzuo\webgame\BoardGame\test-results\evidence-screenshots\smashup\smashup-zhongguo-el-bandido-take-control.e2e\打出埃尔班迪多后，应提示选择基地战术并获得其控制权\zhongguo-el-bandido-take-control-resolved.png`

当前这派在 representative 口径下已无缺口。

### 迪厅舞王

- 当前 representative：`15 / 15`
- 已人工核图 representative：
  - `主唱`
  - `我们是一家人`
  - `我会活下去`
  - `舞王`
  - `迪斯科地狱`
  - `轮滑舞娘`
  - `庆祝`
  - `就在今晚`
  - `迪斯科·卢`
  - `男人雨`
  - `我很亢奋`
  - `最后的舞曲`
  - `活着`
  - `时髦镇`
  - `摇摆仙境`

主代表证据示例：
- `我会活下去`
  - `D:\gongzuo\webgame\BoardGame\test-results\evidence-screenshots\smashup\smashup-zhongguo-i-will-survive.e2e\计分后从真实响应窗口打出我会活下去，并把计分基地己方随从返回手牌\zhongguo-i-will-survive-final-state.png`
- `庆祝`
  - `D:\gongzuo\webgame\BoardGame\test-results\evidence-screenshots\smashup\smashup-zhongguo-celebration.e2e\打出庆祝后，应获得两次可实际消费的额外战术额度\zhongguo-celebration-resolved.png`
- `男人雨`
  - `D:\gongzuo\webgame\BoardGame\test-results\evidence-screenshots\smashup\smashup-zhongguo-its-raining-men.e2e\打出男人雨后，在普通随从额度已用完时仍应允许再打出一个随从\zhongguo-its-raining-men-extra-minion-ready.png`
- `摇摆仙境`
  - `D:\gongzuo\webgame\BoardGame\test-results\evidence-screenshots\smashup\smashup-zhongguo-boogie-wonderland-base.e2e\摇摆仙境应在回合开始立刻给出低战力额外随从机会，并允许把力量-2-随从打到该基地\zhongguo-boogie-wonderland-immediate-extra-prompt.png`

当前这派在 representative 口径下已无缺口。

## 特殊收口说明

有两类对象的主收口图不是普通“resolved 结果帧”，而是更能直接证明主合同的交互图：

- `男人雨`
  - 使用 `zhongguo-its-raining-men-extra-minion-ready.png`
  - 原因：这张图直接证明“普通随从额度已用完后，仍立刻获得一次额外随从机会”，比后续普通结果帧更贴近主合同。
- `摇摆仙境`
  - 使用 `zhongguo-boogie-wonderland-immediate-extra-prompt.png`
  - 原因：这张图直接展示“回合开始立刻给出低战力额外随从机会”和“可选合法目标 + 放弃按钮”。

## 最终结论

1. `64` 个预期对象已全部机械命中
2. `64` 个对象已全部人工核主图并执行本轮开图校验
3. 四派系最终总表与实施审计底稿已对齐

因此，这批 `zhongguo` 四个新派系现在可以按对象级 representative 口径认定为：**彻底完成**。
