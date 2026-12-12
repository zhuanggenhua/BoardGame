# 王权骰铸奖励骰与出牌响应

- 线上系统反馈 `6b127367906e924e1a2d4930` 原文 `[system][online-ai-watchdog] unsatisfiable-interaction-auto-skipped no-legal-actions`。结构化现场为 partial，缺 roomId；私密回放可用，仅在内存消费。
- 野蛮人“精力充沛！”中文卡图 `public/assets/i18n/zh-CN/dicethrone/images/barbarian/compressed/ability-cards.webp` 第 0 槽原文：“投掷1骰：如果投出[星]，治疗2并对1名对手施加脑震荡。否则抽取1。”运行文案 `public/locales/zh-CN/game-dicethrone.json` 与效果数据 `src/games/dicethrone/heroes/barbarian/cards.ts` 第 0 槽映射一致。
- 现场骰主为 AI 1，`afterCardPlayed` 窗口当前响应者为 AI 2；历史错误把 AI 1 的等待视作无合法操作并取消奖励骰。提交 `29e4b4dc7` 于该反馈后在 `src/games/dicethrone/ai.ts` 为当前响应者之外的骰主返回等待，不生成取消。
- 本轮未重复修改该修复。按现场在内存执行，AI 1 无动作、AI 2 合法让过；随后 AI 1 确认骰子，产生 `BONUS_DICE_SETTLED` 与 `CARD_DRAWN`。测试使用独立随机源，未证明历史后续随机流。现有 `bonus-dice-response-ownership.test.ts` 1 项通过，覆盖实际出牌、响应、等待、确认和交互收口。未进行浏览器现场验收，也未确认生产部署版本。
- 本轮核查发现已有修复覆盖历史故障，故按当前代码与原始状态直接验证结案，不宣称本轮重新编写该修复。
