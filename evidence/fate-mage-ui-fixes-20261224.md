# Fate 与法师战争对局修复记录

> 后续收尾：法师战争历史冷却黑块按用户明确决定结束追查，旧根因仍未确认；具体关闭原因与已补定位能力见[历史反馈收尾](feedback-closeout/user-requested-close-20261224.md)。不将其对应到其它游戏的线上反馈ID。

> 2026-12-24 更新：当前有效图组为两个游戏各自的 `ui-fixes-20261224-r3`。原 Fate 首组因多人进入容量为1的侦察区已撤销 PASS；R2 为纠正后的历史基线。

范围来自旧线程 `01a29e1c-79b6-7851-99be-1cb8a7d7bd58` 的最后纠正，以及当前“继续任务”。目标环境为本地正式在线牌桌，Fate 与法师战争分组交付。没有提交、部署或改动分支。工作区原有 Unmatched 修改保留。

## 已锁定的结果

| 对象 | 结果与根因 | 直接证据 |
| --- | --- | --- |
| Fate 宝具 | 保留未就绪直接跳过、不补播的原语义；加载失败、尚未就绪、启动失败及 WebGL 不可用有原因提示。角色 runtime 生命周期修改与预加载错误记录保留。 | `e2e-1798072764690-fvcl2y` 正常宝具 1/1；`e2e-1798073050418-c5gjqe` 加载失败 1/1。正常演出五帧、未播放提示一帧均已读原图。 |
| 对手特写与本人固定检视 | 对手确认出牌触发持续可读特写，手动关闭；本人固定检视不被对手出牌或阶段变化清空。常规技能牌也纳入特写。 | `e2e-1798076577627-zwa5ns` 对手连接真实提交确认，固定检视前后、关闭检视阅读两张牌、关闭特写四图。 |
| 特写事件真相 | 新 `ATTACKS_CONFIRMED.publicCards` 在权威执行时保存公开普通牌、技能牌的名称及实际图片引用，排除暗置牌。离场后不再依赖当前手牌猜图。历史事件只可读取仍公开的同一对象。 | `normal-attacks.test.ts` 新增公开快照/技能/暗置保密/离场保留领域验证。 |
| 侦察 | 原始中心为印刷侦察区域中心，只允许一人。错误新增的多人网格已撤回，正式容量仍为1。 | 主源《前情提要与内容物介绍》161行；新跑次 `e2e-1798076577627-zwa5ns` 使用0号侦察、其余玩家战场的合法前态。 |
| 战果头像 | 单人头像填满印刷圆格；双人与三人同格头像扩大、仍可分辨。 | 默认视角与自由查看战果轨的整屏图。 |
| 黑泥与直接战果 | 黑泥实际扣魔力并增加战果，紫色加二归属本人战果轨头像。另修复旧直接加分计时键误控制后续战斗换轮跳字的问题：换轮分支将变化与其无计时身份成组传入。 | 黑泥同一房间真实按钮动作，魔力 **4→2**、战果 **6→8**；前、跳字、退场后三图。 |
| 本人淘汰 | 原实现引用不存在的 `feedback.playerEliminated`，现场直接显示键名；改为现有 `error.playerEliminated`。 | 旧失败跑次 toast-history 记录原键；最新跑次从 `eliminated=false` 真实结算至 `true`，中文提示和继续观战三图。 |
| 法师战争缩放 | 最小缩放由 60% 放宽至 35%。 | `e2e-1798073139255-fp4tmz` 真实滚轮缩小至 35% 的整屏图与记录。 |
| 法师战争预览 | 完整卡面右侧显示正式关键词解释；已有14个词条中英文按本地原规则复核，另补行动/攻击机制与伤害类型修正。 | 钢爪灰熊完整卡面右侧含穿刺与霜冻−3整屏图；正式配置负责匹配声明，中英解释缺键在加载时抛出可定位错误。 |
| 法师战争冷却 | 本轮真实守卫后显示完整圆形冷却标记，未复现历史独立黑方块。**不宣称已找到或修复历史黑块根因。** | 行动前/后、200% 自由放大图；权威状态 `actionReady: true→false`、`guarding: false→true`。原 PNG 与运行时 WebP 均 329×329、角像素透明、alpha 范围 0–255，压缩未丢透明。 |
| 法师战争部署提示 | 没有待召唤法术时提示可以结束部署，真实结束后等待对手。 | 部署前后两图，权威 `phaseReadyPlayerIds` 从不含本席变为包含本席。 |

