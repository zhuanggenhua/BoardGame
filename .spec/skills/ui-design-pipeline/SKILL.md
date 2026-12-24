---
name: ui-design-pipeline
description: "玩家可见新 UI 或明确要求改版时的设计生成链路；不用于既有 UI 缺陷修复与恢复。"
---

# UI Design Pipeline

本 skill 是新增玩家可见 UI 与明确界面改版的设计工作流；先看参考、出可审设计稿并通过自审后再落地。长期质量红线与门禁正文以 [`ui-change-gates`](../../knowledge/standards/ui-change-gates.md) 和 [`ui-ux`](../../knowledge/standards/ui-ux.md) 为准。既有 UI 缺陷修复与恢复不进入设计提案流程，按原有界面合同修复，并使用 [`ui-audit-loop`](../ui-audit-loop/SKILL.md) 验收受影响结果。

## 使用场景

- 新增玩家可见 UI，或用户明确要求改版、重做既有界面时，走本流程。
- 既有 UI 的缺陷修复与恢复不属于新设计：修复动画、预览、提示、素材 / 事件接线、尺寸或布局错误，且目标是让现有界面按原有用途正常工作时，直接在既有 owner 修复并按 [`ui-audit-loop`](../ui-audit-loop/SKILL.md) 验收；不因称为“返工 / 返修”而要求外部参考、设计稿或重新拍板。
- 修复只有在证据表明必须新增 UI 能力、改变已确认的布局 / 交互合同，或用户明确把目标改为界面改版时，才对新增或改版部分进入本流程；范围外原界面继续按缺陷修复处理。

## 固定三段式执行顺序（不可跳过）

### 阶段 1 · 找真实参考并交用户把关
1. 按 [`conversation-handoff-target-lock`](../../knowledge/standards/conversation-handoff-target-lock.md) 锁定目标对象、真实入口与素材真相源（**必须先盘点仓内已有正式卡面/立绘/图标素材**，禁止忽略正式素材去画纯文字黑框）。
2. 按 [`game-reference-selection`](../../knowledge/standards/game-reference-selection.md) 与 [`ui-change-gates · 开工门槛`](../../knowledge/standards/ui-change-gates.md#开工门槛) 采集真实成熟商业产品的操作态截图（来源索引见 `references/reference-sources.md`）。
3. **只吸收机制与层级，不机械照搬外壳坐标**：记录参考中哪些载体形式可迁移、哪些因本游戏席位/容器结构不同不能照搬。
4. 通过 [`show-image-to-user`](../show-image-to-user/SKILL.md)（`--source-review --no-open`）把参考原图直接交给用户查看；用户确认方向后再出设计稿。

### 阶段 2 · 产 PC 端高保真设计稿并过四问自审
1. **默认只先出 PC 端（`1280×720` 或项目 PC 基线）高保真可视化设计稿**（优先使用真实牌桌底图 + 真实正式卡牌素材制作 Open Design HTML 设计稿或 Stitch 设计稿），**严禁跳过设计稿直接写业务实现代码**。
2. 必须严格满足 [`ui-change-gates · 设计稿四条硬门禁`](../../knowledge/standards/ui-change-gates.md#设计稿与既有布局基线)：
   - **卡面主体肉眼可读**：凡需玩家读卡或做选择的卡牌/道具，展示宽度足够大（默认 ≥ `200px`），不缩成糊字缩略图。
   - **零二次描述**：卡面已清晰可读的标题、技能效果、规则说明，卡外绝不再用文字段落或长文案按钮复写；卡外只放极简动作触发。
   - **顺应宿主自然空位**：徽章、图标、触发器优先落在宿主容器内部自然空位，严禁为了“醒目”或模仿参考而悬空挂到卡片边框外面破坏和谐。
   - **同屏严格去重**：执行 [`ui-change-gates`](../../knowledge/standards/ui-change-gates.md) 的跨层同屏去重红线，不复抄席位已有数值、不复读标题前缀。
3. **送审前强制逐张亲看原图做“四问审美自审”**：
   - 构图和谐协调吗？有无悬空、错位、盖住底图残影或生硬拼贴？
   - 卡牌里的印刷文字不放大能直接读清吗？
   - 有没有把卡面或席位已有信息二次复写？
   - 去掉开发标注条后，像不像成熟商业游戏界面？
   - **任一为“否”，立刻改稿重渲，绝不把半成品交用户。**
4. 仅交付精简、干净的设计稿看图器链接（不含移动端混装），等待用户明确拍板。

### 阶段 3 · 按批准设计稿落地实现与分阶段验收
1. **先落 PC 端**：严格按用户拍板的 PC 设计稿实现代码，完成单测与 PC 端真实入口 E2E，并只交付 PC 端精简实图给用户验收。
2. **PC 通过后再做移动端**：PC 获用户认可后，再按 [`ui-responsive-layout`](../../knowledge/standards/ui-responsive-layout.md) 的**等比缩放原则**完成移动端适配与验收。

## 多方案与评估回流

- 用户要求多方案对比时，每套候选须在主焦点、交互路径或空间落位上有实质差异，不是同一母版换色。
- 用户否决设计稿或指出“不和谐 / 太小看不清 / 二次描述 / 没用素材”时，立即停手不写代码，先把当前候选降为失败候选，回到阶段 2 重做设计稿并重新通过四问自审（评分维度见 `references/evaluator-rubric.md`，契约格式见 `references/design-io-contracts.md`）。
- 相关专项入口：游戏规则转 UI 见 [game-ui-design](../game-ui-design/SKILL.md)，位图生图见 [boardgame-ui-imagegen](../boardgame-ui-imagegen/SKILL.md)，图面审计见 [ui-audit-loop](../ui-audit-loop/SKILL.md)。
