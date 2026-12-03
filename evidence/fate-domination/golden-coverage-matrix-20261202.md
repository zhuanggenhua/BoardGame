# Fate/Domination 第一批已完成角色黄金链覆盖矩阵（2026-12-02）

## 1. 运行基线与验证命令
- 黄金链 E2E：`PW_E2E_SERVICE_REUSE=isolated node scripts/infra/run-e2e-single.mjs isolated e2e/fate-domination/online-golden-dual.e2e.ts` -> **1 passed (9.5m)**
- 单元/组件回归：`node scripts/infra/vitest-cli-safe.mjs run src/games/fate-domination/__tests__/lancelot-copy.test.ts src/games/fate-domination/ui/__tests__/FateHandSurface.test.tsx --configLoader native` -> **2 passed (18 tests)**（日志：[golden-vitest-20261202.log](file:///d:/gongzuo/webgame/BoardGame/evidence/fate-domination/golden-vitest-20261202.log)）
- 证据契约验收：`npm run verify:e2e-evidence -- .../focused-pass-manifest.json` -> **PASS**（19 张媒体、1 条行为证据链、19 张逐图视觉审计、0 张合同外未登记媒体）

## 2. 对局角色与三席席位分配
- 第一席（浏览器 1）：**韦伯·维尔维特**（`m_waver`）+ **伊斯坎达尔**（`servant-rider`）
- 第二席（浏览器 2）：**言峰绮礼**（`m_kirei`）+ **兰斯洛特**（`servant-berserker`）
- 第三席（`GameTransportClient`）：**卫宫士郎**（`m_shirou_emiya`）+ **阿尔托莉雅·潘德拉贡**（`servant-saber`）

## 3. 覆盖矩阵（角色 / 机制 -> 动作证明 / 独特界面截图）

| 覆盖项 | 涉及角色/机制 | 行为链步骤 ID | 独特界面截图 |
| --- | --- | --- | --- |
| 选角与前哨部署 | 韦伯/伊斯坎达尔、言峰绮礼/兰斯洛特、阿尔托莉雅 | `identity-select`、`outpost-entry`、`deploy-workshop` | `01-自选御主与从者.png`、`02-前哨选择部署点.png`、`03-部署后地图上的角色.png` |
| 韦伯御主能力 | 《战略部署》消耗 1 魔力抽 2 张牌 | `master-strategy` | `04-御主战略部署抽牌后.png` |
| 言峰绮礼监督者形态 | 隐藏真名状态下秘密查看第一席职阶 `Rider` | `kirei-supervisor-peek` | `05-言峰绮礼监督者形态窥视职阶.png` |
| 行动阶段常规移动 | 选中己方棋子展示目标、取消再移动至战场 | `action-entry`、`move-choose`、`move-cancel`、`normal-move` | `06-行动阶段移动前的位置.png`、`07-行动阶段选择移动目的地.png` |
| 混选草稿与单卡撤回 | 普通攻击与《骑乘》混选草稿及撤回普通牌 | `mixed-select-1`、`mixed-select-2`、`mixed-draft`、`retract-ordinary` | `08-混选攻击与技能的出牌草稿.png`、`09-撤回普通牌后的出牌草稿.png` |
| 伊斯坎达尔《骑乘》 | 正魔耗追加《急行》、预览扣费、撤回复选并保留行动权 | `riding-open`、`riding-select`、`riding-retract`、`riding-confirm` | `10-骑乘选择追加手牌.png`、`11-骑乘选中追加牌的费用草稿.png`、`12-骑乘追加确认后结算费用.png` |
| 兰斯洛特《不为一己之荣光》& 言峰绮礼《执行者》 | 花费最后 1 枚令咒复制已展示卡并触发真名解放切换执行者形态 | `glory-open`、`glory-confirm` | `13-不为一己之荣光直选已展示牌.png`、`14-不为一己之荣光生效与执行者形态.png` |
| 兰斯洛特《无穷的武练》& 《执行者》威力结算 | 战斗阶段复制同战场非残留攻击（`+3` 威力）并协同《执行者》（`+2` 威力） | `martial-open`、`martial-confirm` | `15-无穷的武练战斗直选同战场攻击.png`、`16-无穷的武练复制生效与执行者结算.png` |
| 伊斯坎达尔《王之军势》 | 属性分配弹窗并创造激活 5 张临时基础攻击 | `army-open`、`army-confirm` | `17-王之军势属性分配选择弹窗.png`、`18-王之军势激活五张临时基础攻击.png` |
| 同一正式联网房间自然终局 | 三席自然推进至 `sys.gameover` 并显示终局榜单 | `terminal` | `19-同一联网房间到达终局.png` |
