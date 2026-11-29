# 七大恨教程文案重构与商业参考复核记录（2026-11-29）

## 1. 背景与规范修订

针对此前桌面端教程跑图 `20261127-right-all-full-r05`（80 步，66 张 UI 截图）暴露的文案问题——包括未先交代规则直接引用衍生结果（如「破败则变平原」）、提前抛掷当前不需要的未来规则、部分静态文案过长或与 `*-dynamic` 运行时键不一致——本轮先更新跨游戏规范与工作流入口，再重写双语文案：

- 规范真源：[`tutorial-design.md`](../../../../.spec/knowledge/standards/tutorial-design.md) 第四节新增「先规则前提，后操作解释；禁止未教术语偷渡」与「只服务这一秒的决定，不捎带未来用途」。
- 工作流入口：[`tutorial-workflow/SKILL.md`](../../../../.spec/skills/tutorial-workflow/SKILL.md) 新增「先规则后解释与极简自查」自检项并回链规范正文。

## 2. 商业参考实测观察

1. **Dire Wolf Digital《Root》中文教程**（Bilibili `BV1wr421n7Ct` / `BV1ui4y1v75C`）：
   - 纯动作指示约 11–26 字，新规则解锁约 19–49 字，单步通常 1–2 句。
   - 不复读按钮字面文案，只在触发或做决定那一刻交代直接生效的规则，不提前预告后续用途。
2. **Board Game Arena《Great Western Trail: El Paso》在线教程**（`https://en.boardgamearena.com/tutorial?game=elpasogwt`，实操前 10 步；同期探测的 `throughtheages` 与 `twilightstruggle` 教程 iframe 返回 BGA HTTP 500 报错未能加载）：
   - 全局框架与当前步微规则前置（Welcome 与 Step 1–5 交代目标与界面开关，Step 8 先给首回合规则再进 Step 9 点击），但非即时细则全部延后。
   - 纯指向操作步极短（Step 9 仅 2 句 15 词）；有二选一决策时在操作前点明分支原因（Step 10）。
   - 不复读冗长按钮文本（Step 10 顶栏按钮原名达 11 词），而是用红色/蓝色虚线框与同色指代词（`this objective.`、`confirm`、`this space`、`here!`）建立空间映射。
   - 教训观察：Step 6 气泡曾遮挡弹窗 Confirm 按钮、Step 10 建筑悬停卡会压住教程气泡，进一步印证七大恨在右侧/底部面板同时出现时必须通过真实截图复核防遮挡。

## 3. 七大恨年度教程文案改动要点

已同步重构 [`public/locales/zh-CN/game-qidahen.json`](../../../../public/locales/zh-CN/game-qidahen.json) 与 [`public/locales/en/game-qidahen.json`](../../../../public/locales/en/game-qidahen.json) 中的 `tutorial.annual.steps`（保留 `QIDAHEN_ANNUAL_TUTORIAL.revision = 30`、全部步骤 ID、动态 key 与 E2E 断言锚点 `人形旁的数字是当地人口`）：

- **去未来概念、补全规则前提**：
  - `reclaim-action` / `reclaim-target` / `reclaim-target-dynamic`：去掉当前用不上的「供养上限」，聚焦「年中时人口多于部队的己方区可抽 1 牌」。
  - `maintain-shanhai` / `abandon-jinzhou` / `abandon-inner-wall`：先交代「完整城市可躲 2 支兵守城，普通平原战场宽度为 3；长城把外侧进攻宽度压到 1，破败后放宽到 3」，再给出弃牌保卫或暂弃的决策原因。
  - `season-upkeep-*` 与 `upkeep-*`：明确本土/非汉人区/朝鲜/友好/围城各自的耗损触发条件与「不可移除（朝鲜只能弃牌）」边界。
- **消除术语偷渡与叙事断层**：
  - `diplomacy-target` / `diplomacy-target-dynamic`：先定义正反控制标记（「友好」算中立但可通行驻守，「附庸」算己方控制），再操作外喀尔喀部。
  - `dispatch-troops` / `dispatch-troops-dynamic` / `battle-roll-dynamic` / `claim-year` / `new-order` / `training-action` / `training-payment`：按规则书 Ver 1.3 与当前屏幕可见状态逐一交代战场宽度、炮兵不占宽度与不承伤、伤亡降级、野战同数守方胜、纪年卡平局顺位判定与弃牌公式（一半向上取整）、朝鲜牌弃回右上朝鲜弃牌堆等前提。
- **对齐静态键与 `*-dynamic` 键**：保证被 `SELF_EXPLANATORY_INPUTS` 隐藏或运行时覆盖的静态 key 也与新文案风格一致，不再遗留早期长段落模板。

## 4. 桌面端 E2E 跑图与几何回归修复

1. **首次跑图发现的问题**：`dispatch-target` 因初始新文案达 35 字，在 `tooltipMaxWidth: 205` 下气泡高度增至 `209px`，被避让算法下推导致与 `city-region-7` 区域像素距离达 `79.6px`（超过 `<= 64px` 断言）。
2. **修复与最终跑图**：将 `dispatch-target` / `dispatch-target-dynamic` 收紧为 17 字决策提示（`选己方地区调兵集结，选敌方地区开战。`），把「守方骑兵可在战前避战」归位到随后触发的 `defender-response` / `defender-response-dynamic`，并同步收紧 `diplomacy-target*`、`hire-target-first-dynamic`、`season-upkeep-*`、`training-practice-recruit` 等窄锚点提示。
3. **验证结果（`20261129-copy-refactor-r02`）**：
   - `desktop 从正式教程入口走完核心行动、年中、新年与次年训练` 通过（80 步，66 项截图/媒体，`sourceIdentity: COMPLETE`）。
   - 图集目录：`evidence/qidahen/iteration-review-20261113/20261129-copy-refactor-r02/desktop`
   - 已核查关键变动帧（`23-dispatch-target.png`、`26-tactic-card.png`、`35-occupy.png`、`38-diplomacy-target.png`、`40-hire-action.png`、`41-hire-target.png`、`43-new-year.png`、`44-maintain-shanhai.png`、`45-abandon-jinzhou.png`、`46-abandon-inner-wall.png`、`48-upkeep-datong.png`、`49-upkeep-yehe.png`、`52-upkeep-pyongyang.png`、`54-claim-year.png`、`55-new-order.png`、`56-year-character.png`、`58-training-action.png`、`62-training-recruit-target.png`、`64-finish.png`），均无遮挡、截断或重叠回归。

