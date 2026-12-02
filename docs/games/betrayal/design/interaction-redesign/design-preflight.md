# 山屋惊魂交互重构 Open Design 设计前置包

> 目标状态：`candidate-pending-user-approval / implementation-blocked / media-generate-forbidden`
> 当前工作稿：`docs/games/betrayal/design/interaction-redesign/index.html`（`open-design-artifact.manifest.json` 指向同一当前工作稿，禁止使用冻结版本号后缀）
> 更新时间：2026-12-01

## 1. 本轮前提锁定（四项锁定）

| 项 | 锁定内容 |
| --- | --- |
| 问题对象 | 山屋惊魂（`betrayal`）PC 运行时全交互体系重构：消除开发期堆砌的顶部漂浮提示条、居中重绘第二套属性轨的毛玻璃大黑盒、纯文本武器/尸体链接、割裂的交易选牌浮盒 |
| 真相来源 | 1. 基础与 3 版规则：[山屋惊魂小黑屋第三版规则汉化整理.md](../../../../src/games/betrayal/rule/山屋惊魂小黑屋第三版规则汉化整理.md)、[betrayal-3e-rulebook-en.md](../../sources/official/betrayal-3e-rulebook-en.md)<br>2. 版式纪律与材质合同：[style-b-screen-contract.md](../../style-b-screen-contract.md)、[design-system/games/betrayal.md](../../../../design-system/games/betrayal.md)<br>3. 元件与交互裁定：[board-ui-trait-haunt-status-contract-2026-07-31.md](../../user-stories/board-ui-trait-haunt-status-contract-2026-07-31.md)<br>4. 外部参考记录：[upgrade-betrayal-presentation-audio/design.md](../../../../openspec/changes/upgrade-betrayal-presentation-audio/design.md)、[reference-comparison.md](../../../../openspec/changes/refactor-shared-pixi-map-renderer/reference-comparison.md) |
| 目标入口 / 环境 | Open Design 交互式设计稿 `index.html` + `1600×900` 无滚动条 PNG 导出（`test-results/evidence-screenshots/betrayal/open-design-current/`） |
| 验收口径 | AI 逐图视觉核验 `PASS` 后注册查看器供用户审批；用户明确选定批准前，**禁止修改 `src/games/betrayal/` 运行时代码** |

## 2. 外部参考核对与不变量迁移

注：本地查证 `Game UI Database` 返回 `403`（已在 `upgrade-betrayal-presentation-audio/design.md` 登记），本轮沿用已实玩录档的三处真实参考与项目内成熟版式合同：

