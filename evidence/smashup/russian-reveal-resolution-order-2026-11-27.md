# 俄罗斯童话亮牌洗回时序复现

- 规则来源：[发行商卡文](https://smashup-rulebook.alderac.com/wiki/Russian_Fairy_Tales)规定青蛙公主先打出新随从并转移行动，再洗牌；[发行商结算顺序](https://smashup-rulebook.alderac.com/wiki/The_Phases_of_a_Turn)规定先结算新打出的牌、再完成正在结算的牌，最后处理由出牌触发的其他在场牌。
- 最小合法局面：青蛙公主附着己方随从，基地是变形之泉；牌库顶依次为行动牌、沙皇之鹰。真实 `USE_TALENT` 打出沙皇之鹰后选择其抽牌能力，拿到原宿主；此时新随从正文结束，反应选择已出现，但亮出的行动牌仍在 `heldDeckReveals`，没有洗回牌库。
- 定向命令：`npx vitest run src/games/smashup/__tests__/abilities/russian-fairy-tales.test.ts -t '青蛙公主的洗牌在'`。结果：新增断言失败，实际暂存数量为 1，预期为 0；日志 `temp/russian-timing-frog-repro.log`。另有变化行动的同类失败断言，日志 `temp/russian-timing-order-repro.log`，但该用例直接调用已注册能力，真实命令用例更能证明玩家路径。
- 原因范围：`afterEventsIdle` 将洗回放在全局交互与触发队列清空后；基地触发交互会先被物化。待把洗回绑定到当前出牌能力的完成边界，使其晚于新随从自身的交互、早于其他牌的后续触发，并覆盖嵌套、回放及其他弃牌／抽牌效果。尚未修复，不可宣称通过。
- 进一步核对：`fireMinionPlayedTriggers` 已为运行时 `suspended` 交互接入后续程序，但沙皇之鹰使用旧式 `createSimpleChoice` / `registerInteractionHandler`，不提供 `suspended` 和 `continuationId`；因此不能简单把洗回插到随从后续触发收集函数，旧式交互尚未结束时就可能提前洗回。按“当前无交互”筛选又会漏掉已生成反应选择的情况。两个候选均已撤除；需要统一旧式交互的结算完成归属，或者迁移所有受该边界影响的随从出牌能力，不能只修沙皇之鹰。
- 本地实现已为旧式出牌选择附加可序列化的随从续接；选择结束后才收集出牌触发，并按被打出随从的实例关联归还暂存亮牌。青蛙公主真实命令的有选择 / 无选择、选择前 JSON 恢复以及事件回放定向通过；变化行动路径通过。旧式选择中嵌套行动的来源归属也已补齐，小丑弃牌行动去向定向通过。
- 小丑学院旧测试原先在沉默小丑的选择尚未完成时人为提前收集基地触发；已改为先通过真实选择跳过随从能力，再核对基地响应。跨派系、嵌套选择和生产发布仍需完整验证，本记录不代表全游戏时序完成。
- 扩大测试发现既有 `ancient-incas-ashlar-masonry.test.ts` 的真实计分链失败：方石砌体选择结束后，计分后响应窗口仍被行动子帧阻塞；该子帧的正文工作为空，但马丘比丘的行动触发留在另一个反应帧的队列中，导致无法最终归位和换基地。单文件复跑仍失败（`temp/russian-bridge-ashlar-retest.log`），不能改断言掩盖；需处理响应会话嵌套调度后重测。
