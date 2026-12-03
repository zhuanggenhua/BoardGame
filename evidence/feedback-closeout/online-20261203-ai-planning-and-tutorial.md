# 2026-12-03 线上反馈调查

## 法师战争在线 AI 阶段识别

- 反馈 `6b10326ee4c0e8d91d460054` 原文：`[system][online-ai-watchdog] ADVANCE_PHASE command_failed`。
- 反馈 `6b10326fe4c0e8d91d46005c` 原文：`[system][online-ai-watchdog] force-end-turn-failed active-turn`。
- 反馈 `6b103270e4c0e8d91d460064` 原文：`[system][online-ai-watchdog] repeated-recovery-suppressed active-turn`。
- 规则书 `public/rulebooks/mage-wars.pdf` 第 9 页（书内第 7 页）计划阶段原文：“每名法师从各自的法术书中为本回合选择最多2个法术。双方玩家同时选择各自的法术。”卡面不适用，规则对象是阶段流程。
- 三条记录的现场包均为 partial，缺 roomId、requestId；私密回放可用。同一对局、同一状态版本中处于 planning：1 号 AI 已完成计划，0 号真人尚未完成，当前回合字段仍为 1，合法动作数为 0，恢复器误以为 AI 仍需行动并尝试推进；失败后重复恢复被抑制。回放仅在内存中读取。
- 根因：在线恢复把当前回合字段当作等待中的阶段行动者，未区分同时计划阶段中已完成与未完成人员。正常 AI 枚举已正确不再提供已完成者的计划动作；问题在恢复身份解析而非 AI 战术。
- 修复：游戏配置在计划阶段按已完成列表解析待行动者，恢复仅调用合法动作；顺序阶段按阶段行动者判定。真人尚未完成时不代替真人推进。
- 验证：`src/games/mage-wars/__tests__/ai.test.ts` 和 `onlineAiForceEndTurn.test.ts` 共 23 项通过；先对目标测试确认旧行为误发恢复，再验证 AI 实际提交、等待真人、真人提交后离开计划阶段，覆盖顺序阶段行动权交接。隔离运行 `e2e/mage-wars/online-human-ai-planning.e2e.ts` 中 AI 先计划用例通过，证明真实联机 AI 与真人计划交接；该用例没有独立覆盖长期等待的 watchdog 定时周期。
- 回归复盘：既有用例检查 AI 能计划，未覆盖 AI 先完成而当前回合字段仍指向 AI 时恢复器对真人的判断；现有 AI 和传输规范已有相关要求，无需新增重复规范。
- 本地已修复并验证；尚未发布到生产。三条为同一状态下连续产生的不同诊断信号，分别保留记录。

### 同一对局的快速施法阶段熔断

- 反馈 `6b1032eae4c0e8d91d4600b1` 原文：`[system][online-ai-watchdog] circuit-breaker-tripped diagnostic_available`。
- 规则书第 10 页（书内第 8 页）原文：“从持有起始玩家标记的玩家开始，每名法师均有一次执行快速施法的机会。”卡面不适用，这是阶段流程。
- 现场包 partial，缺 roomId / requestId；私密回放可用：initiativeQuickcast 中阶段行动者为真人 0，当前回合字段仍为 AI 1。生产同一对局日志确认恢复器多次对已完成的 AI 发送 ADVANCE_PHASE，收到 phaseAlreadyCompleted 并触发熔断；后续生物行动阶段也存在行动者切换后错误推进。三处与上方同属恢复身份误判。
- 本地回归同时验证候选恢复和恢复后的后续推进都不会代替真人行动，AI 是实际行动者时仍保留恢复入口；定向测试通过。联机计划交接测试没有覆盖熔断计时完整周期，生产修复待发布。

## 璀璨宝石教程启动异常

- 反馈 `6b100a3be4c0e8d91d45ed81` 原文：`[auto][board-render-error] Cannot read properties of undefined (reading 'reservedCardIds')`。
- 玩家数为 2，但传入的玩家身份不属于状态中的玩家；现场包 unreplayable，私密回放未附带，历史实际身份及跨房间路径无法确认。
- 已复现并修复一条符合该现象的路径：持久化的旧房间第三席位进入两人教程，首帧会传入不存在的身份。教程入口现在只沿用当前席位中的旧身份，保留课程明确指定的身份和有效视角。效果原文不适用，本项是教程入口身份错误。
- 教程入口测试 10 项通过；真实教程入口在预置旧席位后显示牌桌并可进入下一步，定向 E2E 通过。这是重建场景，不能证明历史上报必然由它引起，故反馈保持 open，继续保留根因缺口。