| 参考来源 | 真实参考状态 | 迁移到本稿的不变量 | 明确不复制的部分 |
| --- | --- | --- | --- |
| [山中小屋第三版（yuanyigames.top）](https://yuanyigames.top/) | 实玩第 9 轮、作祟 20，覆盖探索、放房、重掷、伤害分配与结局 | 1. 合法房间直接点击移动，`?` 门位直接点击探索；<br>2. 伤害分配必须可逆、从所选轨道本体预览位置变化，而非仅靠摘要文本；<br>3. 减少模态打断，保持桌面空间上下文连续 | 不复制其纯黑扁平 CSS 棋盘皮肤 |
| [爱丽丝女王（Queen Alice）](https://onwardtool.com/queen-alice/) | 实测右键转 3D 棋桌、四周固定手牌与确认栏 | 棋桌随镜头平移/旋转/缩放自由浏览，四周探索者面板、持有区、牌堆区和底部提交入口锚定屏幕不动 | 不复制卡牌样式与列车机制 |
| Armello 雪地对局 / `style-b-screen-contract.md` | `v4` 牌桌母版与立体棋子对照 | 暗绿墙纸底 + 2D 印刷桌游边框（直边/铜金/旧纸）+ 地图本体棋子描边语义（己绿/友黑/怪红）；**禁止现代大圆角毛玻璃盒、禁止另起第二套属性轨** | 不把旧开发期的 `tableActionCueSurface` 浮盒当基线 |

## 3. 正式素材账本（全部真实项目资源，零假图替代）

| 画面主体 | 正式资产路径（`public/assets/i18n/zh-CN/betrayal/`） | 规格 / Atlas 帧 | 在本稿中的职责 |
| --- | --- | --- | --- |
| 探索者肖像与棋子 | `explorers/anita-hernandez.png`、`explorers/xia.png`、`explorers/father-warren-leung.png`<br>`tokens/explorers/anita-hernandez.png`、`isa-valencia.png`、`father-warren-leung.png` | 独立 PNG，`object-fit: contain` | `visible-subject`：左栏肖像 / 右下队友缩略 / 地图房间棋子 |
| 怪物 / 女孩标记 | `tokens/monsters/mummy.svg`、`tokens/haunts/mummy-girl.svg` | SVG 矢量 | `visible-subject`：作祟阶段地图实体 |
| 起始三联房 | `rooms/start-triple-room.png` | `2943×969`，3 等分（0 大阶梯 / 1 门厅 / 2 入口大厅） | `visible-subject`：中央棋盘主舞台 |
| 已发现与未探索房 | `rooms/room-front-atlas.jpg`、`rooms/room-back-atlas.jpg` | `6300×5400` 7×6 网格（900×900/格）：`kitchen=5`、`bloodyRoom=24`、`specimenRoom=28`、`backGround=4` | `visible-subject`：房间板块拼接与 `?` 待探索槽 |
| 物品 / 预兆 / 事件牌 | `cards/item-front-atlas.jpg`（`5400×3826` 8×3，精确边距裁切）、`cards/omen-front-atlas.jpg`（`3376×2550` 5×2）、`cards/back-*.png` | 同 `possessionAtlas.ts` 精确帧坐标（`medical-kit=4`, `map=16`, `rope=21`, `hunting-knife=17`, `omen-book=0`, `holy-symbol=4`） | `visible-subject`：左下持有区、牌堆区、交易选牌与武器选择 |
| 预兆进度长条 | `ui/trait-track-0-9.png` | 原图比例闭合长条 | `visible-subject`：右栏 `0..9` 分段大格槽预兆状态条 |
| 骰面与连续属性轨 | `dice/house-die-{0,1,2}.png`；`traitTracks` 连续轨道程序化渲染（含绿起点与骷髅死亡端） | 真实角色表 `scenarioConfig.ts` 数组 | `approved-programmatic-runtime-ui` / `visible-subject` |

## 4. 六类交互重构总账（元素存在性与删除裁决）

| 交互场景 | 现行代码坏味道（待删除） | 重构后唯一主载体与操作链 | 删除理由 / 避免重复 |
| --- | --- | --- | --- |
| **1. 日常探索与移动** | 正常基准态，但顶部偶发孤立状态 cue | 点击地图相邻绿色房间直接移动；点击相邻 `?` 槽直接触发探索；右键拖动转桌/左键拖平移 | 遵循 yuanyigames 与 `upgrade-betrayal-presentation-audio` 棋盘直选 |
| **2. 使用物品选目标 + 预览（原截图 13）** | 顶部 `急救包治疗 [探索者1] [探索者0]` 胶囊 + 中央 `440px` 浮空圆角黑盒重绘 4 条属性轨 | 点击`急救包` → 地图同房目标棋子（及右下同房队友卡）亮金框直选 → **左侧观察区直接切至被选目标并由左侧属性轨本体高亮变动格（源格划掉→目标格亮绿），不额外复写 `2→3 · 恢复至初始值` / `不变` 文案** → 底部仅显示主确认 `治疗 探索者0` + `取消` | **删除第 2 套属性预览黑框、顶部目标胶囊及轨道重复说明文字**，左栏属性轨即唯一数值与变化 owner |
| **3. 同房交易选牌与报价** | 地图中央悬浮半透圆角“对方持有物”框 + 底部长条“与探索者0：你给出…” | 选中同房对象后，**左下己方持有区直接高亮选给出牌；地图下沿贴近目标展开无边框 2D 同尺度对方牌排选索取牌**；底部仅留 `[确认交换：地图 ↔ 兔脚]` + `[取消]` | 消掉中央遮图毛玻璃浮盒与重复报价文案条 |
| **4. 攻击武器声明与胜出奖惩** | 武器选择/搜刮尸体塞在顶部 `11px` 纯文字小排；胜出抉择顶部弹大文字墙、底部弹毛玻璃框 | 选中攻击目标后，**武器直接绑定在左下当前持有区武器牌本体**（与`徒手`同排切换，新武器卡面标`下回合可用`）；攻击胜出时在**目标附近/底部操作带同层呈现`造成 2 点伤害`与可偷走牌面直选**，删除顶部重复横幅 | 武器即手持卡牌本身，不再脱离持有区在顶部造第二排纯文本入口 |
| **5. 伤害分配** | 居中 700px 厚黑大模态框遮死全屏棋盘，再造 2 条长轨道 | **伤害分配直接在左侧受损者自己的力量/速度属性轨本体上完成**（合法属性轨道亮起，右端内联 `[-]` `[+]` 步数按钮，轨道内部直显扣减落点与`临界/死亡`警标）；桌面仅保留轻量来源余量浮条 `木乃伊攻击 · 尚余 0/2 点` + `确认分配` | 保持棋桌与战局完整可见，消灭第二套居中长轨道弹窗 |
| **6. 探索前圣符/神像与重掷** | 9 个小方格和声明条漂在屏幕最上方 | 沿用本项目 [eventChoiceSurface.tsx](../../../../src/games/betrayal/eventChoiceSurface.tsx) 既有的 `open-table` 开放牌桌大卡决策规范（及 [杀戮尖塔选牌参考](../../../../.agents/skills/game-ui-design/references/reference-cases.md)）：居中半透压暗舞台左侧展示 **248px 完整可读圣符正面卡图**，右侧单列平铺选项与单收口确认按钮 | 对齐既有大卡弹窗规格，取消不可读的 `34×64px` 缩略图小气泡与顶部悬浮碎片条 |

## 5. AI 视觉门禁清单（导图后逐张核验）

1. 视口严格 `1600×900`，`overflow: hidden`，零滚动条、零裁切、零按钮文字换行断字。
2. 暗绿墙纸底 + 直边铜黄/旧纸桌游语法一致，**无现代大圆角毛玻璃大弹窗**。
3. 所有探索者、房间板块、物品/预兆卡牌、0–9 预兆条均来自真实正式素材或精确 atlas 裁切，宽高比不变形。
4. 没有任何信息被画两遍（无第二套属性轨预览、无顶部复写长横幅、无纯文本武器列表）。
5. 6 张整屏截图各自只呈现当前状态的唯一焦点与清晰下一步动作。