## 幸运规则结论

幸运原规则允许选择使用。此前把“激活”直接解释为被动生效的方案已撤回；用户再次明确“继续”后，现实现默认自动代为发动，并保留卡旁关闭与手动发动。偏好按本人保存，换轮保留；关闭不撤销已经发生的规则效果。

真相源为 `src/games/fate-domination/intake/rules/chm-进行一场圣杯战争.md`：502 行说明打出后激活，**可以使用**阶段能力；566 行把“打出”与“使用阶段能力”分别定义为使用卡牌；796–801 行说明玩家**可以**使用战斗能力，非被动能力需要激活才可使用。激活是使用前提，不等于已发动。幸运原卡没有“被动/”标记。

侦察容量依据 `chm-前情提要与内容物介绍.md` 161行：“【魔术工房】的玩家限制为4人。【侦察】的玩家限制为1人。战场上的空间是无限的。”原先从战斗结算句“所有玩家”推导多人容量是错误的，不能用结算章节替代地点容量章节。

原始取证助手只注入状态，没有校验容量，导致截图成功被误当成合法场景。现扩展已有 `openFateRepresentativeBoard` owner：在 prepare 前保存正式容量，在注入前拒绝超容，不创建第二套游戏状态或修改规则。新跑次6/6通过，其中原始多人侦察前态被注入前检查拒绝；移动与常规攻击26项通过；typecheck通过。新14图已逐张重审，既有6张宝具图未受此变更影响，按原像素和原来源沿用。原组只保留为撤销的历史证据。

旧手动发动、抵挡贯穿心脏及结算后关闭窗口的用例在 `e2e-1798034561385-gmbugo` 通过。本轮自动辅助使用真实 `ACTION_PASSED` 进入战斗的权威生命周期，复用现有 `PLAY_SKILL` 的资格、次数、抑制、费用和事件。原幸运和正式复制幸运都已在在线页面操作开关、进入战斗并确认实际使用记录。没有把行动阶段的直接败北改成自动保护。

## 本轮继续实施

- 非地利棋子竖排，按房间高度及人数调整棋子与威力标记尺寸，避免六至七席重叠。地利位置与侦察单中心不变。
- 法师战争正式配置 `data.cardGlossary` 持有匹配声明，本地化词典持有唯一解释正文。收集可见卡面文字、攻击动作/范围与施法速度，去重后由预览统一显示。缺配置或中英词条键会在加载时失败，避免静默漏项。
- 钢爪灰熊已显示穿刺、快速行动、完整行动、近战及霜冻−3。霜冻修正攻击骰数量及效果骰结果，不能误写成直接减伤。纯伤害类型不当作抗性。
- 当前相关回归 **45/45**；最新 `npm run typecheck`、`npm run spec:lint`、OpenSpec严格校验通过。
- 独立审查最终通过；复制牌缺开关、施法速度未收集和七席威力标记重叠三项已修复，并分别由正式在线操作、配置回归与原图核验覆盖。审查没有代替主助手核图或声称重跑测试。
- 在线跑次：`e2e-1798078532663-pn7j8w` **7/7**；密度补拍 `e2e-1798078962382-93rkp9` **2/2**；复制幸运 `e2e-1798079307741-7ydpwj` **1/1**；法师战争 `e2e-1798078787236-5jm1c2` **2/2**。中间一次密度启动因误传 `--grep` 参数而未启动用例，已按运行器位置参数更正；未把该启动失败计作通过。

