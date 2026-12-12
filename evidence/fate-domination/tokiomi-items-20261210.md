# 远坂时臣道具链路

- 规则来源：`src/games/fate-domination/data/demo-data.ts` 的粗心导师，以及 `intake/catalog/first-batch-master-aux-ocr.md` 四张道具的 locked 中文原文。
- 运行时权威：`domain/tokiomiItems.ts` 统一使用资格、回合轮次使用记录和四件道具的领域结果；轮末随正式轮次清理。攻击消耗复用 `fateAttackManaCost`；失魔使用 `changeFateMana`。
- 魔导书：借用者弃两张 → 借用者查看牌库并取一张 → 时臣弃一张。每一步独立 Choice Request，决策席位和候选在玩家投影中隔离；牌库为空或手牌不足时不可启动；时臣无可弃手牌时结束。查看牌库会清除可撤回历史。
- AI：普通行动使用同一资格校验枚举道具；每个魔导书决策由对应席位的 legal actions 响应。无 watchdog 或真人代选逻辑。
- 覆盖：`master-tokiomi.test.ts` 走正式领域/引擎管线，核对跨玩家交接、非法响应、玩家视图、战果、折扣、地利、AI、日志和轮次刷新；`master-tokiomi-board.test.tsx` 核对道具入口与两张弃牌确认。
- 视觉：本环境内置浏览器宿主不可用，备用浏览器无法启动独立后台；本轮尚未取得真实页面截图，未作视觉通过结论。
