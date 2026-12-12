# 王权骰铸嵌套奖励骰行动者

- 线上自动反馈 `6b173b9797f23b6ea57d0f9f`：`[system][online-ai-watchdog] unsatisfiable-interaction-auto-skipped no-legal-actions`。结构化现场 partial，缺 roomId；私密回放可用，在内存消费。
- 武士正宗 II 中文卡图 `public/assets/i18n/zh-CN/dicethrone/images/samurai/crops/ability-cards/compressed/slot-24.webp` 的大顺效果原文：“造成7傷害並擲5顆骰子：每個[武士刀]造成1傷害；每個[頭盔]造成1點恥辱效果；骰面為[旭日]獲得1點反擊指示物”。武士完整提示板 `public/assets/i18n/zh-CN/dicethrone/images/samurai/compressed/tip.webp` 反击原文：“當玩家有反擊指示物並在對手的擲骰攻擊階段計算攻擊傷害時，可以選擇花費此指示物然後擲1顆骰子來攻擊對方，攻擊傷害力為其點數結果的½（無條件進位），此為攻擊修正。”运行文案及技能定义见 `public/locales/zh-CN/game-dicethrone.json`、`src/games/dicethrone/heroes/samurai/abilities.ts`；本次不改规则数值。
- 现场有两个嵌套骰子：父级反击骰等待 AI 1，当前子级正宗奖励骰等待真人 0。真实记录显示 AI 1 触发 `SYS_INTERACTION_CANCEL`；修复前按当前状态生成的 AI 1 行动仍是取消，决策者错误地取父提示玩家 1，而当前奖励骰属于 0。自动跳过并不等于规则结算成功。
- 修复让 AI 决策者优先消费当前权威奖励骰拥有者，父骰等待子骰完成；原有响应窗口优先级保留。原现场以测试随机源执行：先由 0 确认子骰，获得伤害与状态事件，再由 1 确认恢复的父骰，反击伤害结算并进入 main2。不是精确重现后续历史随机流，未做浏览器现场验收。
- 修复前新增用例在决策者断言处失败；修复后嵌套骰用例、现有 AI 响应窗口和在线恢复测试共 3 文件 34 项通过，测试结构检查通过。旧测试没有覆盖“当前奖励骰与父交互属于不同玩家”的嵌套状态；现有规则交互和共享状态标准已覆盖无需另立规范。未部署，线上生效未验证。
