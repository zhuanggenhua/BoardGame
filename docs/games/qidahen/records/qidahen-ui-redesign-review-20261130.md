# 七大恨（Qidahen）桌面端 UI v2 重构实施与视觉验收记录（2026-11-30）

- 对应设计包：[qidahen-ui-redesign-design-pack-20261129.md](file:///d:/gongzuo/webgame/BoardGame/docs/games/qidahen/records/qidahen-ui-redesign-design-pack-20261129.md)
- 最终验收证据目录：`evidence/qidahen/iteration-review-20261113/20261130-ui-v2-r05/desktop`

## 1. 实施范围与视觉落点

本次按用户批准的 v2 方案完成了桌面端 HUD、地图浮层、手牌共址支付条与右侧军事抽屉的全面重构：

1. **统一明清玄木金边视觉体系**（[qidahenTheme.ts](file:///d:/gongzuo/webgame/BoardGame/src/games/qidahen/ui/qidahenTheme.ts)）
   - 新增统一表面与边框 token：`imperialRibbon`、`imperialChip`、`imperialChipActive`、`ebonyDrawer`、`ebonyHeader`、`parchmentOption`、`parchmentOptionSelected`、`cinnabarCta`、`ghostBronzeBtn`、`goldRim`、`goldRimSoft`、`cinnabarRim`。
   - 统一主次 CTA 层级：执行/战斗确认采用朱红渐变主按钮，列表备选采用暖羊皮纸扁平按钮，取消/返回采用铜金描边幽灵按钮。
2. **顶部连续皇朝命令带 & 右上朝鲜牌区与视口复位收口**（[Board.tsx](file:///d:/gongzuo/webgame/BoardGame/src/games/qidahen/Board.tsx)、[MapViewportControls.tsx](file:///d:/gongzuo/webgame/BoardGame/src/games/qidahen/ui/MapViewportControls.tsx)）
   - `PlayerFloat`、`KoreaZone`（转为横向紧凑双卡槽 `w-[132px]`）与 `MapViewportControls` 合入顶部 `y: 12..70px`、`x: 590..1904px` 连续命令带，彻底避让左侧轮盘（右缘 `574px`）及右上聊天悬浮按钮（`[data-fab-id="chat"]` 位于 `y: 80`）。
   - 为 `PlayerChip` 扩充单卡净宽并收紧徽章尺寸，修复“林丹-呼图克图(12)败×1”与“本年先手”并存时的截断问题；左侧保留年度徽章（`board.player.yearRoundBadge` / `board.player.victoryGoalHint`）。
3. **左翼轮盘配色收敛与纪年卡左缘收拢**（[Board.tsx](file:///d:/gongzuo/webgame/BoardGame/src/games/qidahen/Board.tsx)）
   - `WheelPanel` 增加 1px 古铜内框线并将可落点高亮从刺眼荧光绿收敛为青玉暗绿 + 铜金/朱红高亮；`ChronologyZone` 向左挪至 `left-[16px]` 并包裹深木金边护套，让出宣府/大同地图视域。
4. **地图人口圆印与兵牌选中高亮降噪**（[QidahenMapPopulationLayer.tsx](file:///d:/gongzuo/webgame/BoardGame/src/games/qidahen/ui/QidahenMapPopulationLayer.tsx)、[Board.tsx](file:///d:/gongzuo/webgame/BoardGame/src/games/qidahen/Board.tsx)）
   - 将高饱和亮黄方块人口标改为深古铜圆形印记（`rounded-full`，暗铜底 + `#ffe566` 数字与金环），不遮挡底图印刷地名；兵牌交互外发光改为克制的青玉铜金轮廓。
5. **底部手牌高可读露头与手牌上方共址支付条**（[Board.tsx](file:///d:/gongzuo/webgame/BoardGame/src/games/qidahen/Board.tsx)、[QidahenHandInteractionTray.tsx](file:///d:/gongzuo/webgame/BoardGame/src/games/qidahen/ui/QidahenHandInteractionTray.tsx)）
   - `HandZone` 默认底距从 `-50%` 抬高至 `-32%`（常驻露出约 68% 牌面与完整牌名/规则要点），同步更新 `HandCard` 悬停抬升距为 `Math.round(height * 0.32)` 与滚轮控制条高度。
   - `QidahenHandInteractionTray` 从右上抽屉移至手牌正上方居中共址停靠（`bottom = CARD_DIMENSIONS.hand.height + HAND_CARD_SELECTED_LIFT + 12 = 309px`，实测保留对悬停抬升手牌右上角放大镜按钮的指针点击净空）。
6. **右侧军事上下文抽屉统一与战术牌槽位收敛**（[Board.tsx](file:///d:/gongzuo/webgame/BoardGame/src/games/qidahen/Board.tsx)、[QidahenTurnChoicePanel.tsx](file:///d:/gongzuo/webgame/BoardGame/src/games/qidahen/ui/QidahenTurnChoicePanel.tsx)、[QidahenDispatchRoster.tsx](file:///d:/gongzuo/webgame/BoardGame/src/games/qidahen/ui/QidahenDispatchRoster.tsx)、[QidahenRecruitTrainingPanel.tsx](file:///d:/gongzuo/webgame/BoardGame/src/games/qidahen/ui/QidahenRecruitTrainingPanel.tsx)、[QidahenBattlePreparation.tsx](file:///d:/gongzuo/webgame/BoardGame/src/games/qidahen/ui/QidahenBattlePreparation.tsx)、[QidahenFactionActionButton.tsx](file:///d:/gongzuo/webgame/BoardGame/src/games/qidahen/ui/QidahenFactionActionButton.tsx)、[QidahenOperationBanner.tsx](file:///d:/gongzuo/webgame/BoardGame/src/games/qidahen/ui/QidahenOperationBanner.tsx)）
   - 将 `ACTIONS_DOCK_TOP` 调至 `146`、`ACTIONS_DOCK_RIGHT` 调至 `28`、`ACTIONS_DOCK_WIDTH` 调至 `368`、`ACTIONS_DOCK_HEIGHT` 调至 `636`，统一 `QidahenHandActionControls`、`QidahenDispatchRoster`、`QidahenTurnChoicePanel`、`QidahenRecruitTrainingPanel` 与 `ActionsZone` 所有交互卡皮肤。
   - 将 `selectedTacticCardId` 状态提升至 `QidahenBoard`，把 `qidahen-tactic-card-selection-panel` 直接内嵌进 `qidahen-raid-intent` 的 `QidahenBattlePreparation` 与战斗 CTA 之间，取消地图中部悬浮条。

## 2. 验证结果汇总

- **TypeScript / 规范 / i18n**：
  - `npm run typecheck -- --pretty false`：通过（exit 0）
  - `npm run spec:lint`：`spec-lint: OK`（exit 0）
  - `npm run i18n:check`：`i18n-check: no missing keys detected.`（已补充 [zh-CN](file:///d:/gongzuo/webgame/BoardGame/public/locales/zh-CN/game-qidahen.json) 与 [en](file:///d:/gongzuo/webgame/BoardGame/public/locales/en/game-qidahen.json) 的 `board.player.yearRoundBadge`、`board.player.victoryGoalHint`）
- **单测（Vitest）**：
  - `handInteractionTray.test.tsx`、`handActionControls.test.tsx`、`populationLayout.test.ts`、`mapWheelPlacement.test.ts`、`tutorialTurnInput.test.tsx`、`annualTutorialLocale.test.ts`：6 文件 22/22 全部通过。
  - `Board.test.ts`：207/208 通过；唯一失败项 `Board.test.ts:18`（`REQUIRED_TEST_IDS` 校验旧串 `'boxShadow: resolvedBoxShadow ?? (tokenScale < 1'`）经 `git show HEAD:src/games/qidahen/Board.tsx` 核实为改动前即存在的历史遗留断言（`HEAD` 已重命名为 `tokenOutline`）。
- **桌面端全流程真实浏览器 E2E（`20261130-ui-v2-r05`）**：
  - `e2e/qidahen/qidahen-annual-tutorial.e2e.ts`（`desktop 从正式教程入口走完核心行动、年中、新年与次年训练`）：**PASS**（exit 0，耗时 8.0m，`sourceIdentity` `COMPLETE`）。
  - 注：`e2e/qidahen/first-step.e2e.ts` 中 `桌面端显示真实地图并保持轮盘/手牌/牌堆布局` 因旧断言校验 `songjin` 文案 `'皮岛 · 大明'` 与领域当前命名 `'东江 · 大明'` 不一致而未通过，属既有历史测试差异。
- **关键截图逐帧视觉审查结论（`r05` 实图）**：
  - 在线查看器：`http://127.0.0.1:4867/?key=622c13b8017b`（`MEDIA_COUNT=66`，`source-review-manifest.json` 已校验）。
  - 独立视觉审查子代理核查了 8 张核心阶段截图（`00-frontier-goal.png`、`11-recruit-payment-hover.png`、`15-recruit-troops.png`、`20-dispatch-troops.png`、`27-tactic-card-selected.png`、`35-occupy.png`、`55-new-order.png`、`64-finish.png`）：
    - 已确认达标项：顶部命令带与三势力（含 `林丹-呼图克图(12)败×1`、`本年先手`）、朝鲜牌库/弃牌与复位按钮全部清晰无截断且不遮挡右上黄色聊天气泡；左翼轮盘、纪年卡、抽牌/弃牌堆无重叠；`11` 悬停银两、`27` 已选鸳鸯阵、`55` 人物缩略图上的放大镜均清晰可点；右侧全部军事抽屉（征兵、调度、战斗准备与内嵌战术牌条、战后占领、人物打出）与教程气泡互不盖住；地图人口圆印、棋子与文字对比度清晰。
    - 独立审查同步指出的细节：未悬停手牌按底部停靠抽屉设计保留底缘露头（约 68%），多牌横向滚动时最两侧牌在翻页箭头附近裁切；`11-recruit-payment-hover.png` 中悬停推荐牌与上方共址支付条/教程气泡间距较紧凑（约 0~14px，无功能遮挡或文字覆盖）；`35/55/64` 中蒙古栏同时展示人物败北明细与派系总 `败×1` 徽章；`35-occupy.png` 左上缩放角标短暂盖住底图最左上角印刷边字 `执`。
