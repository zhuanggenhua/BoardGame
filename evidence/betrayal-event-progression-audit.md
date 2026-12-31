# 庄园事件牌的回合推进检查

## 基本信息与审计范围

gameId `betrayal`，证据类别 `independent`。本地开发环境，真相源为 src/games/betrayal/scenarioConfig.ts 中 BETRAYAL_DISCOVERY_POOLS.events。检查 43 张牌的配置分支，目标是确认响应者有合法动作、结算后能交棒或进入作祟。

## 权威来源

事件入口见上述配置，响应者和最终回合以 BetrayalDomain 及联机房间 core 为准。

## 结论等级

仍有残余范围。代表对象仅限下表两张牌，判等依据为共用 eventRolledDamage 响应入口。两种卡片驻留行为分别验证，其他事件不据此外推浏览器结论。

## 修订 / 失效记录

首次记录，替代只观察到检定结束的局部判断。事件配置、确认权限或面板互斥逻辑改变后须重跑。

## 审计自检表

| 自检项 | 状态 | 证据 |
| --- | --- | --- |
| 对象范围 | passed | 事件池按名称去重与牌数相等 |
| 真相源状态 | passed | 从正式配置生成路径 |
| 原子语义断言 | representative_only | 按检定段下限和伤害骰序列检查推进，不裁定卡文 |
| 实现消费链 | passed | validate → execute → reduce → 下一响应者 |
| 最终权威结果 | passed | currentPlayer 或 hauntTriggered |
| 未收口事务生命周期 | passed | 检查伤害待分配时禁止提前结束，原卡收起后还能确认伤害骰 |
| 交互真实入口 | representative_only | 两条本地联机用例 |
| 验证证据 | passed | 下列测试文件 |
| 新交互覆盖矩阵 | representative_only | 既有确认按钮的两种生命周期 |
| 最终截图 PASS 清单与 VIEWER_URL | representative_only | 仅核对操作和房间状态，无视觉交付 |
| 共享影响与代表链依据 | representative_only | 同一确认入口，原卡消失和保留各一条 |
| 缺口分类与范围裁定 | passed | 见下文 |
| 残余范围声明 | passed | 仅两条浏览器路径 |
| 旧 evidence / 旧结论对账回写 | passed | 见修订记录 |

## 未收口事务生命周期

- 窗口打开前的已提交结果为事件抽取及已发生的检定或选择，核对事件名称与检定点数。
- 窗口内新增效果为独立伤害骰与待分配伤害。跳过可选检定与选择接受分别执行，未分配时结束回合属于无效输入，须被拒绝。
- 同一事务累计投影通过伤害骰序列和后续逐步分配验证，覆盖两种伤害一项为零和均有伤害。
- 窗口关闭后的最终状态与清理通过下一席获得回合验证，切换作祟的路径核对触发状态。

## 原子语义与实现消费

旧辅助函数可代掷和代确认，单看检定结果无法排除下一步按钮消失。src/games/betrayal/__tests__/event-progression.test.ts 从探索命令开始逐步执行，按当前响应者选合法命令，检查面板可用性。缺后续命令、超过步数仍不交棒或预期作祟未触发均失败。覆盖可选效果、属性选择、吊死鬼 16 种结果、伤害骰点数组合、通道受阻、楼层及温室条件。下游合法目标选取代表项。

| 事件 | 路径数 | 配置入口 |
| --- | ---: | --- |
| 标本剥制 | 2 | 检定 |
| 说“茄子”！ | 3 | optionalHauntRoll |
| 外星几何 | 2 | 检定 |
| 小丑房间 | 2 | 检定 |
| 咬一口！ | 3 | 检定 |
| 吊死鬼 | 16 | allTraitChecks |
| 电话铃声 | 14 | 检定 |
| 小机器人 | 4 | 检定 |
| 嘎吱的木门 | 3 | 检定 |
| 脑状食品 | 3 | 检定 |
| 片刻希望 | 1 | placeBlessingToken |
| 上古旧宅 | 6 | chooseTraitRoll |
| 肉质苔癣 | 5 | optionalEventRoll |
| 夜幕众星 | 12 | chooseTraitRoll |
| 一抹鲜红 | 5 | optionalHauntRoll |
| 一瓶微尘 | 3 | optionalHauntRoll |
| 大宅饿了 | 3 | optionalHauntRoll |
| 一条秘密通道 | 4 | 检定 |
| 最深的壁橱 | 5 | 检定 |
| 磁带播放器 | 2 | 检定 |
| 在你背后！ | 2 | 检定 |
| 蜘蛛！ | 3 | 检定 |
| 一种怪异的感觉 | 5 | 检定 |
| 游魂 | 5 | optionalItemEffect |
| 葬礼 | 3 | 检定 |
| 不可能的房间 | 4 | 检定 |
| 地狱蝙蝠 | 2 | 检定 |
| 断手 | 2 | optionalEffect |
| 怪异的镜子 | 3 | optionalHauntRoll |
| 花团锦簇 | 2 | compound |
| 晦暗暴风夜 | 2 | 检定 |
| 技术难点 | 3 | placeExplorerInNextFloorStartingRoom |
| 佳馔满桌 | 4 | chooseTraitRoll |
| 禁忌知识 | 11 | 检定 |
| 可怜的尤里克 | 2 | 检定 |
| 轮到约拿了 | 7 | optionalItemEffect |
| 秘密升降机 | 1 | placeExplorerInDiscoveredRoomByFloor |
| 神秘液体 | 8 | optionalEventRoll |
| 无线电广播 | 4 | 检定 |
| 摇曳灯光 | 8 | chooseTraitRoll |
| 一罐器官 | 2 | 检定 |
| 一声呼救 | 2 | 检定 |
| 着火的人 | 11 | 检定 |

## 新交互覆盖矩阵与验证证据

| 事件 | 原卡状态 | 验证 |
| --- | --- | --- |
| 摇曳灯光 | 检定卡收起 | 确认伤害骰、分配伤害、结束回合，联机回读下一席 |
| 轮到约拿了 | 直接伤害后仍需确认原卡 | 确认伤害骰、分配伤害、确认卡、结束回合，联机回读下一席 |

规则与展示模型 194 条路径及牌数检查通过。e2e/betrayal/flickering-lights-damage.e2e.ts 在本地三席房间设置可复现前置状态后，通过桌面 Chrome 实际点击，两例通过。

## 缺口分类与范围裁定

| 条目 | 分类 | 是否阻塞当前规则实现 | 是否阻塞完整结论 | 当前范围裁定 | 最小补救 |
| --- | --- | --- | --- | --- | --- |
| 其余路径未逐条走浏览器 | 当前范围验证缺口 | 否 | 是 | 仅代表路径实测，未覆盖全部物品、玩家状态、断线时序组合 | 对独有响应窗口补联机用例 |

## 音效旁证

| 用途 | 中文名 | raw id/key | 备注 |
| --- | --- | --- | --- |
| 探索新房 | 木门开启 | ambient.khron_studio_sound_of_survival_vol_1_assets.home.doors.wood_door.open_wood_door.doorwood_open_wood_door_03_krst | 本地 Khron Studio Sound of Survival Vol 1，试听 01、02、03 后选 03。sceneMovementLifecycle.test.tsx 验证触发次数，未做联机混音听验。 |
