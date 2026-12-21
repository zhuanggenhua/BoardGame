# Fate/Domination 第一批从者领域与 AI 审计

- 对象：第一批 14 名从者中的 13 名，排除卫宫。
- 游戏：fate-domination
- 日期：2026-12-18
- 文档类型：audit

## 审计范围

本轮核对静态从者数据、能力注册、命令合法性、领域执行、最终状态与 AI legal actions。

明确排除卫宫、UI、E2E、截图和发布。安格拉·曼纽仅在本轮补齐领域规则与 AI 合法动作。

## 结论等级

结论等级：功能实现已验证。该结论只覆盖 12 名从者的领域规则与 AI 合法动作，不能推及真实页面、截图、发布或平衡性。

## 权威来源

- 主真相源：FD全卡图鉴V1.0.chm 中文角色页截图。
- 仓内合同：src/games/fate-domination/intake/catalog/first-batch-servant-skills-ocr.md。
- 合同状态：下列对象技能均为 locked authority-summary。共享基础卡在合同中标为 shared-basic/duplicate。
- 图片合同表：src/games/fate-domination/intake/catalog/first-batch-servant-skills-ocr.md 已按对象记录来源定位和合同状态，本轮只消费已锁合同，没有新增图片读取。

## 逐对象覆盖

| 对象 | 规则与 AI 消费 | 验证 | 裁定 |
| --- | --- | --- | --- |
| 阿尔托莉雅·潘德拉贡 | 对魔力、风王结界、誓约胜利之剑 | saber-nullification、excalibur、ai | 已实施 |
| 赫拉克勒斯 | 十二试炼战败结算 | heracles-trials | 已实施 |
| 吉尔伽美什 | 巴比伦之门、单独行动、天地乖离 | gilgamesh-gate、gil-independent-action | 已实施 |
| 佐佐木小次郎 | 一之太刀、二之太刀、三之太刀 | sasaki-suppression-movement、ai | 已实施 |
| 美狄亚 | 万符必应破戒、阵地建造、神言魔术式 | gilles-medea-effects、medea-recovery | 已实施 |
| 哈桑·萨巴赫（咒腕） | 自我改造、气息遮断、妄想心音 | hassan-assassination | 已实施 |
| 兰斯洛特（狂化） | 无穷的武练、不为一己之荣光、被动 | lancelot-copy | 已实施 |
| 伊斯坎达尔 | 骑乘、神威车轮、王之军势 | riding-choice、chariot-events、army-of-the-king、ai | 已实施 |
| 迪卢木多·奥迪那 | 红蔷薇、战斗续行、黄蔷薇 | diarmuid-red-rose、diarmuid-yellow-rose | 已实施 |
| 吉尔·德·雷 | 水魔、阵地建造、螺湮城教本 | gilles-water-draw、gilles-medea-effects | 已实施 |
| 库·丘林 | 战斗续行、贯穿心脏、突穿死翔之枪 | piercing-heart、soaring-spear、ai | 已实施 |
| 美杜莎 | 骑乘、石化之魔眼、骑英之缰绳 | riding-choice、petrifying-eyes、bellerophon-terrain、ai | 已实施 |
| 安格拉·曼纽 | 伪写记载之万象、永世束缚、左右齿啮咬 | angra-curse、angra-eternal-bond、angra-bite、ai | 已实施，仅领域与 AI |

## 本轮落地

吉尔伽美什的巴比伦之门属性选择及计费、单独行动和天地乖离，已由 attackSelection、abilityRegistry 与 AI 候选共同消费。领域与 AI 定向测试通过。

迪卢木多的红蔷薇、六魔力换黄蔷薇、黄蔷薇战后移除及淘汰归还，已由 abilityRegistry、roundLifecycle 与 AI 候选共同消费。领域与 AI 定向测试通过。

identityImplementation.ts 已将 servant-gilgamesh 和 servant-lancer 列入 IMPLEMENTED_SERVANT_IDS。因此选角页会移除两人的实施中状态条。

安格拉·曼纽的伪写记载之万象在战后要求玩家从手牌选择 `min(4, 手牌数)` 张弃置，并按本次实际弃置的【复仇者】数量依次选择战败地点胜者或放弃。领域校验拒绝少选、多选、重复卡、伪造卡和过期战后帧。AI 枚举全部固定张数的弃牌组合与每个合法胜者选项。

## 验证证据

1. 吉尔伽美什与迪卢木多，4 个测试文件、11 项通过。
2. 其余 10 名从者，16 个测试文件、79 项通过。
3. Fate AI 行为集 ai.test.ts，35 项通过。

合计 21 个文件、125 项通过。证明了命令、拒绝路径、资源、战果、败北、清理和 AI legal actions。未运行 E2E，未验证玩家真实 UI 入口或视觉结果。

## 缺口分类

| 条目 | 分类 | 是否阻塞本轮结论 | 最小补救 |
| --- | --- | --- | --- |
| 12 名从者的 UI、E2E、截图 | 当前范围验证缺口 | 否，用户明确排除 | 单独授权后补真实入口验证 |
| 卫宫 | 当前范围外 | 否，其他会话负责 | 等独立证据和名单更新 |
| 平衡、多人全排列和发布 | 非阻塞扩展 | 否 | 独立验收任务 |

## 审计自检表

| 自检项 | 状态 | 证据 |
| --- | --- | --- |
| 对象范围 | passed | 13 名逐行覆盖 |
| 真相源状态 | passed | 中文 CHM 合同 |
| 原子语义断言 | passed | 领域规则测试 |
| 实现消费链 | passed | 数据、注册、命令、reducer、AI |
| 最终权威结果 | passed | 战果、魔力、败北、技能与攻击状态 |
| 未收口事务生命周期 | not-applicable | 本轮无 response window 事务 |
| 交互真实入口 | not-applicable | 用户明确排除 UI 与 E2E |
| 验证证据 | passed | 21 文件、125 项通过 |
| 新交互覆盖矩阵 | not-applicable | 未新增或改动 UI |
| 最终截图 PASS 清单与 VIEWER_URL | not-applicable | 用户明确排除截图 |
| 共享影响与流程依据 | passed | 攻击确认、战后结算与 AI 定向回归 |
| 缺口分类与范围裁定 | passed | 本文缺口表 |
| 旧 evidence / 旧结论回写 | passed | 本文覆盖此前批次后的领域与 AI 状态 |
| 残余范围声明 | passed | UI、E2E、卫宫和发布明确列出 |

## 对外口径

允许说：13 名列出的从者已完成当前工作树中的领域规则和 AI 合法动作审计，并已据实更新实施名单。安格拉·曼纽的结论只覆盖领域规则和 AI 合法动作。

禁止说：13 名从者的 UI、真实浏览器入口、截图、上线版本或完整游戏体验已经验收。