## 验证与前置防错

- 规则与数据：8 个目标文件累计 **73 个不同用例通过**；FGO 事件、资源、预加载生命周期另 **17 个通过**。第一次运行新快照测试错误地从 replay adapter 的空 EventStream 取事件，修为读取正式返回的 `result.events` 后，normal-attacks 17/17 通过。没有为该夹具错误修改产品逻辑。
- `npm run typecheck` 通过；`npm run spec:lint` 通过；五个改动测试文件的 testing-structure-guard 通过；相关 `git diff --check` 通过。
- 复用 `scripts/verify/i18n-check.ts` 的引用解析和缺键检查，原淘汰键在中英均被拦截，新键无缺失；原错误和修后结果见 `temp/fate-mage-i18n-report.json`。这是静态引用校验，不是 UI 文案断言。
- 已删除胜利轨、卡牌特写和法师战争两个只检查外观的用例，并删除本轮新增的 `+2` 显示断言。保留正式玩家动作与游戏状态验证；截图取证脚本不进入 CI 外观门禁。
- 独立审查者 `/root/fate_luck_review_retry` 对本轮代码、事件隐私和14词条复核后放行。原始媒体由主助手逐张读取，视觉与规则验证分开。
- 现有规范已要求完整读取规则、真实取证及不冻结 UI 外观；本轮没有再追加重复规范。工作区上轮已经按用户纠正调整的规范保留。

实际执行的 Vitest 命令：

```powershell
node scripts/infra/vitest-cli-safe.mjs run src/games/fate-domination/__tests__/normal-attacks.test.ts src/games/fate-domination/__tests__/basic-stage-abilities.test.ts src/games/fate-domination/__tests__/piercing-heart.test.ts src/games/fate-domination/__tests__/ai.test.ts src/games/fate-domination/__tests__/lancelot-copy.test.ts src/games/fate-domination/__tests__/transport-privacy.test.ts src/games/fate-domination/__tests__/player-view.test.ts src/games/mage-wars/ui/__tests__/keywordExplanations.test.ts --configLoader native --pool forks --no-file-parallelism --maxWorkers 1
node scripts/infra/vitest-cli-safe.mjs run src/games/fate-domination/__tests__/normal-attacks.test.ts --configLoader native --pool forks --no-file-parallelism --maxWorkers 1
node scripts/infra/vitest-cli-safe.mjs run src/games/fate-domination/ui/__tests__/fgoEffects.test.ts src/games/fate-domination/fgo-runtime/__tests__/fgoPreloadLifecycle.test.ts src/games/fate-domination/fgo-runtime/__tests__/fgoAssets.test.ts --configLoader native --pool forks --no-file-parallelism --maxWorkers 1
```

## 媒体与边界

- [Fate 当前28张整屏图](fate-domination/ui-fixes-20261224-r3/README.md)，10条独立行为链，22张本轮原图、6张未受本轮影响的宝具历史原图。
- [法师战争当前7张整屏图](mage-wars/ui-fixes-20261224-r3/README.md)，2条本轮独立行为链。
- 两组各自包含源身份、真实状态记录、中文索引、逐图审查和 PASS 清单，并通过 `verify:e2e-evidence`。复制图片没有改变像素，SHA-256 与原始跑次一致。
- 使用正式在线房间和合法代表态，入场后按记录执行真实按钮、鼠标或对手连接命令；不是自然从建局完整玩到终局的验收。
- 视口为桌面 1920×1080，正常宝具1280×800、加载失败1366×768。移动端、生产部署与历史黑方块根因未覆盖。
- 已补充生产全部状态回查：按游戏标记有19条真人历史反馈，Fate3、召唤师战争16；开放/处理中0。本轮没有写回状态，未把终态当作重新验收。[逐条原文与既有处理、流程缺口和回查边界](feedback-closeout/fate-summoner-flow-review-20261224.md)。召唤师战争16条未逐条重验，不声明完整历史反馈收口。
